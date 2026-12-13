import { describe, expect, it } from "vitest";

import { readEnv } from "@/config/env";

describe("readEnv", () => {
  it("defaults the media base URL to empty", () => {
    expect(readEnv({}).VITE_MEDIA_BASE_URL).toBe("");
  });

  it("accepts an absolute media base URL", () => {
    expect(readEnv({ VITE_MEDIA_BASE_URL: "https://storage.googleapis.com/fluencylab-media-dev" }).VITE_MEDIA_BASE_URL).toBe(
      "https://storage.googleapis.com/fluencylab-media-dev",
    );
  });

  it("rejects a media base URL that is not a URL", () => {
    expect(() => readEnv({ VITE_MEDIA_BASE_URL: "fluencylab-media-dev" })).toThrow(/URL/);
  });
});
