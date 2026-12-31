import type { AudioInputDevice } from "@/domains/study/audioInput";
import type { MicBoostLevel } from "@/domains/study/micPreferences";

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

export const SPANISH_LOCALE_FALLBACKS = ["es-419", "es-MX", "es-US", "es-ES", "es"] as const;

export function speechLocale(language: "es" | "en", locale?: string): string {
  const chosen = locale?.trim();
  if (chosen) {
    return chosen;
  }
  return language === "en" ? "en-US" : "es-419";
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

export function nextSpanishRecognitionLocale(current: string): string | null {
  if (!current.toLowerCase().startsWith("es")) {
    return null;
  }
  const index = SPANISH_LOCALE_FALLBACKS.findIndex((locale) => locale === current);
  const next = SPANISH_LOCALE_FALLBACKS[index >= 0 ? index + 1 : 0];
  return next && next !== current ? next : null;
}
