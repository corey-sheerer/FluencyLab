import { listAudioInputs, type AudioCapture } from "@/domains/study/audioInput";
import {
  isDeniedError,
  readMicrophoneState,
  requestMicrophone as requestBrowserMicrophone,
  watchMediaDevices,
} from "@/domains/study/micAccess";
import {
  nextSpanishRecognitionLocale,
  resolveSpeechListenOptions,
  speechLocale,
  type MicAccess,
  type SpeechListenHandlers,
  type SpeechListenOptions,
  type SpeechListenSession,
  type SpeechListener,
  type SpeechPassInfo,
} from "@/domains/study/speechTypes";
import { createWarmAudio } from "@/domains/study/warmCapture";

interface SpeechRecognitionAlternative {
  transcript: string;
}

interface SpeechRecognitionResultItem {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultItem>;
}

interface SpeechRecognitionErrorEvent {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  onaudiostart: (() => void) | null;
  start: (track?: MediaStreamTrack) => void;
  stop: () => void;
  abort?: () => void;
}

interface SpeechRoot {
  SpeechRecognition?: new () => SpeechRecognitionInstance;
  webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
}

export const SPEECH_TEARDOWN_MS = 350;
export const SPEECH_ABORT_RETRY_MS = 40;

export function createBrowserSpeech(): SpeechListener {
  const warm = createWarmAudio();
  let teardown: Promise<void> = Promise.resolve();
  let captureGeneration = 0;

  const listener: SpeechListener = {
    microphoneState,
    requestMicrophone,
    listMicrophones: listAudioInputs,
    watchDevices: watchMediaDevices,
    release() {
      captureGeneration += 1;
      warm.release();
    },
    listen(language, handlers, localeOrOptions) {
      const options = resolveSpeechListenOptions(localeOrOptions);
      let stopped = false;
      let recognition: SpeechRecognitionInstance | null = null;
      let capture: AudioCapture | null = null;
      let retrying = false;
      let retries = 0;
      let readySent = false;
      let safety: ReturnType<typeof setTimeout> | undefined;
      let retryTimer: ReturnType<typeof setTimeout> | undefined;
      let settled = false;
      let resolveDone: () => void = () => undefined;
      const done = new Promise<void>((resolve) => {
        resolveDone = resolve;
      });
      const onLevel = (level: number) => {
        if (!stopped) {
          handlers.onLevel?.(level);
        }
      };
      const finish = () => {
        if (settled) {
          return;
        }
        settled = true;
        if (safety !== undefined) {
          clearTimeout(safety);
          safety = undefined;
        }
        if (retryTimer !== undefined) {
          clearTimeout(retryTimer);
          retryTimer = undefined;
        }
        resolveDone();
      };
      const prior = teardown;
      teardown = done;

      const session: SpeechListenSession = {
        stop() {
          if (stopped) {
            return;
          }
          stopped = true;
          warm.detachLevel(onLevel);
          if (!recognition || retrying) {
            retrying = false;
            finish();
            return;
          }
          abortRecognition(recognition);
        },
      };

      void run();
      return session;

      async function run() {
        let retain = false;
        const generation = captureGeneration;
        try {
          await prior;
          if (stopped || generation !== captureGeneration) {
            return;
          }
          capture = typeof navigator.mediaDevices?.getUserMedia === "function" ? await warm.ensure(options, onLevel) : null;
          if (stopped || generation !== captureGeneration) {
            warm.detachLevel(onLevel);
            return;
          }
          const Recognition = recognitionCtor();
          if (!Recognition) {
            handlers.onUnavailable();
            return;
          }
          if (capture) {
            capture.resetPeak();
            handlers.onDeviceResolved?.(capture.activeLabel, capture.fellBackToDefault);
          }
          recognition = new Recognition();
          const active = recognition;
          const supportsReady = "onaudiostart" in active;
          wireRecognition(active);
          startRecognition(active, capture?.track ?? null);
          retain = true;
          if (!supportsReady) {
            markReady();
          }
        } catch (error) {
          if (!stopped) {
            if (isDeniedError(error)) {
              handlers.onDenied();
            } else {
              handlers.onUnavailable();
            }
          }
        } finally {
          if (!retain) {
            finish();
          }
        }
      }

      function wireRecognition(active: SpeechRecognitionInstance) {
        active.lang = speechLocale(language, options.locale);
        active.continuous = true;
        active.interimResults = true;
        active.maxAlternatives = 5;
        active.onresult = (event) => {
          if (stopped) {
            return;
          }
          const heard = recognitionTranscripts(event.results);
          if (!heard.text && !heard.finalText) {
            return;
          }
          if (heard.finalText) {
            handlers.onResult(heard.finalText, heard.alternatives);
            return;
          }
          handlers.onHearing(heard.text);
        };
        active.onerror = (event) => {
          if (stopped) {
            return;
          }
          if (event.error === "aborted") {
            if (retries < 1) {
              retries += 1;
              scheduleRestart(active);
            }
            return;
          }
          if (event.error === "language-not-supported") {
            const next = nextSpanishRecognitionLocale(active.lang);
            if (!next) {
              handlers.onUnavailable();
              finish();
              return;
            }
            active.lang = next;
            scheduleRestart(active);
            return;
          }
          if (event.error === "not-allowed" || event.error === "service-not-allowed") {
            handlers.onDenied();
            return;
          }
          if (event.error === "no-speech") {
            handlers.onSilent(passInfo());
            return;
          }
          if (event.error === "network" || event.error === "audio-capture") {
            void inputLabels().then((labels) => {
              if (!stopped) {
                handlers.onService(labels);
              }
            });
            return;
          }
          handlers.onUnavailable();
        };
        active.onaudiostart = () => {
          markReady();
        };
        active.onend = () => {
          if (retrying) {
            return;
          }
          if (!stopped) {
            handlers.onEnd(passInfo());
          }
          finish();
        };
      }

      function markReady() {
        if (readySent || stopped) {
          return;
        }
        readySent = true;
        handlers.onReady?.();
      }

      function passInfo(): SpeechPassInfo {
        return { peakLevel: capture?.peakLevel() ?? 0 };
      }

      function scheduleRestart(active: SpeechRecognitionInstance) {
        if (retryTimer !== undefined) {
          clearTimeout(retryTimer);
        }
        retrying = true;
        retryTimer = setTimeout(() => {
          retryTimer = undefined;
          retrying = false;
          if (stopped) {
            finish();
            return;
          }
          try {
            const track = capture?.track.readyState === "ended" ? null : (capture?.track ?? null);
            startRecognition(active, track);
          } catch {
            handlers.onUnavailable();
            finish();
          }
        }, SPEECH_ABORT_RETRY_MS);
      }

      function abortRecognition(active: SpeechRecognitionInstance) {
        safety = setTimeout(() => {
          finish();
        }, SPEECH_TEARDOWN_MS);
        try {
          if (typeof active.abort === "function") {
            active.abort();
          } else {
            active.stop();
          }
        } catch {
          finish();
        }
      }
    },
  };

  return listener;
}

export const browserSpeech = createBrowserSpeech();

export function listenForSpeech(
  language: "es" | "en",
  handlers: SpeechListenHandlers,
  localeOrOptions?: string | SpeechListenOptions,
): SpeechListenSession {
  return browserSpeech.listen(language, handlers, localeOrOptions);
}

async function microphoneState(): Promise<MicAccess> {
  if (!recognitionCtor()) {
    return "unavailable";
  }
  return readMicrophoneState();
}

async function requestMicrophone(): Promise<Exclude<MicAccess, "unknown">> {
  if (!recognitionCtor()) {
    return "unavailable";
  }
  return requestBrowserMicrophone();
}

async function inputLabels(): Promise<string[]> {
  const devices = await listAudioInputs();
  return devices.map((device) => device.label);
}

export function recognitionTranscripts(results: ArrayLike<SpeechRecognitionResultItem>): {
  text: string;
  finalText: string;
  alternatives: string[];
} {
  let text = "";
  let finalText = "";
  let lastFinal: SpeechRecognitionResultItem | undefined;
  for (let index = 0; index < results.length; index += 1) {
    const result = results[index];
    const piece = result?.[0]?.transcript ?? "";
    text += piece;
    if (result?.isFinal) {
      finalText += piece;
      lastFinal = result;
    }
  }
  const alternatives: string[] = [];
  if (lastFinal) {
    const best = lastFinal[0]?.transcript ?? "";
    const prefix = finalText.slice(0, Math.max(0, finalText.length - best.length));
    for (let index = 0; index < lastFinal.length; index += 1) {
      const piece = lastFinal[index]?.transcript?.trim() ?? "";
      if (!piece) {
        continue;
      }
      const full = `${prefix}${piece}`.trim();
      if (!alternatives.includes(full)) {
        alternatives.push(full);
      }
    }
  }
  return { text: text.trim(), finalText: finalText.trim(), alternatives };
}

function recognitionCtor(): (new () => SpeechRecognitionInstance) | undefined {
  const root = globalThis as typeof globalThis & SpeechRoot;
  return root.SpeechRecognition ?? root.webkitSpeechRecognition;
}

function startRecognition(recognition: SpeechRecognitionInstance, track: MediaStreamTrack | null) {
  if (track && track.readyState !== "ended") {
    try {
      recognition.start(track);
      return;
    } catch (error) {
      if (!isTrackStartUnsupported(error)) {
        throw error;
      }
    }
  }
  recognition.start();
}

function isTrackStartUnsupported(error: unknown): boolean {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  return name === "TypeError" || name === "NotSupportedError" || name === "InvalidStateError";
}
