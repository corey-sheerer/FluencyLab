import { afterEach, describe, expect, it, vi } from "vitest";

import {
  browserSpeech,
  createBrowserSpeech,
  listenForSpeech,
  recognitionTranscripts,
  SPEECH_ABORT_RETRY_MS,
  SPEECH_TEARDOWN_MS,
} from "@/domains/study/speech";
import {
  nextSpanishRecognitionLocale,
  speechLocale,
  type SpeechListenHandlers,
} from "@/domains/study/speechTypes";

interface FakeTrack {
  label: string;
  readyState: "live" | "ended";
  stop: () => void;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

describe("speech locales and alternatives", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    browserRelease();
  });

  it("defaults Spanish recognition to Latin American Spanish", () => {
    expect(speechLocale("es")).toBe("es-419");
    expect(speechLocale("en")).toBe("en-US");
    expect(speechLocale("es", "es-ES")).toBe("es-ES");
  });

  it("keeps every alternative for the latest final result", () => {
    const heard = recognitionTranscripts([
      {
        0: { transcript: "pan" },
        1: { transcript: "pot" },
        isFinal: true,
        length: 2,
      },
    ]);

    expect(heard.finalText).toBe("pan");
    expect(heard.alternatives).toEqual(["pan", "pot"]);
  });

  it("starts recognition in es-419 and asks for several alternatives", async () => {
    const seen: { lang: string; maxAlternatives: number }[] = [];
    installRecognition(
      class {
        lang = "";
        continuous = false;
        interimResults = false;
        maxAlternatives = 0;
        onresult = null;
        onerror = null;
        onend = null;
        start() {
          seen.push({ lang: this.lang, maxAlternatives: this.maxAlternatives });
        }
        stop() {}
      },
    );

    listenForSpeech("es", idleHandlers());
    await vi.waitFor(() => {
      expect(seen).toEqual([{ lang: "es-419", maxAlternatives: 5 }]);
    });
  });
});

describe("speech capture handoff", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    browserRelease();
  });

  it("passes the processed track to start and falls back when the browser rejects it", async () => {
    const source = fakeTrack("Headset");
    const processed: FakeTrack[] = [];
    installAudioContext(processed, []);
    const calls: MediaStreamConstraints[] = [];
    installMedia(async (constraints) => {
      calls.push(constraints);
      return fakeStream(source);
    });
    const started: (MediaStreamTrack | null)[] = [];
    installRecognition(
      class {
        lang = "";
        continuous = false;
        interimResults = false;
        maxAlternatives = 0;
        onresult = null;
        onerror = null;
        onend: (() => void) | null = null;
        onaudiostart: (() => void) | null = null;
        start(track?: MediaStreamTrack) {
          started.push(track ?? null);
          if (track) {
            throw new TypeError("track argument is unsupported");
          }
        }
        abort() {
          this.onend?.();
        }
        stop() {}
      },
    );

    const speech = createBrowserSpeech();
    speech.listen("es", idleHandlers(), { deviceId: "headset", boost: "boost" });
    await vi.waitFor(() => {
      expect(started).toHaveLength(2);
    });
    expect(started[0]).toBe(processed[0]);
    expect(started[1]).toBeNull();
    expect(calls[0]).toMatchObject({
      audio: {
        deviceId: { exact: "headset" },
        autoGainControl: true,
        noiseSuppression: true,
        echoCancellation: false,
      },
    });
    speech.release?.();
    expect(source.readyState).toBe("ended");
    expect(processed[0]?.readyState).toBe("ended");
  });

  it("reuses one warm stream for the same device and boost, then closes it on release or a settings change", async () => {
    const opened: FakeTrack[] = [];
    const processed: FakeTrack[] = [];
    const contexts: { state: string }[] = [];
    installAudioContext(processed, contexts);
    let resolveFirst: ((stream: MediaStream) => void) | undefined;
    let calls = 0;
    installMedia(
      () =>
        new Promise((resolve) => {
          calls += 1;
          const track = fakeTrack("Headset");
          opened.push(track);
          if (calls === 1) {
            resolveFirst = resolve;
            return;
          }
          resolve(fakeStream(track));
        }),
    );
    installRecognition(recognizer(true));
    const speech = createBrowserSpeech();
    speech.listen("es", idleHandlers(), { deviceId: "headset", boost: "normal" });
    await vi.waitFor(() => {
      expect(calls).toBe(1);
    });
    speech.release?.();
    resolveFirst?.(fakeStream(opened[0]!));
    await vi.waitFor(() => {
      expect(opened[0]?.readyState).toBe("ended");
    });
    const live = speech.listen("es", idleHandlers(), { deviceId: "headset", boost: "normal" });
    await vi.waitFor(() => {
      expect(calls).toBe(2);
    });
    live.stop();
    const again = speech.listen("es", idleHandlers(), { deviceId: "headset", boost: "normal" });
    await vi.waitFor(() => {
      expect(contexts.length).toBeGreaterThanOrEqual(1);
    });
    expect(calls).toBe(2);
    again.stop();
    speech.listen("es", idleHandlers(), { deviceId: "headset", boost: "high" });
    await vi.waitFor(() => {
      expect(calls).toBe(3);
    });
    expect(opened[1]?.readyState).toBe("ended");
    expect(contexts[0]?.state).toBe("closed");
    speech.release?.();
    expect(opened[2]?.readyState).toBe("ended");
    expect(contexts.at(-1)?.state).toBe("closed");
  });

  it("makes stop idempotent, aborts the recognizer, and waits for onend before the next start", async () => {
    let end: (() => void) | undefined;
    let aborts = 0;
    let starts = 0;
    installRecognition(
      class {
        lang = "";
        continuous = false;
        interimResults = false;
        maxAlternatives = 0;
        onresult = null;
        onerror = null;
        onend: (() => void) | null = null;
        onaudiostart: (() => void) | null = null;
        start() {
          starts += 1;
        }
        abort() {
          aborts += 1;
          end = () => {
            this.onend?.();
          };
        }
        stop() {
          throw new Error("stop should not run when abort exists");
        }
      },
    );
    const speech = createBrowserSpeech();
    const first = speech.listen("es", idleHandlers());
    await vi.waitFor(() => {
      expect(starts).toBe(1);
    });
    first.stop();
    first.stop();
    expect(aborts).toBe(1);
    const second = speech.listen("en", idleHandlers());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(starts).toBe(1);
    end?.();
    await vi.waitFor(() => {
      expect(starts).toBe(2);
    });
    second.stop();
  });

  it("starts the next recognizer after the teardown safety timeout", async () => {
    let starts = 0;
    installRecognition(
      class {
        lang = "";
        continuous = false;
        interimResults = false;
        maxAlternatives = 0;
        onresult = null;
        onerror = null;
        onend: (() => void) | null = null;
        start() {
          starts += 1;
        }
        abort() {}
        stop() {}
      },
    );
    const speech = createBrowserSpeech();
    const first = speech.listen("es", idleHandlers());
    await vi.waitFor(() => {
      expect(starts).toBe(1);
    });
    first.stop();
    speech.listen("es", idleHandlers());
    await new Promise((resolve) => setTimeout(resolve, SPEECH_TEARDOWN_MS - 40));
    expect(starts).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(starts).toBe(2);
  });

  it("retries once when an active session receives an aborted error", async () => {
    const active: { current: { onerror: ((event: { error: string }) => void) | null } | null } = { current: null };
    let starts = 0;
    installRecognition(
      class {
        lang = "";
        continuous = false;
        interimResults = false;
        maxAlternatives = 0;
        onresult = null;
        onerror: ((event: { error: string }) => void) | null = null;
        onend: (() => void) | null = null;
        onaudiostart: (() => void) | null = null;
        constructor() {
          active.current = this;
        }
        start() {
          starts += 1;
        }
        abort() {}
        stop() {}
      },
    );
    const speech = createBrowserSpeech();
    const session = speech.listen("es", idleHandlers());
    await vi.waitFor(() => {
      expect(starts).toBe(1);
    });
    active.current?.onerror?.({ error: "aborted" });
    expect(starts).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, SPEECH_ABORT_RETRY_MS + 30));
    expect(starts).toBe(2);
    active.current?.onerror?.({ error: "aborted" });
    await new Promise((resolve) => setTimeout(resolve, SPEECH_ABORT_RETRY_MS + 30));
    expect(starts).toBe(2);
    session.stop();
  });

  it("finishes teardown when stop runs during an aborted retry", async () => {
    const active: { current: { onerror: ((event: { error: string }) => void) | null } | null } = { current: null };
    let starts = 0;
    installRecognition(
      class {
        lang = "";
        continuous = false;
        interimResults = false;
        maxAlternatives = 0;
        onresult = null;
        onerror: ((event: { error: string }) => void) | null = null;
        onend: (() => void) | null = null;
        constructor() {
          active.current = this;
        }
        start() {
          starts += 1;
        }
        abort() {}
        stop() {}
      },
    );
    const speech = createBrowserSpeech();
    const session = speech.listen("es", idleHandlers());
    await vi.waitFor(() => {
      expect(starts).toBe(1);
    });
    active.current?.onerror?.({ error: "aborted" });
    session.stop();
    speech.listen("es", idleHandlers());
    await vi.waitFor(() => {
      expect(starts).toBe(2);
    });
  });

  it("walks the Spanish locale chain when the recognizer rejects the language", async () => {
    expect(nextSpanishRecognitionLocale("en-US")).toBeNull();
    expect(nextSpanishRecognitionLocale("es-419")).toBe("es-MX");
    const active: { current: { lang: string; onerror: ((event: { error: string }) => void) | null } | null } = { current: null };
    const langs: string[] = [];
    let unavailable = 0;
    installRecognition(
      class {
        lang = "";
        continuous = false;
        interimResults = false;
        maxAlternatives = 0;
        onresult = null;
        onerror: ((event: { error: string }) => void) | null = null;
        onend: (() => void) | null = null;
        constructor() {
          active.current = this;
        }
        start() {
          langs.push(this.lang);
        }
        abort() {}
        stop() {}
      },
    );
    const speech = createBrowserSpeech();
    speech.listen("es", { ...idleHandlers(), onUnavailable: () => { unavailable += 1; } });
    await vi.waitFor(() => {
      expect(langs).toEqual(["es-419"]);
    });
    for (const locale of ["es-MX", "es-US", "es-ES", "es"]) {
      active.current?.onerror?.({ error: "language-not-supported" });
      await new Promise((resolve) => setTimeout(resolve, SPEECH_ABORT_RETRY_MS + 30));
      expect(langs.at(-1)).toBe(locale);
    }
    active.current?.onerror?.({ error: "language-not-supported" });
    await vi.waitFor(() => {
      expect(unavailable).toBe(1);
    });
    speech.listen("en", idleHandlers());
    await vi.waitFor(() => {
      expect(langs.at(-1)).toBe("en-US");
    });
  });

  it("fires onReady from onaudiostart, or immediately when that event is missing", async () => {
    const ready = { count: 0 };
    const handlers = { ...idleHandlers(), onReady: () => { ready.count += 1; } };
    const instance: { current: { onaudiostart: (() => void) | null } | null } = { current: null };
    installRecognition(
      class {
        lang = "";
        continuous = false;
        interimResults = false;
        maxAlternatives = 0;
        onresult = null;
        onerror = null;
        onend: (() => void) | null = null;
        onaudiostart: (() => void) | null = null;
        constructor() {
          instance.current = this;
        }
        start() {}
        abort() {}
        stop() {}
      },
    );
    const waiting = createBrowserSpeech();
    waiting.listen("es", handlers);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(ready.count).toBe(0);
    instance.current?.onaudiostart?.();
    expect(ready.count).toBe(1);
    waiting.release?.();

    ready.count = 0;
    installRecognition(
      class {
        lang = "";
        continuous = false;
        interimResults = false;
        maxAlternatives = 0;
        onresult = null;
        onerror = null;
        onend = null;
        start() {}
        stop() {}
      },
    );
    const immediate = createBrowserSpeech();
    immediate.listen("es", handlers);
    await vi.waitFor(() => {
      expect(ready.count).toBe(1);
    });
    immediate.release?.();
  });
});

function browserRelease() {
  browserSpeech.release?.();
  const root = globalThis as typeof globalThis & { SpeechRecognition?: unknown };
  root.SpeechRecognition = undefined;
}

function installRecognition(ctor: new () => object) {
  const root = globalThis as typeof globalThis & { SpeechRecognition?: new () => object };
  root.SpeechRecognition = ctor;
}

function installMedia(getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>) {
  vi.stubGlobal("navigator", {
    ...navigator,
    mediaDevices: { getUserMedia, enumerateDevices: async () => [] },
  });
}

function installAudioContext(processed: FakeTrack[], contexts: { state: string }[]) {
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      constructor() {
        contexts.push(this);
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
        const track = fakeTrack("processed");
        processed.push(track);
        return { stream: fakeStream(track) };
      }
    },
  );
}

function recognizer(syncEnd: boolean) {
  return class {
    lang = "";
    continuous = false;
    interimResults = false;
    maxAlternatives = 0;
    onresult = null;
    onerror = null;
    onend: (() => void) | null = null;
    onaudiostart: (() => void) | null = null;
    start() {}
    abort() {
      if (syncEnd) {
        this.onend?.();
      }
    }
    stop() {}
  };
}

function idleHandlers(): SpeechListenHandlers {
  return {
    onHearing() {},
    onResult() {},
    onUnavailable() {},
    onDenied() {},
    onSilent() {},
    onService() {},
    onEnd() {},
  };
}

function fakeTrack(label: string): FakeTrack {
  const listeners = new Set<() => void>();
  const track: FakeTrack = {
    label,
    readyState: "live",
    stop() {
      track.readyState = "ended";
      for (const listener of [...listeners]) {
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
