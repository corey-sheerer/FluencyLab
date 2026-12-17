import { afterEach, describe, expect, it } from "vitest";

import {
  browserMicPreferences,
  MIC_PREFERENCES_STORAGE_KEY,
  type MicPreferenceStore,
} from "@/domains/study/micPreferences";

describe("mic preferences", () => {
  afterEach(() => {
    localStorage.removeItem(MIC_PREFERENCES_STORAGE_KEY);
  });

  it("reads and writes a microphone and boost level", () => {
    const store = browserMicPreferences(memoryStorage());
    expect(store.read()).toEqual({ deviceId: null, boost: "normal", spanishLocale: "es-419" });
    store.write({ deviceId: "headset", boost: "high", spanishLocale: "es-MX" });
    expect(store.read()).toEqual({ deviceId: "headset", boost: "high", spanishLocale: "es-MX" });
  });

  it("ignores corrupt storage and falls back when storage throws", () => {
    const storage = memoryStorage();
    storage.setItem(MIC_PREFERENCES_STORAGE_KEY, "{");
    expect(browserMicPreferences(storage).read()).toEqual({ deviceId: null, boost: "normal", spanishLocale: "es-419" });

    storage.setItem(MIC_PREFERENCES_STORAGE_KEY, JSON.stringify({ deviceId: 4, boost: "louder", spanishLocale: "es-AR" }));
    expect(browserMicPreferences(storage).read()).toEqual({ deviceId: null, boost: "normal", spanishLocale: "es-419" });

    const throwing: Pick<Storage, "getItem" | "setItem"> = {
      getItem() {
        throw new Error("blocked");
      },
      setItem() {
        throw new Error("blocked");
      },
    };
    const store = browserMicPreferences(throwing);
    expect(store.read()).toEqual({ deviceId: null, boost: "normal", spanishLocale: "es-419" });
    expect(() => {
      store.write({ deviceId: "headset", boost: "boost", spanishLocale: "es-419" });
    }).not.toThrow();
  });

  it("persists through the browser localStorage adapter", () => {
    const store: MicPreferenceStore = browserMicPreferences();
    store.write({ deviceId: "built-in", boost: "boost", spanishLocale: "es-ES" });
    expect(browserMicPreferences().read()).toEqual({ deviceId: "built-in", boost: "boost", spanishLocale: "es-ES" });
  });
});

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    key() {
      return null;
    },
    removeItem(key: string) {
      values.delete(key);
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
  };
}
