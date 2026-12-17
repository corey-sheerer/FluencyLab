import { MIC_BOOST_GAIN, type MicBoostLevel } from "@/domains/study/micPreferences";

export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

export interface OpenAudioCaptureOptions {
  deviceId: string | null;
  boost: MicBoostLevel;
  onLevel?: (level: number) => void;
  onRawLevel?: (level: number) => void;
}

export interface AudioCapture {
  track: MediaStreamTrack;
  activeLabel: string | null;
  peakLevel: () => number;
  resetPeak: () => void;
  fellBackToDefault: boolean;
  stop: () => void;
}

export interface PendingAudioCapture {
  ready: Promise<AudioCapture>;
  stop: () => void;
}

const SYNTHETIC_INPUT_IDS = new Set(["default", "communications"]);
const LEVEL_EMIT_MS = 65;
const LEVEL_EMIT_DELTA = 0.015;

const PROCESSING: Pick<MediaTrackConstraints, "autoGainControl" | "noiseSuppression" | "echoCancellation"> = {
  autoGainControl: true,
  noiseSuppression: true,
  echoCancellation: false,
};

interface CapturedStream {
  stream: MediaStream;
  fellBackToDefault: boolean;
}

export async function listAudioInputs(): Promise<AudioInputDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return listableAudioInputs(devices);
  } catch {
    return [];
  }
}

export function listableAudioInputs(
  devices: readonly { kind: string; deviceId: string; label: string }[],
): AudioInputDevice[] {
  const labeled = devices.filter((device) => device.kind === "audioinput" && device.label.trim() !== "");
  const hardware = labeled.filter((device) => !SYNTHETIC_INPUT_IDS.has(device.deviceId));
  const chosen = hardware.length > 0 ? hardware : labeled;
  return chosen.map((device) => ({ deviceId: device.deviceId, label: device.label }));
}

export function openAudioCapture(options: OpenAudioCaptureOptions): PendingAudioCapture {
  let disposed = false;
  let sourceStream: MediaStream | null = null;
  let destination: MediaStream | null = null;
  let context: AudioContext | null = null;
  let frame = 0;
  let metering = false;
  let usingRaf = false;
  let peak = 0;

  const ready = (async () => {
    const captured = await captureStream(options.deviceId);
    sourceStream = captured.stream;
    if (disposed) {
      cleanup();
      throw aborted();
    }
    const track = captured.stream.getAudioTracks()[0];
    if (!track) {
      cleanup();
      throw new DOMException("No audio input track was available.", "NotFoundError");
    }
    const built = await buildGraph(captured.stream, track, options.boost);
    context = built.context;
    destination = built.destination;
    if (disposed) {
      cleanup();
      throw aborted();
    }
    const onEnded = () => {
      cleanup();
    };
    track.addEventListener("ended", onEnded);
    if (built.analyser) {
      startMeter(built.analyser, options.onLevel);
    }
    const output = built.output;
    return {
      track: output,
      activeLabel: track.label.trim() || null,
      fellBackToDefault: captured.fellBackToDefault,
      peakLevel: () => peak,
      resetPeak() {
        peak = 0;
      },
      stop() {
        track.removeEventListener("ended", onEnded);
        cleanup();
      },
    };
  })();

  return {
    ready,
    stop() {
      disposed = true;
      cleanup();
    },
  };

  function startMeter(analyser: AnalyserNode, onLevel: ((level: number) => void) | undefined) {
    const samples = new Float32Array(analyser.fftSize);
    let smoothed = 0;
    let lastEmit = Number.NEGATIVE_INFINITY;
    let lastEmitted = -1;
    const tick: FrameRequestCallback = (now) => {
      if (disposed) {
        return;
      }
      analyser.getFloatTimeDomainData(samples);
      const level = rmsLevel(samples);
      if (level > peak) {
        peak = level;
      }
      options.onRawLevel?.(level);
      smoothed = Math.min(1, smoothed * 0.62 + level * 0.38);
      const stamp = Number.isFinite(now) ? now : Date.now();
      if (onLevel && stamp - lastEmit >= LEVEL_EMIT_MS && Math.abs(smoothed - lastEmitted) >= LEVEL_EMIT_DELTA) {
        lastEmit = stamp;
        lastEmitted = smoothed;
        onLevel(smoothed);
      }
      frame = scheduleFrame(tick);
    };
    frame = scheduleFrame(tick);
  }

  function scheduleFrame(callback: FrameRequestCallback): number {
    if (typeof requestAnimationFrame === "function") {
      usingRaf = true;
      metering = true;
      return requestAnimationFrame(callback);
    }
    usingRaf = false;
    metering = true;
    return setTimeout(() => {
      callback(Date.now());
    }, 50) as unknown as number;
  }

  function cleanup() {
    if (metering) {
      if (usingRaf && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(frame);
      } else {
        clearTimeout(frame);
      }
      metering = false;
    }
    const sources = sourceStream;
    const dest = destination;
    const closing = context;
    sourceStream = null;
    destination = null;
    context = null;
    stopStream(sources);
    stopStream(dest);
    if (closing && closing.state !== "closed") {
      void closing.close().catch(() => undefined);
    }
  }
}

async function buildGraph(
  stream: MediaStream,
  sourceTrack: MediaStreamTrack,
  boost: MicBoostLevel,
): Promise<{ context: AudioContext | null; analyser: AnalyserNode | null; destination: MediaStream | null; output: MediaStreamTrack }> {
  const Context = audioContextCtor();
  if (!Context) {
    return { context: null, analyser: null, destination: null, output: sourceTrack };
  }
  const context = new Context();
  try {
    const source = context.createMediaStreamSource(stream);
    const gain = context.createGain();
    gain.gain.value = MIC_BOOST_GAIN[boost];
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 12;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.25;
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    const destination = context.createMediaStreamDestination();
    source.connect(gain);
    gain.connect(compressor);
    compressor.connect(analyser);
    compressor.connect(destination);
    if (context.state === "suspended") {
      await context.resume().catch(() => undefined);
    }
    const processed = destination.stream.getAudioTracks()[0];
    const output = context.state === "running" && processed ? processed : sourceTrack;
    return { context, analyser, destination: destination.stream, output };
  } catch {
    void context.close().catch(() => undefined);
    return { context: null, analyser: null, destination: null, output: sourceTrack };
  }
}

async function captureStream(deviceId: string | null): Promise<CapturedStream> {
  try {
    return { stream: await requestStream(deviceId), fellBackToDefault: false };
  } catch (error) {
    if (deviceId && isMissingDevice(error)) {
      return { stream: await requestStream(null), fellBackToDefault: true };
    }
    throw error;
  }
}

function requestStream(deviceId: string | null): Promise<MediaStream> {
  const audio: MediaTrackConstraints = {
    ...PROCESSING,
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
  };
  return navigator.mediaDevices.getUserMedia({ audio });
}

function isMissingDevice(error: unknown): boolean {
  const name = errorName(error);
  return name === "OverconstrainedError" || name === "NotFoundError";
}

function errorName(error: unknown): string {
  if (error instanceof DOMException || error instanceof Error) {
    return error.name;
  }
  return "";
}

function audioContextCtor(): (new () => AudioContext) | undefined {
  const root = globalThis as typeof globalThis & { webkitAudioContext?: new () => AudioContext };
  return root.AudioContext ?? root.webkitAudioContext;
}

function rmsLevel(samples: Float32Array): number {
  if (samples.length === 0) {
    return 0;
  }
  let sum = 0;
  for (const sample of samples) {
    sum += sample * sample;
  }
  return Math.min(1, Math.max(0, Math.sqrt(sum / samples.length)));
}

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => {
    track.stop();
  });
}

function aborted(): DOMException {
  return new DOMException("The audio capture was stopped.", "AbortError");
}
