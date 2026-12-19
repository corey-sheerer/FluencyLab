import { listAudioInputs, openAudioCapture, type OpenAudioCaptureOptions, type PendingAudioCapture } from "@/domains/study/audioInput";
import { recordSpeechClip, selectRecorderMime, type RecordingSession } from "@/domains/study/audioRecorder";
import { browserSpeech, speechLocale, type MicAccess, type SpeechListenOptions, type SpeechListenSession, type SpeechListener } from "@/domains/study/speech";
import { transcribeSpeech, type TranscribeSpeechRequest, type TranscribeSpeechResponse } from "@/domains/study/speechApi";
import { createWarmAudio } from "@/domains/study/warmCapture";
import { ApiRequestError } from "@/lib/http/errors";

const SPEECH_LANGUAGES = new Set<TranscribeSpeechRequest["language"]>([
  "es-419",
  "es-MX",
  "es-US",
  "es-ES",
  "es",
  "en-US",
  "en",
]);

export interface ApiSpeechDependencies {
  transcribe?: (payload: TranscribeSpeechRequest, options?: { signal?: AbortSignal }) => Promise<TranscribeSpeechResponse>;
  openCapture?: (options: OpenAudioCaptureOptions) => PendingAudioCapture;
  record?: typeof recordSpeechClip;
  fallback?: SpeechListener;
  recorderSupported?: () => boolean;
}

export function createApiSpeech(dependencies: ApiSpeechDependencies = {}): SpeechListener {
  const transcribe = dependencies.transcribe ?? transcribeSpeech;
  const openCapture = dependencies.openCapture ?? openAudioCapture;
  const record = dependencies.record ?? recordSpeechClip;
  const fallback = dependencies.fallback ?? browserSpeech;
  const recorderSupported = dependencies.recorderSupported ?? defaultRecorderSupported;
  const warm = createWarmAudio(openCapture);
  let generation = 0;
  let preferBrowser = !recorderSupported();

  const listener: SpeechListener = {
    microphoneState() {
      if (!recorderSupported()) {
        return fallback.microphoneState();
      }
      return readMicrophoneState();
    },
    requestMicrophone() {
      if (!recorderSupported()) {
        return fallback.requestMicrophone();
      }
      return requestMicrophone();
    },
    listMicrophones: listAudioInputs,
    watchDevices(onChange) {
      const media = navigator.mediaDevices;
      if (!media || typeof media.addEventListener !== "function") {
        return () => undefined;
      }
      const handle = () => onChange();
      media.addEventListener("devicechange", handle);
      return () => media.removeEventListener("devicechange", handle);
    },
    release() {
      generation += 1;
      warm.release();
      fallback.release?.();
    },
    listen(language, handlers, localeOrOptions) {
      if (preferBrowser || !recorderSupported()) {
        preferBrowser = true;
        return fallback.listen(language, handlers, localeOrOptions);
      }
      const options = resolveOptions(localeOrOptions);
      const abort = new AbortController();
      let stopped = false;
      let recording: RecordingSession | null = null;
      let fallbackSession: SpeechListenSession | null = null;
      let rawLevel = 0;
      const passGeneration = generation;

      const session: SpeechListenSession = {
        stop() {
          if (stopped) {
            return;
          }
          stopped = true;
          abort.abort();
          recording?.stop();
          fallbackSession?.stop();
        },
      };

      void run();
      return session;

      async function run() {
        try {
          const capture = await warm.ensure(options, (level) => {
            if (!stopped) {
              handlers.onLevel?.(level);
            }
          }, (level) => {
            rawLevel = level;
          });
          if (stopped || passGeneration !== generation || !capture) {
            return;
          }
          capture.resetPeak();
          handlers.onDeviceResolved?.(capture.activeLabel, capture.fellBackToDefault);
          handlers.onReady?.();
          recording = record({
            track: capture.track,
            readLevel: () => rawLevel,
            onSpeechStart() {
              if (!stopped) {
                handlers.onBusy?.();
              }
            },
          });
          const result = await recording.done;
          if (stopped || passGeneration !== generation) {
            return;
          }
          if (result.kind === "unsupported") {
            handoff(true);
            return;
          }
          if (result.kind === "aborted") {
            return;
          }
          if (result.kind !== "clip") {
            handlers.onSilent({ peakLevel: result.peakLevel || capture.peakLevel() });
            return;
          }
          handlers.onProcessing?.();
          const payload = speechPayload(language, options, result.clip.mimeType, result.clip.base64);
          try {
            const response = await transcribe(payload, { signal: abort.signal });
            if (stopped) {
              return;
            }
            if (!response.transcript.trim()) {
              handlers.onSilent({ peakLevel: result.clip.peakLevel });
              return;
            }
            handlers.onResult(response.transcript, response.alternatives);
          } catch (error) {
            if (stopped || abort.signal.aborted) {
              return;
            }
            if (error instanceof ApiRequestError && error.status === 401) {
              handlers.onSessionExpired?.();
              return;
            }
            const fallbackScope = fallbackScopeFor(error);
            if (fallbackScope) {
              handoff(fallbackScope === "permanent");
              return;
            }
            handlers.onService([]);
          }
        } catch (error) {
          if (stopped) {
            return;
          }
          if (isDenied(error)) {
            handlers.onDenied();
            return;
          }
          handlers.onUnavailable();
        }

        function handoff(permanent: boolean) {
          if (permanent) {
            preferBrowser = true;
          }
          generation += 1;
          warm.release();
          if (!stopped) {
            fallbackSession = fallback.listen(language, handlers, options);
          }
        }
      }
    },
  };

  return listener;
}

export const apiSpeech = createApiSpeech();

function speechPayload(
  language: "es" | "en",
  options: SpeechListenOptions,
  mimeType: string,
  audioBase64: string,
): TranscribeSpeechRequest {
  const hints = (options.hints ?? []).map((hint) => hint.trim()).filter((hint) => hint.length > 0 && hint.length <= 64 && !hint.includes("$")).slice(0, 10);
  return {
    audio_base64: audioBase64,
    mime_type: mimeType,
    language: speechLanguage(language, options.locale),
    ...(hints.length > 0 ? { phrase_hints: hints } : {}),
  };
}

function speechLanguage(language: "es" | "en", locale?: string): TranscribeSpeechRequest["language"] {
  const chosen = speechLocale(language, locale);
  if (SPEECH_LANGUAGES.has(chosen as TranscribeSpeechRequest["language"])) {
    return chosen as TranscribeSpeechRequest["language"];
  }
  return language === "en" ? "en-US" : "es-419";
}

function resolveOptions(localeOrOptions?: string | SpeechListenOptions): SpeechListenOptions {
  if (typeof localeOrOptions === "string" || localeOrOptions === undefined) {
    return { locale: localeOrOptions, deviceId: null, boost: "normal" };
  }
  return localeOrOptions;
}

function fallbackScopeFor(error: unknown): "permanent" | "transient" | null {
  if (!(error instanceof ApiRequestError)) {
    return null;
  }
  if (error.errorCode === "speech_unavailable") {
    return "permanent";
  }
  if (error.status === 503 || error.errorCode === "network_error") {
    return "transient";
  }
  return null;
}

function defaultRecorderSupported(): boolean {
  if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return false;
  }
  try {
    return selectRecorderMime((mime) => MediaRecorder.isTypeSupported(mime)) !== null;
  } catch {
    return false;
  }
}

async function readMicrophoneState(): Promise<MicAccess> {
  try {
    const status = await navigator.permissions?.query({ name: "microphone" as PermissionName });
    if (status?.state === "granted") {
      return "granted";
    }
    if (status?.state === "denied") {
      return "denied";
    }
  } catch {
    return "unknown";
  }
  return "unknown";
}

async function requestMicrophone(): Promise<Exclude<MicAccess, "unknown">> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return "unavailable";
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const track of stream.getTracks()) {
      track.stop();
    }
    return "granted";
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name === "NotFoundError" || name === "NotReadableError") {
      return "unavailable";
    }
    return "denied";
  }
}

function isDenied(error: unknown): boolean {
  const name = error instanceof DOMException ? error.name : "";
  return name === "NotAllowedError" || name === "SecurityError";
}
