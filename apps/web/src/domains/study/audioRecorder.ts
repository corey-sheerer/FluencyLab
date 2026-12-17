export const RECORDER_MIME_TYPES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4"] as const;

export const VAD_START_RMS = 0.022;
export const VAD_START_HOLD_MS = 120;
export const VAD_SILENCE_MS = 650;
export const VAD_WAIT_MS = 10_000;
export const VAD_SPOKEN_CAP_MS = 4_500;
export const VAD_POLL_MS = 20;
export const MAX_CLIP_BYTES = 256 * 1024;

export interface RecordedClip {
  blob: Blob;
  mimeType: string;
  peakLevel: number;
  base64: string;
}

export type RecordingResult =
  | { kind: "clip"; clip: RecordedClip }
  | { kind: "silent"; peakLevel: number }
  | { kind: "aborted" }
  | { kind: "unsupported" }
  | { kind: "too-large"; peakLevel: number };

export interface RecordingSession {
  done: Promise<RecordingResult>;
  stop: () => void;
}

export interface RecorderClock {
  now: () => number;
  schedule: (callback: () => void, delayMs: number) => number;
  clear: (handle: number) => void;
}

export interface RecorderHandle {
  state: string;
  start: () => void;
  stop: () => void;
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
}

export interface RecordSpeechOptions {
  track: MediaStreamTrack;
  readLevel: () => number;
  onSpeechStart?: () => void;
  clock?: RecorderClock;
  isTypeSupported?: (mime: string) => boolean;
  createRecorder?: (stream: MediaStream, mimeType: string) => RecorderHandle;
  createStream?: (track: MediaStreamTrack) => MediaStream;
  encodeBase64?: (bytes: Uint8Array) => Promise<string> | string;
}

export function selectRecorderMime(isSupported: (mime: string) => boolean): string | null {
  return RECORDER_MIME_TYPES.find((mime) => isSupported(mime)) ?? null;
}

export function recordSpeechClip(options: RecordSpeechOptions): RecordingSession {
  const clock = options.clock ?? browserClock();
  const isSupported = options.isTypeSupported ?? browserMimeSupported;
  const createRecorder = options.createRecorder ?? defaultRecorder;
  const createStream = options.createStream ?? ((track: MediaStreamTrack) => new MediaStream([track]));
  const encodeBase64 = options.encodeBase64 ?? bytesToBase64;

  let handle = 0;
  let stopped = false;
  let voiced = false;
  let discard = false;
  let voiceSince = 0;
  let speechStart = 0;
  let lastVoice = 0;
  let peak = 0;
  let settled = false;
  let mimeType = "";
  let recorder: RecorderHandle | null = null;
  const chunks: Blob[] = [];
  const waitStart = clock.now();
  let resolveDone: (result: RecordingResult) => void = () => undefined;
  const done = new Promise<RecordingResult>((resolve) => {
    resolveDone = resolve;
  });

  const finish = (result: RecordingResult) => {
    if (settled) {
      return;
    }
    settled = true;
    clock.clear(handle);
    resolveDone(result);
  };

  const tick = () => {
    if (stopped || settled) {
      return;
    }
    const level = options.readLevel();
    if (level > peak) {
      peak = level;
    }
    const now = clock.now();
    if (!voiced) {
      if (level >= VAD_START_RMS) {
        if (voiceSince === 0) {
          voiceSince = now;
        }
        if (now - voiceSince >= VAD_START_HOLD_MS) {
          voiced = true;
          speechStart = now;
          lastVoice = now;
          options.onSpeechStart?.();
        }
      } else {
        voiceSince = 0;
      }
      if (!voiced && now - waitStart >= VAD_WAIT_MS) {
        discard = true;
        haltRecorder();
        return;
      }
    } else if (now - speechStart >= VAD_SPOKEN_CAP_MS || now - lastVoice >= VAD_SILENCE_MS) {
      haltRecorder();
      return;
    } else if (level >= VAD_START_RMS) {
      lastVoice = now;
    }
    handle = clock.schedule(tick, VAD_POLL_MS);
  };

  function begin(): boolean {
    const mime = selectRecorderMime(isSupported);
    if (!mime) {
      finish({ kind: "unsupported" });
      return false;
    }
    mimeType = mime;
    try {
      recorder = createRecorder(createStream(options.track), mime);
    } catch {
      finish({ kind: "unsupported" });
      return false;
    }
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunks.push(event.data);
      }
    };
    recorder.onstop = () => {
      void settle();
    };
    try {
      recorder.start();
    } catch {
      finish({ kind: "unsupported" });
      return false;
    }
    return true;
  }

  async function settle() {
    if (stopped) {
      finish({ kind: "aborted" });
      return;
    }
    if (discard) {
      chunks.length = 0;
      finish({ kind: "silent", peakLevel: peak });
      return;
    }
    const blob = new Blob(chunks, { type: mimeType });
    if (blob.size > MAX_CLIP_BYTES) {
      finish({ kind: "too-large", peakLevel: peak });
      return;
    }
    if (blob.size === 0) {
      finish({ kind: "silent", peakLevel: peak });
      return;
    }
    const base64 = await encodeBase64(new Uint8Array(await blob.arrayBuffer()));
    if (stopped) {
      finish({ kind: "aborted" });
      return;
    }
    finish({ kind: "clip", clip: { blob, mimeType, peakLevel: peak, base64 } });
  }

  function haltRecorder() {
    if (!recorder || recorder.state === "inactive") {
      finish(stopped ? { kind: "aborted" } : { kind: "silent", peakLevel: peak });
      return;
    }
    try {
      recorder.stop();
    } catch {
      finish(stopped ? { kind: "aborted" } : { kind: "silent", peakLevel: peak });
    }
  }

  if (!begin()) {
    return { done, stop() {} };
  }
  handle = clock.schedule(tick, VAD_POLL_MS);

  return {
    done,
    stop() {
      if (stopped) {
        return;
      }
      stopped = true;
      clock.clear(handle);
      if (recorder && recorder.state !== "inactive") {
        haltRecorder();
        return;
      }
      finish({ kind: "aborted" });
    },
  };
}

export async function bytesToBase64(bytes: Uint8Array): Promise<string> {
  let binary = "";
  const stride = 0x8000;
  for (let index = 0; index < bytes.length; index += stride) {
    binary += String.fromCharCode(...bytes.subarray(index, index + stride));
  }
  return btoa(binary);
}

function browserClock(): RecorderClock {
  return {
    now: () => Date.now(),
    schedule: (callback, delayMs) => window.setTimeout(callback, delayMs),
    clear: (handle) => window.clearTimeout(handle),
  };
}

function browserMimeSupported(mime: string): boolean {
  return typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mime);
}

function defaultRecorder(stream: MediaStream, mimeType: string): RecorderHandle {
  const recorder = new MediaRecorder(stream, { mimeType });
  const handle: RecorderHandle = {
    get state() {
      return recorder.state;
    },
    start() {
      recorder.start();
    },
    stop() {
      recorder.stop();
    },
    ondataavailable: null,
    onstop: null,
  };
  recorder.ondataavailable = (event) => {
    handle.ondataavailable?.({ data: event.data });
  };
  recorder.onstop = () => {
    handle.onstop?.();
  };
  return handle;
}
