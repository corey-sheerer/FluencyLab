import { describe, expect, it, vi } from "vitest";

import { transcribeSpeech } from "@/domains/study/speechApi";

describe("transcribeSpeech", () => {
  it("posts the clip once and does not retry a 503", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ title: "Unavailable", status: 503, detail: "off", error_code: "speech_unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(
      transcribeSpeech(
        { audio_base64: "aG9sYQ==", mime_type: "audio/webm", language: "es-419", phrase_hints: ["olla"] },
        { fetchImpl },
      ),
    ).rejects.toMatchObject({ status: 503, errorCode: "speech_unavailable" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe("POST");
    expect(String(init.body)).toContain("olla");
  });

  it("returns the transcript", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ transcript: "cuchara", alternatives: ["cuchara"] }), { status: 200 }),
    );
    await expect(
      transcribeSpeech({ audio_base64: "aG9sYQ==", mime_type: "audio/webm;codecs=opus", language: "es-419" }, { fetchImpl }),
    ).resolves.toEqual({ transcript: "cuchara", alternatives: ["cuchara"] });
  });
});
