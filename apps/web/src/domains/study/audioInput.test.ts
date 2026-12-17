import { afterEach, describe, expect, it, vi } from "vitest";

import { listAudioInputs, openAudioCapture } from "@/domains/study/audioInput";

interface FakeTrack {
  label: string;
  readyState: "live" | "ended";
  stop: () => void;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

describe("audio input capture", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("requests auto gain, noise suppression, and an exact device, then falls back when that device is gone", async () => {
    const calls: MediaStreamConstraints[] = [];
    const track = fakeTrack("Built-in");
    installMedia({
      async getUserMedia(constraints: MediaStreamConstraints = {}) {
        calls.push(constraints);
        const audio = constraints.audio;
        if (typeof audio === "object" && audio && "deviceId" in audio) {
          throw new DOMException("missing", "OverconstrainedError");
        }
        return fakeStream(track);
      },
    });

    const pending = openAudioCapture({ deviceId: "headset", boost: "boost", onLevel: () => undefined });
    const capture = await pending.ready;
    expect(calls).toEqual([
      {
        audio: {
          deviceId: { exact: "headset" },
          autoGainControl: true,
          noiseSuppression: true,
          echoCancellation: false,
        },
      },
      {
        audio: {
          autoGainControl: true,
          noiseSuppression: true,
          echoCancellation: false,
        },
      },
    ]);
    expect(capture.fellBackToDefault).toBe(true);
    expect(capture.activeLabel).toBe("Built-in");
    capture.stop();
  });

  it("retries once when the saved device throws NotFoundError", async () => {
    const names: string[] = [];
    installMedia({
      async getUserMedia(constraints: MediaStreamConstraints = {}) {
        const audio = constraints.audio;
        if (typeof audio === "object" && audio && "deviceId" in audio) {
          names.push("exact");
          throw new DOMException("unplugged", "NotFoundError");
        }
        names.push("default");
        return fakeStream(fakeTrack("Default mic"));
      },
    });
    const capture = await openAudioCapture({ deviceId: "gone", boost: "normal" }).ready;
    expect(names).toEqual(["exact", "default"]);
    expect(capture.fellBackToDefault).toBe(true);
    capture.stop();
  });

  it("builds a boosted graph, reports a smoothed level and peak, and closes everything on stop", async () => {
    const source = fakeTrack("Headset");
    const processed = fakeTrack("processed");
    const compressor = {
      threshold: { value: 0 },
      knee: { value: 0 },
      ratio: { value: 1 },
      attack: { value: 0 },
      release: { value: 0 },
      connect() {},
    };
    let gainValue = 0;
    const contexts: { state: string; close: ReturnType<typeof vi.fn> }[] = [];
    const frame: { current: FrameRequestCallback | null } = { current: null };
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frame.current = callback;
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {
      frame.current = null;
    });
    vi.stubGlobal(
      "AudioContext",
      class {
        state = "running";
        close = vi.fn(() => {
          this.state = "closed";
          return Promise.resolve();
        });
        constructor() {
          contexts.push(this);
        }
        createMediaStreamSource() {
          return { connect() {} };
        }
        createGain() {
          return {
            gain: {
              get value() {
                return gainValue;
              },
              set value(next: number) {
                gainValue = next;
              },
            },
            connect() {},
          };
        }
        createDynamicsCompressor() {
          return compressor;
        }
        createAnalyser() {
          return {
            fftSize: 2048,
            getFloatTimeDomainData(buffer: Float32Array) {
              buffer.fill(0.5);
            },
          };
        }
        createMediaStreamDestination() {
          return { stream: fakeStream(processed) };
        }
      },
    );
    installMedia({
      async getUserMedia() {
        return fakeStream(source);
      },
    });

    const levels: number[] = [];
    const capture = await openAudioCapture({ deviceId: null, boost: "high", onLevel: (level) => levels.push(level) }).ready;
    expect(gainValue).toBe(2.6);
    expect(compressor.threshold.value).toBeLessThan(0);
    expect(compressor.ratio.value).toBeGreaterThan(1);
    expect(capture.track).toBe(processed);
    frame.current?.(0);
    frame.current?.(10);
    expect(levels).toHaveLength(1);
    frame.current?.(80);
    expect(levels).toHaveLength(2);
    expect(levels[0]).toBeGreaterThan(0);
    expect(levels[0]).toBeLessThanOrEqual(1);
    expect(capture.peakLevel()).toBe(0.5);
    capture.resetPeak();
    expect(capture.peakLevel()).toBe(0);
    capture.stop();
    expect(source.readyState).toBe("ended");
    expect(processed.readyState).toBe("ended");
    expect(contexts[0]?.state).toBe("closed");
    expect(contexts[0]?.close).toHaveBeenCalledOnce();
  });

  it("resumes a suspended audio context and keeps the original track when resume leaves it suspended", async () => {
    const source = fakeTrack("Headset");
    const resumed = fakeTrack("processed");
    installMedia({
      async getUserMedia() {
        return fakeStream(source);
      },
    });
    installContext("suspended", resumed, true);
    const running = await openAudioCapture({ deviceId: null, boost: "normal" }).ready;
    expect(running.track).toBe(resumed);
    running.stop();

    const stuckSource = fakeTrack("Built-in");
    const stuckProcessed = fakeTrack("silent");
    installMedia({
      async getUserMedia() {
        return fakeStream(stuckSource);
      },
    });
    installContext("suspended", stuckProcessed, false);
    const stuck = await openAudioCapture({ deviceId: null, boost: "normal" }).ready;
    expect(stuck.track).toBe(stuckSource);
    stuck.stop();
    expect(stuckSource.readyState).toBe("ended");
    expect(stuckProcessed.readyState).toBe("ended");
  });

  it("stops tracks when capture is cancelled before getUserMedia resolves", async () => {
    const track = fakeTrack("Headset");
    let resolveStream: ((stream: MediaStream) => void) | undefined;
    installMedia({
      getUserMedia() {
        return new Promise((resolve) => {
          resolveStream = resolve;
        });
      },
    });
    const pending = openAudioCapture({ deviceId: "headset", boost: "normal" });
    const result = pending.ready.then(
      () => "opened",
      (error: unknown) => error,
    );
    pending.stop();
    resolveStream?.(fakeStream(track));
    await expect(result).resolves.toMatchObject({ name: "AbortError" });
    expect(track.readyState).toBe("ended");
  });

  it("lists hardware microphones and keeps a fallback label when that is all the browser exposes", async () => {
    installMedia({
      async getUserMedia() {
        return fakeStream(fakeTrack("unused"));
      },
      async enumerateDevices() {
        return [
          { kind: "audioinput", deviceId: "default", label: "Default - Headset" },
          { kind: "audioinput", deviceId: "communications", label: "Communications - Headset" },
          { kind: "audioinput", deviceId: "abc", label: "Headset" },
          { kind: "audioinput", deviceId: "hidden", label: "" },
          { kind: "audiooutput", deviceId: "spk", label: "Speakers" },
        ] as MediaDeviceInfo[];
      },
    });
    await expect(listAudioInputs()).resolves.toEqual([{ deviceId: "abc", label: "Headset" }]);

    installMedia({
      async getUserMedia() {
        return fakeStream(fakeTrack("unused"));
      },
      async enumerateDevices() {
        return [{ kind: "audioinput", deviceId: "default", label: "Default" }] as MediaDeviceInfo[];
      },
    });
    await expect(listAudioInputs()).resolves.toEqual([{ deviceId: "default", label: "Default" }]);
  });
});

function installContext(initial: "running" | "suspended", processed: FakeTrack, resumeSucceeds: boolean) {
  vi.stubGlobal(
    "AudioContext",
    class {
      state: "running" | "suspended" | "closed" = initial;
      resume() {
        if (resumeSucceeds) {
          this.state = "running";
        }
        return Promise.resolve();
      }
      close() {
        this.state = "closed";
        return Promise.resolve();
      }
      createMediaStreamSource() {
        return { connect() {} };
      }
      createGain() {
        return { gain: { value: 1 }, connect() {} };
      }
      createDynamicsCompressor() {
        return {
          threshold: { value: 0 },
          knee: { value: 0 },
          ratio: { value: 1 },
          attack: { value: 0 },
          release: { value: 0 },
          connect() {},
        };
      }
      createAnalyser() {
        return { fftSize: 2048, getFloatTimeDomainData() {} };
      }
      createMediaStreamDestination() {
        return { stream: fakeStream(processed) };
      }
    },
  );
}

function installMedia(media: Partial<MediaDevices>) {
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: media });
}

function fakeTrack(label: string): FakeTrack {
  const listeners = new Set<() => void>();
  const track: FakeTrack = {
    label,
    readyState: "live",
    stop() {
      track.readyState = "ended";
      for (const listener of listeners) {
        listener();
      }
    },
    addEventListener(type, listener) {
      if (type === "ended") {
        listeners.add(listener);
      }
    },
    removeEventListener(type, listener) {
      if (type === "ended") {
        listeners.delete(listener);
      }
    },
  };
  return track;
}

function fakeStream(track: FakeTrack): MediaStream {
  return {
    getAudioTracks: () => [track as unknown as MediaStreamTrack],
    getTracks: () => [track as unknown as MediaStreamTrack],
  } as unknown as MediaStream;
}
