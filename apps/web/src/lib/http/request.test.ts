import { http, HttpResponse, delay } from "msw";
import { z } from "zod";
import { afterEach, describe, expect, it, vi } from "vitest";

import { server } from "@/test/setup";
import { ApiRequestError } from "@/lib/http/errors";
import { configureHttpAuth, DEFAULT_TIMEOUT_MS, request, resetHttpAuth } from "@/lib/http/request";

const healthSchema = z.object({
  ok: z.boolean(),
});

async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  return null;
}

describe("request", () => {
  afterEach(() => {
    resetHttpAuth();
  });

  it("retries a 503 with exponential backoff and then returns the recovered body", async () => {
    const delays: number[] = [];
    let calls = 0;

    server.use(
      http.get("http://localhost:8000/health", () => {
        calls += 1;
        if (calls < 3) {
          return HttpResponse.json(
            {
              title: "Unavailable",
              status: 503,
              detail: "Upstream is restarting.",
              error_code: "upstream_unavailable",
            },
            { status: 503 },
          );
        }
        return HttpResponse.json({ ok: true });
      }),
    );

    const result = await request("/health", {
      schema: healthSchema,
      random: () => 0,
      sleep: async (milliseconds) => {
        delays.push(milliseconds);
      },
    });

    expect(calls).toBe(3);
    expect(delays).toEqual([300, 900]);
    expect(result).toEqual({ ok: true });
  });

  it("throws the ProblemDetail immediately on 422 without retrying", async () => {
    let calls = 0;
    const sleep = vi.fn(async () => {});

    server.use(
      http.post("http://localhost:8000/senses", () => {
        calls += 1;
        return HttpResponse.json(
          {
            title: "Validation failed",
            status: 422,
            detail: "The lemma is required.",
            error_code: "validation_error",
            errors: { lemma: "Required" },
          },
          { status: 422 },
        );
      }),
    );

    const error = await captureError(
      request("/senses", {
        method: "POST",
        body: { lemma: "" },
        schema: z.object({ id: z.string() }),
        sleep,
      }),
    );

    expect(error).toBeInstanceOf(ApiRequestError);
    if (!(error instanceof ApiRequestError)) {
      throw error;
    }
    expect(error.status).toBe(422);
    expect(error.errorCode).toBe("validation_error");
    expect(error.title).toBe("Validation failed");
    expect(error.detail).toBe("The lemma is required.");
    expect(error.fieldErrors).toEqual({ lemma: "Required" });
    expect(calls).toBe(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("does not retry an unsafe POST that fails with 503 unless retry is requested", async () => {
    let calls = 0;
    const sleep = vi.fn(async () => {});

    server.use(
      http.post("http://localhost:8000/modules", () => {
        calls += 1;
        return HttpResponse.json(
          {
            title: "Unavailable",
            status: 503,
            detail: "Try again shortly.",
            error_code: "upstream_unavailable",
          },
          { status: 503 },
        );
      }),
    );

    const error = await captureError(
      request("/modules", {
        method: "POST",
        body: { title: "Cooking" },
        schema: healthSchema,
        sleep,
      }),
    );

    expect(error).toBeInstanceOf(ApiRequestError);
    expect(calls).toBe(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("fails with a timeout error when the response never arrives", async () => {
    server.use(
      http.get("http://localhost:8000/slow", async () => {
        await delay("infinite");
        return HttpResponse.json({ ok: true });
      }),
    );

    const error = await captureError(
      request("/slow", {
        schema: healthSchema,
        timeoutMs: 30,
      }),
    );

    expect(error).toBeInstanceOf(ApiRequestError);
    if (!(error instanceof ApiRequestError)) {
      throw error;
    }
    expect(error.status).toBe(408);
    expect(error.errorCode).toBe("timeout");
    expect(DEFAULT_TIMEOUT_MS).toBe(15_000);
  });

  it("arms a 15 second timeout signal by default", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    server.use(
      http.get("http://localhost:8000/health", () => HttpResponse.json({ ok: true })),
    );

    await request("/health", { schema: healthSchema });

    expect(timeout).toHaveBeenCalledWith(15_000);
    timeout.mockRestore();
  });

  it("attaches Bearer token from configured auth and skips it when skipAuth is true", async () => {
    const seenAuthHeaders: Array<string | null> = [];
    const getAccessToken = vi.fn(async () => "token-123");
    configureHttpAuth({ getAccessToken });

    server.use(
      http.get("http://localhost:8000/v1/me", ({ request: req }) => {
        seenAuthHeaders.push(req.headers.get("Authorization"));
        return HttpResponse.json({ ok: true });
      }),
    );

    await request("/v1/me", { schema: healthSchema });
    await request("/v1/me", { schema: healthSchema, skipAuth: true });

    expect(seenAuthHeaders).toEqual(["Bearer token-123", null]);
    expect(getAccessToken).toHaveBeenCalledTimes(1);
    expect(getAccessToken).toHaveBeenCalledWith({ forceRefresh: false });
  });

  it("refreshes the token once on 401 and replays GET requests", async () => {
    const seenTokens: Array<string | null> = [];
    const onUnauthorized = vi.fn();
    const getAccessToken = vi.fn(async (opts?: { forceRefresh?: boolean }) =>
      opts?.forceRefresh ? "fresh-token" : "stale-token",
    );
    configureHttpAuth({ getAccessToken, onUnauthorized });

    server.use(
      http.get("http://localhost:8000/v1/me", ({ request: req }) => {
        const authHeader = req.headers.get("Authorization");
        seenTokens.push(authHeader);
        if (authHeader === "Bearer stale-token") {
          return HttpResponse.json(
            {
              title: "Unauthorized",
              status: 401,
              detail: "Token expired",
              error_code: "token_expired",
            },
            { status: 401 },
          );
        }
        return HttpResponse.json({ ok: true });
      }),
    );

    const result = await request("/v1/me", { schema: healthSchema });

    expect(result).toEqual({ ok: true });
    expect(seenTokens).toEqual(["Bearer stale-token", "Bearer fresh-token"]);
    expect(getAccessToken).toHaveBeenNthCalledWith(1, { forceRefresh: false });
    expect(getAccessToken).toHaveBeenNthCalledWith(2, { forceRefresh: true });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("refreshes once on 401 and replays POST requests with JSON and FormData payloads", async () => {
    const seenBodies: Array<unknown> = [];
    const getAccessToken = vi.fn(async (opts?: { forceRefresh?: boolean }) =>
      opts?.forceRefresh ? "fresh-post-token" : "stale-post-token",
    );
    configureHttpAuth({ getAccessToken });

    server.use(
      http.post("http://localhost:8000/v1/speech/transcribe", async ({ request: req }) => {
        const auth = req.headers.get("Authorization");
        const payload = (await req.json()) as { audio_base64: string };
        seenBodies.push({ auth, payload });
        if (auth === "Bearer stale-post-token") {
          return HttpResponse.json(
            { title: "Unauthorized", status: 401, detail: "Expired", error_code: "unauthorized" },
            { status: 401 },
          );
        }
        return HttpResponse.json({ ok: true });
      }),
      http.post("http://localhost:8000/v1/upload", async ({ request: req }) => {
        const auth = req.headers.get("Authorization");
        const form = await req.formData();
        seenBodies.push({ auth, field: form.get("kind") });
        if (auth === "Bearer stale-post-token") {
          return HttpResponse.json(
            { title: "Unauthorized", status: 401, detail: "Expired", error_code: "unauthorized" },
            { status: 401 },
          );
        }
        return HttpResponse.json({ ok: true });
      }),
    );

    const jsonResult = await request("/v1/speech/transcribe", {
      method: "POST",
      body: { audio_base64: "YQ==" },
      retry: false,
      schema: healthSchema,
    });

    const formData = new FormData();
    formData.set("kind", "clip");
    const formResult = await request("/v1/upload", {
      method: "POST",
      body: formData,
      retry: false,
      schema: healthSchema,
    });

    expect(jsonResult).toEqual({ ok: true });
    expect(formResult).toEqual({ ok: true });
    expect(seenBodies).toEqual([
      { auth: "Bearer stale-post-token", payload: { audio_base64: "YQ==" } },
      { auth: "Bearer fresh-post-token", payload: { audio_base64: "YQ==" } },
      { auth: "Bearer stale-post-token", field: "clip" },
      { auth: "Bearer fresh-post-token", field: "clip" },
    ]);
  });

  it("stops after a single 401 replay and calls onUnauthorized when the retry still returns 401", async () => {
    let calls = 0;
    const onUnauthorized = vi.fn();
    const getAccessToken = vi.fn(async (opts?: { forceRefresh?: boolean }) =>
      opts?.forceRefresh ? "fresh-token" : "stale-token",
    );
    configureHttpAuth({ getAccessToken, onUnauthorized });

    server.use(
      http.get("http://localhost:8000/v1/me", () => {
        calls += 1;
        return HttpResponse.json(
          { title: "Unauthorized", status: 401, detail: "Revoked", error_code: "token_revoked" },
          { status: 401 },
        );
      }),
    );

    const error = await captureError(request("/v1/me", { schema: healthSchema }));

    expect(error).toBeInstanceOf(ApiRequestError);
    if (!(error instanceof ApiRequestError)) {
      throw error;
    }
    expect(error.status).toBe(401);
    expect(error.errorCode).toBe("token_revoked");
    expect(calls).toBe(2);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("calls onUnauthorized without retrying when refresh returns an empty or identical token, no token was sent, or refresh throws", async () => {
    let calls = 0;
    server.use(
      http.get("http://localhost:8000/v1/me", () => {
        calls += 1;
        return HttpResponse.json(
          { title: "Unauthorized", status: 401, detail: "Missing or invalid", error_code: "unauthorized" },
          { status: 401 },
        );
      }),
    );

    const onUnauthSame = vi.fn();
    const sameErr = await captureError(
      request("/v1/me", {
        schema: healthSchema,
        getAccessToken: async () => "same-token",
        onUnauthorized: onUnauthSame,
      }),
    );
    expect(sameErr).toBeInstanceOf(ApiRequestError);
    expect(calls).toBe(1);
    expect(onUnauthSame).toHaveBeenCalledTimes(1);

    const onUnauthEmpty = vi.fn();
    const emptyErr = await captureError(
      request("/v1/me", {
        schema: healthSchema,
        getAccessToken: async (opts) => (opts?.forceRefresh ? "" : "token-1"),
        onUnauthorized: onUnauthEmpty,
      }),
    );
    expect(emptyErr).toBeInstanceOf(ApiRequestError);
    expect(calls).toBe(2);
    expect(onUnauthEmpty).toHaveBeenCalledTimes(1);

    const onUnauthNone = vi.fn();
    const noneErr = await captureError(
      request("/v1/me", {
        schema: healthSchema,
        getAccessToken: async () => null,
        onUnauthorized: onUnauthNone,
      }),
    );
    expect(noneErr).toBeInstanceOf(ApiRequestError);
    expect(calls).toBe(3);
    expect(onUnauthNone).toHaveBeenCalledTimes(1);

    const onUnauthThrow = vi.fn();
    const throwErr = await captureError(
      request("/v1/me", {
        schema: healthSchema,
        getAccessToken: async (opts) => {
          if (opts?.forceRefresh) {
            throw new Error("refresh failed");
          }
          return "token-1";
        },
        onUnauthorized: onUnauthThrow,
      }),
    );
    expect(throwErr).toBeInstanceOf(ApiRequestError);
    expect(calls).toBe(4);
    expect(onUnauthThrow).toHaveBeenCalledTimes(1);
  });
});
