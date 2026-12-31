export type MicBoostLevel = "normal" | "boost" | "high";

export type SpanishLocale = "es-419" | "es-US" | "es-MX" | "es-ES";

export const SPANISH_LOCALES: readonly SpanishLocale[] = ["es-419", "es-US", "es-MX", "es-ES"];

export interface MicPreferences {
  deviceId: string | null;
  boost: MicBoostLevel;
  spanishLocale: SpanishLocale;
}

export interface MicPreferenceStore {
  read(): MicPreferences;
  write(next: MicPreferences): void;
}

export const MIC_BOOST_GAIN: Record<MicBoostLevel, number> = {
  normal: 1,
  boost: 1.8,
  high: 2.6,
};

export const MIC_PREFERENCES_STORAGE_KEY = "fluencylab.mic-preferences";

export const DEFAULT_MIC_PREFERENCES: MicPreferences = {
  deviceId: null,
  boost: "normal",
  spanishLocale: "es-419",
};

type PreferenceStorage = Pick<Storage, "getItem" | "setItem">;

export function browserMicPreferences(storage?: PreferenceStorage): MicPreferenceStore {
  return {
    read() {
      try {
        const raw = (storage ?? localStorage).getItem(MIC_PREFERENCES_STORAGE_KEY);
        if (!raw) {
          return { ...DEFAULT_MIC_PREFERENCES };
        }
        return normalizeMicPreferences(JSON.parse(raw) as unknown);
      } catch {
        return { ...DEFAULT_MIC_PREFERENCES };
      }
    },
    write(next) {
      try {
        (storage ?? localStorage).setItem(MIC_PREFERENCES_STORAGE_KEY, JSON.stringify(normalizeMicPreferences(next)));
      } catch {
        return;
      }
    },
  };
}

let shared: MicPreferenceStore | undefined;

export function sharedMicPreferences(): MicPreferenceStore {
  shared ??= browserMicPreferences();
  return shared;
}

export function normalizeMicPreferences(value: unknown): MicPreferences {
  if (!value || typeof value !== "object") {
    return { ...DEFAULT_MIC_PREFERENCES };
  }
  const record = value as { deviceId?: unknown; boost?: unknown; spanishLocale?: unknown };
  const deviceId = typeof record.deviceId === "string" && record.deviceId.trim() !== "" ? record.deviceId : null;
  const boost: MicBoostLevel = record.boost === "boost" || record.boost === "high" || record.boost === "normal" ? record.boost : "normal";
  const spanishLocale = isSpanishLocale(record.spanishLocale) ? record.spanishLocale : DEFAULT_MIC_PREFERENCES.spanishLocale;
  return { deviceId, boost, spanishLocale };
}

export function isSpanishLocale(value: unknown): value is SpanishLocale {
  return SPANISH_LOCALES.some((locale) => locale === value);
}
