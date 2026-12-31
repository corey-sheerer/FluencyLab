import {
  openAudioCapture,
  type AudioCapture,
  type OpenAudioCaptureOptions,
  type PendingAudioCapture,
} from "@/domains/study/audioInput";
import type { MicBoostLevel } from "@/domains/study/micPreferences";
import type { SpeechListenOptions } from "@/domains/study/speechTypes";

interface WarmCapture {
  key: string;
  pending: PendingAudioCapture;
  capture: AudioCapture | null;
  publish: ((level: number) => void) | null;
  publishRaw: ((level: number) => void) | null;
}

export interface WarmAudio {
  ensure: (
    options: SpeechListenOptions,
    onLevel: (level: number) => void,
    onRawLevel?: (level: number) => void,
  ) => Promise<AudioCapture | null>;
  detachLevel: (onLevel: (level: number) => void) => void;
  release: () => void;
}

export function createWarmAudio(open: (options: OpenAudioCaptureOptions) => PendingAudioCapture = openAudioCapture): WarmAudio {
  let warm: WarmCapture | null = null;

  return {
    detachLevel(onLevel) {
      if (warm && warm.publish === onLevel) {
        warm.publish = null;
      }
    },
    release() {
      const current = warm;
      warm = null;
      current?.pending.stop();
    },
    ensure(options, onLevel, onRawLevel) {
      const deviceId = options.deviceId ?? null;
      const boost = options.boost ?? "normal";
      const key = `${deviceId ?? ""}\n${boost}`;
      if (warm && warm.key === key) {
        return reuse(key, deviceId, boost, onLevel, onRawLevel);
      }
      return reopen(key, deviceId, boost, onLevel, onRawLevel);
    },
  };

  async function reuse(
    key: string,
    deviceId: string | null,
    boost: MicBoostLevel,
    onLevel: (level: number) => void,
    onRawLevel?: (level: number) => void,
  ): Promise<AudioCapture | null> {
    if (!warm) {
      return reopen(key, deviceId, boost, onLevel, onRawLevel);
    }
    try {
      const capture = warm.capture ?? (await warm.pending.ready);
      if (warm?.key !== key || capture.track.readyState === "ended") {
        return reopen(key, deviceId, boost, onLevel, onRawLevel);
      }
      warm.capture = capture;
      warm.publish = onLevel;
      warm.publishRaw = onRawLevel ?? null;
      capture.resetPeak();
      return capture;
    } catch (error) {
      if (isAbort(error)) {
        return null;
      }
      throw error;
    }
  }

  async function reopen(
    key: string,
    deviceId: string | null,
    boost: MicBoostLevel,
    onLevel: (level: number) => void,
    onRawLevel?: (level: number) => void,
  ): Promise<AudioCapture | null> {
    const previous = warm;
    warm = null;
    previous?.pending.stop();
    const pending = open({
      deviceId,
      boost,
      onLevel: (level) => warm?.publish?.(level),
      onRawLevel: (level) => warm?.publishRaw?.(level),
    });
    const next: WarmCapture = { key, pending, capture: null, publish: onLevel, publishRaw: onRawLevel ?? null };
    warm = next;
    try {
      const capture = await pending.ready;
      if (warm !== next) {
        capture.stop();
        return null;
      }
      next.capture = capture;
      return capture;
    } catch (error) {
      if (warm === next) {
        warm = null;
      }
      if (isAbort(error)) {
        return null;
      }
      throw error;
    }
  }
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
