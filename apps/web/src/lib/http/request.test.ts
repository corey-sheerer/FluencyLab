import { http, HttpResponse, delay } from "msw";
import { z } from "zod";
import { describe, expect, it, vi } from "vitest";

import { server } from "@/test/setup";
import { ApiRequestError } from "@/lib/http/errors";
import { DEFAULT_TIMEOUT_MS, request } from "@/lib/http/request";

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
});
