import {
  listAudioInputs,
  openAudioCapture,
  type AudioCapture,
  type AudioInputDevice,
  type PendingAudioCapture,
} from "@/domains/study/audioInput";
import type { MicBoostLevel } from "@/domains/study/micPreferences";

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

export type MicAccess = "unknown" | "granted" | "denied" | "unavailable";

export interface SpeechPassInfo {
  peakLevel: number;
}

export interface SpeechListenHandlers {
  onHearing: (transcript: string) => void;
  onResult: (transcript: string, alternatives?: readonly string[]) => void;
  onUnavailable: () => void;
  onDenied: () => void;
  onSilent: (info?: SpeechPassInfo) => void;
  onService: (microphones: readonly string[]) => void;
  onSessionExpired?: () => void;
  onEnd: (info?: SpeechPassInfo) => void;
  onReady?: () => void;
  onLevel?: (level: number) => void;
  onDeviceResolved?: (label: string | null, fellBackToDefault: boolean) => void;
  onBusy?: () => void;
  onProcessing?: () => void;
}

export interface SpeechListenOptions {
  locale?: string;
  deviceId?: string | null;
  boost?: MicBoostLevel;
  hints?: readonly string[];
}

export interface SpeechListenSession {
  stop: () => void;
}

export interface SpeechListener {
  microphoneState: () => Promise<MicAccess>;
  requestMicrophone: () => Promise<Exclude<MicAccess, "unknown">>;
  listen: (language: "es" | "en", handlers: SpeechListenHandlers, localeOrOptions?: string | SpeechListenOptions) => SpeechListenSession;
  listMicrophones?: () => Promise<readonly AudioInputDevice[]>;
  watchDevices?: (onChange: () => void) => () => void;
  release?: () => void;
}

export const SPEECH_TEARDOWN_MS = 350;
export const SPEECH_ABORT_RETRY_MS = 40;
export const SPANISH_LOCALE_FALLBACKS = ["es-419", "es-MX", "es-US", "es-ES", "es"] as const;

interface WarmCapture {
  key: string;
  pending: PendingAudioCapture;
  capture: AudioCapture | null;
  publish: ((level: number) => void) | null;
}

export function speechLocale(language: "es" | "en", locale?: string): string {
  const chosen = locale?.trim();
  if (chosen) {
    return chosen;
  }
  return language === "en" ? "en-US" : "es-419";
}

export function createBrowserSpeech(): SpeechListener {
  let warm: WarmCapture | null = null;
  let teardown: Promise<void> = Promise.resolve();
  let captureGeneration = 0;

  const listener: SpeechListener = {
    microphoneState,
    requestMicrophone,
    listMicrophones: listAudioInputs,
    watchDevices(onChange) {
      const media = navigator.mediaDevices;
      if (!media || typeof media.addEventListener !== "function") {
        return () => undefined;
      }
      const handle = () => {
        onChange();
      };
      media.addEventListener("devicechange", handle);
      return () => {
        media.removeEventListener("devicechange", handle);
      };
    },
    release() {
      captureGeneration += 1;
      const current = warm;
      warm = null;
      current?.pending.stop();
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
      let published: ((level: number) => void) | null = null;
      let settled = false;
      let resolveDone: () => void = () => undefined;
      const done = new Promise<void>((resolve) => {
        resolveDone = resolve;
      });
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
          if (warm && published && warm.publish === published) {
            warm.publish = null;
          }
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
          capture = await ensureWarm(options, (level) => {
            if (!stopped) {
              handlers.onLevel?.(level);
            }
          });
          published = warm?.publish ?? null;
          if (stopped || generation !== captureGeneration) {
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
            if (isDenied(error)) {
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

  async function ensureWarm(options: SpeechListenOptions, onLevel: (level: number) => void): Promise<AudioCapture | null> {
    if (!navigator.mediaDevices?.getUserMedia) {
      return null;
    }
    const deviceId = options.deviceId ?? null;
    const boost = options.boost ?? "normal";
    const key = `${deviceId ?? ""}\n${boost}`;
    if (warm && warm.key === key) {
      try {
        const capture = warm.capture ?? (await warm.pending.ready);
        if (warm?.key !== key || capture.track.readyState === "ended") {
          return reopen(key, deviceId, boost, onLevel);
        }
        warm.capture = capture;
        warm.publish = onLevel;
        capture.resetPeak();
        return capture;
      } catch (error) {
        if (isAbort(error)) {
          return null;
        }
        throw error;
      }
    }
    return reopen(key, deviceId, boost, onLevel);
  }

  async function reopen(key: string, deviceId: string | null, boost: MicBoostLevel, onLevel: (level: number) => void): Promise<AudioCapture | null> {
    const previous = warm;
    warm = null;
    previous?.pending.stop();
    const pending = openAudioCapture({
      deviceId,
      boost,
      onLevel: (level) => {
        warm?.publish?.(level);
      },
    });
    const next: WarmCapture = { key, pending, capture: null, publish: onLevel };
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

export const browserSpeech = createBrowserSpeech();

export function listenForSpeech(
  language: "es" | "en",
  handlers: SpeechListenHandlers,
  localeOrOptions?: string | SpeechListenOptions,
): SpeechListenSession {
  return browserSpeech.listen(language, handlers, localeOrOptions);
}

export function resolveSpeechListenOptions(localeOrOptions?: string | SpeechListenOptions): SpeechListenOptions {
  if (typeof localeOrOptions === "string" || localeOrOptions === undefined) {
    return { locale: localeOrOptions, deviceId: null, boost: "normal" };
  }
  return {
    locale: localeOrOptions.locale,
    deviceId: localeOrOptions.deviceId ?? null,
    boost: localeOrOptions.boost ?? "normal",
    hints: localeOrOptions.hints,
  };
}

async function microphoneState(): Promise<MicAccess> {
  if (!recognitionCtor()) {
    return "unavailable";
  }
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
  if (!recognitionCtor() || !navigator.mediaDevices?.getUserMedia) {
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

function isDenied(error: unknown): boolean {
  const name = error instanceof DOMException ? error.name : "";
  return name === "NotAllowedError" || name === "SecurityError";
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function nextSpanishRecognitionLocale(current: string): string | null {
  if (!current.toLowerCase().startsWith("es")) {
    return null;
  }
  const index = SPANISH_LOCALE_FALLBACKS.indexOf(current as (typeof SPANISH_LOCALE_FALLBACKS)[number]);
  const next = SPANISH_LOCALE_FALLBACKS[index >= 0 ? index + 1 : 0];
  return next && next !== current ? next : null;
}
