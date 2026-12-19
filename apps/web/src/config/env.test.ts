import { describe, expect, it } from "vitest";

import { readEnv } from "@/config/env";

describe("readEnv", () => {
  it("defaults the media base URL and Firebase config to empty when omitted", () => {
    const parsed = readEnv({});
    expect(parsed.VITE_MEDIA_BASE_URL).toBe("");
    expect(parsed.VITE_FIREBASE_API_KEY).toBe("");
    expect(parsed.VITE_FIREBASE_AUTH_DOMAIN).toBe("");
    expect(parsed.VITE_FIREBASE_PROJECT_ID).toBe("");
    expect(parsed.VITE_FIREBASE_APP_ID).toBe("");
    expect(parsed.VITE_FIREBASE_AUTH_EMULATOR_URL).toBeUndefined();
  });

  it("accepts an absolute media base URL", () => {
    expect(readEnv({ VITE_MEDIA_BASE_URL: "https://storage.googleapis.com/fluencylab-media-dev" }).VITE_MEDIA_BASE_URL).toBe(
      "https://storage.googleapis.com/fluencylab-media-dev",
    );
  });

  it("rejects a media base URL that is not a URL", () => {
    expect(() => readEnv({ VITE_MEDIA_BASE_URL: "fluencylab-media-dev" })).toThrow(/URL/);
  });

  it("parses Firebase client config and optional emulator URL", () => {
    const parsed = readEnv({
      VITE_FIREBASE_API_KEY: " demo-key ",
      VITE_FIREBASE_AUTH_DOMAIN: "hablacraft-local.firebaseapp.com",
      VITE_FIREBASE_PROJECT_ID: "hablacraft-local",
      VITE_FIREBASE_APP_ID: "1:000000000000:web:localdev",
      VITE_FIREBASE_AUTH_EMULATOR_URL: "http://127.0.0.1:9099",
    });

    expect(parsed.VITE_FIREBASE_API_KEY).toBe("demo-key");
    expect(parsed.VITE_FIREBASE_AUTH_DOMAIN).toBe("hablacraft-local.firebaseapp.com");
    expect(parsed.VITE_FIREBASE_PROJECT_ID).toBe("hablacraft-local");
    expect(parsed.VITE_FIREBASE_APP_ID).toBe("1:000000000000:web:localdev");
    expect(parsed.VITE_FIREBASE_AUTH_EMULATOR_URL).toBe("http://127.0.0.1:9099");
  });

  it("treats an empty Firebase auth emulator URL as undefined and rejects invalid or non-HTTP URLs", () => {
    expect(readEnv({ VITE_FIREBASE_AUTH_EMULATOR_URL: "" }).VITE_FIREBASE_AUTH_EMULATOR_URL).toBeUndefined();
    expect(readEnv({ VITE_FIREBASE_AUTH_EMULATOR_URL: "   " }).VITE_FIREBASE_AUTH_EMULATOR_URL).toBeUndefined();
    expect(() => readEnv({ VITE_FIREBASE_AUTH_EMULATOR_URL: "127.0.0.1:9099" })).toThrow(/URL/);
    expect(() => readEnv({ VITE_FIREBASE_AUTH_EMULATOR_URL: "ftp://127.0.0.1:9099" })).toThrow(/URL/);
    expect(() => readEnv({ VITE_FIREBASE_AUTH_EMULATOR_URL: "javascript:alert(1)" })).toThrow(/URL/);
  });
});
