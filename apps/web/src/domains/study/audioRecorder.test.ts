import { describe, expect, it, vi } from "vitest";

import {
  MAX_CLIP_BYTES,
  RECORDER_MIME_TYPES,
  VAD_POLL_MS,
  VAD_SILENCE_MS,
  VAD_SPOKEN_CAP_MS,
  VAD_START_HOLD_MS,
  VAD_WAIT_MS,
  recordSpeechClip,
  selectRecorderMime,
  type RecorderClock,
  type RecorderHandle,
} from "@/domains/study/audioRecorder";

function manualClock() {
  let now = 0;
  let nextID = 1;
  const tasks = new Map<number, { at: number; callback: () => void }>();
  const clock: RecorderClock = {
    now: () => now,
    schedule(callback, delayMs) {
      const id = nextID;
      nextID += 1;
      tasks.set(id, { at: now + delayMs, callback });
      return id;
    },
    clear(handle) {
      tasks.delete(handle);
    },
  };
  return {
    clock,
    async advance(ms: number) {
      const target = now + ms;
      for (;;) {
        let soonest: { id: number; at: number; callback: () => void } | null = null;
        for (const [id, task] of tasks) {
          if (task.at <= target && (soonest === null || task.at < soonest.at)) {
            soonest = { id, at: task.at, callback: task.callback };
          }
        }
        if (!soonest) {
          now = target;
          return;
        }
        tasks.delete(soonest.id);
        now = soonest.at;
        soonest.callback();
        await Promise.resolve();
      }
    },
  };
}

function fakeRecorder() {
  const created: string[] = [];
  return {
    created,
    create(_stream: MediaStream, mimeType: string): RecorderHandle {
      created.push(mimeType);
      const handle: RecorderHandle = {
        state: "inactive",
        start() {
          this.state = "recording";
        },
        stop() {
          this.state = "inactive";
          this.ondataavailable?.({ data: new Blob(["hola"], { type: mimeType }) });
          this.onstop?.();
        },
        ondataavailable: null,
        onstop: null,
      };
      return handle;
    },
  };
}

describe("selectRecorderMime", () => {
  it("picks the first supported container", () => {
    expect(selectRecorderMime((mime) => mime === "audio/mp4")).toBe("audio/mp4");
    expect(selectRecorderMime((mime) => mime === RECORDER_MIME_TYPES[0])).toBe("audio/webm;codecs=opus");
    expect(selectRecorderMime(() => false)).toBeNull();
  });
});

describe("recordSpeechClip", () => {
  it("starts recording immediately and keeps audio from the beginning of the pass", async () => {
    const time = manualClock();
    const recorder = fakeRecorder();
    let speaking = false;
    const encoded: Uint8Array[] = [];
    const session = recordSpeechClip({
      track: { readyState: "live" } as MediaStreamTrack,
      readLevel: () => (speaking ? 0 : 0.05),
      onSpeechStart: () => {
        speaking = true;
      },
      clock: time.clock,
      isTypeSupported: (mime) => mime === "audio/webm;codecs=opus",
      createRecorder: (stream, mimeType) => {
        const handle = recorder.create(stream, mimeType);
        const start = handle.start.bind(handle);
        handle.start = () => {
          start();
          handle.ondataavailable?.({ data: new Blob(["pan"]) });
        };
        return handle;
      },
      createStream: () => ({}) as MediaStream,
      encodeBase64: async (bytes) => {
        encoded.push(bytes);
        return "cGFuaG9sYQ==";
      },
    });

    expect(recorder.created).toEqual(["audio/webm;codecs=opus"]);
    await time.advance(VAD_POLL_MS + VAD_START_HOLD_MS);
    await time.advance(VAD_SILENCE_MS + VAD_POLL_MS);
    const result = await session.done;
    expect(result).toMatchObject({
      kind: "clip",
      clip: { mimeType: "audio/webm;codecs=opus", base64: "cGFuaG9sYQ==" },
    });
    expect(new TextDecoder().decode(encoded[0])).toBe("panhola");
  });

  it("stops at the spoken cap while the level stays high", async () => {
    const time = manualClock();
    const recorder = fakeRecorder();
    const session = recordSpeechClip({
      track: { readyState: "live" } as MediaStreamTrack,
      readLevel: () => 0.2,
      clock: time.clock,
      isTypeSupported: () => true,
      createRecorder: recorder.create,
      createStream: () => ({}) as MediaStream,
      encodeBase64: async () => "YQ==",
    });
    await time.advance(VAD_START_HOLD_MS + VAD_SPOKEN_CAP_MS + VAD_POLL_MS * 2);
    await expect(session.done).resolves.toMatchObject({ kind: "clip" });
    expect(recorder.created).toHaveLength(1);
  });

  it("discards the open recording when nobody speaks", async () => {
    const time = manualClock();
    const encode = vi.fn();
    let stopped = false;
    const session = recordSpeechClip({
      track: { readyState: "live" } as MediaStreamTrack,
      readLevel: () => 0.001,
      clock: time.clock,
      isTypeSupported: () => true,
      createStream: () => ({}) as MediaStream,
      encodeBase64: encode,
      createRecorder: () => ({
        state: "inactive",
        start() {
          this.state = "recording";
          this.ondataavailable?.({ data: new Blob(["quiet"]) });
        },
        stop() {
          stopped = true;
          this.state = "inactive";
          this.onstop?.();
        },
        ondataavailable: null,
        onstop: null,
      }),
    });
    expect(stopped).toBe(false);
    await time.advance(VAD_WAIT_MS + VAD_POLL_MS);
    await expect(session.done).resolves.toEqual({ kind: "silent", peakLevel: 0.001 });
    expect(stopped).toBe(true);
    expect(encode).not.toHaveBeenCalled();
  });

  it("aborts an open recording without encoding it", async () => {
    const time = manualClock();
    const encode = vi.fn();
    const createRecorder = vi.fn(
      (): RecorderHandle => ({
        state: "inactive",
        start() {
          this.state = "recording";
        },
        stop() {
          this.state = "inactive";
          this.onstop?.();
        },
        ondataavailable: null,
        onstop: null,
      }),
    );
    const session = recordSpeechClip({
      track: { readyState: "live" } as MediaStreamTrack,
      readLevel: () => 0.2,
      clock: time.clock,
      isTypeSupported: () => true,
      createRecorder,
      createStream: () => ({}) as MediaStream,
      encodeBase64: encode,
    });
    expect(createRecorder).toHaveBeenCalledOnce();
    session.stop();
    await expect(session.done).resolves.toEqual({ kind: "aborted" });
    expect(encode).not.toHaveBeenCalled();
    session.stop();
  });

  it("rejects a clip over 256 KB", async () => {
    const time = manualClock();
    let speaking = false;
    const session = recordSpeechClip({
      track: { readyState: "live" } as MediaStreamTrack,
      readLevel: () => (speaking ? 0 : 0.2),
      onSpeechStart: () => {
        speaking = true;
      },
      clock: time.clock,
      isTypeSupported: () => true,
      createStream: () => ({}) as MediaStream,
      createRecorder: (_stream, mimeType) => ({
        state: "inactive",
        start() {
          this.state = "recording";
        },
        stop() {
          this.state = "inactive";
          this.ondataavailable?.({ data: new Blob([new Uint8Array(MAX_CLIP_BYTES + 1)]) });
          this.onstop?.();
        },
        ondataavailable: null,
        onstop: null,
        mimeType,
      }),
    });
    await time.advance(VAD_START_HOLD_MS + VAD_SILENCE_MS + VAD_POLL_MS * 2);
    await expect(session.done).resolves.toMatchObject({ kind: "too-large" });
  });
});
