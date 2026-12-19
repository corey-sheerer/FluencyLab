import type { ZodType } from "zod";

import { env } from "@/config/env";
import { ApiRequestError, problemDetailSchema } from "@/lib/http/errors";

const RETRY_BACKOFF_MS = [300, 900, 2100] as const;
const MAX_ATTEMPTS = 3;
export const DEFAULT_TIMEOUT_MS = 15_000;

export interface GetAccessTokenOptions {
  forceRefresh?: boolean;
}

export interface HttpAuthConfig {
  getAccessToken?: (options?: GetAccessTokenOptions) => Promise<string | null> | string | null;
  onUnauthorized?: () => void;
}

let authConfig: HttpAuthConfig = {};

export function configureHttpAuth(config: HttpAuthConfig): () => void {
  authConfig = config;
  return () => {
    if (authConfig === config) {
      authConfig = {};
    }
  };
}

export function resetHttpAuth(): void {
  authConfig = {};
}

export interface RequestOptions<TResponse> {
  method?: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: HeadersInit;
  signal?: AbortSignal;
  idempotencyKey?: string;
  retry?: boolean;
  skipAuth?: boolean;
  getAccessToken?: HttpAuthConfig["getAccessToken"];
  onUnauthorized?: HttpAuthConfig["onUnauthorized"];
  timeoutMs?: number;
  schema: ZodType<TResponse>;
  fetchImpl?: typeof fetch;
  sleep?: (milliseconds: number) => Promise<void>;
  random?: () => number;
}

function defaultSleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function isTransientStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

function mayRetryMethod(
  method: string,
  options: Pick<RequestOptions<unknown>, "retry" | "idempotencyKey">,
): boolean {
  if (method === "GET" || method === "HEAD") {
    return true;
  }
  return options.retry === true || options.idempotencyKey !== undefined;
}

function delayForAttempt(attemptIndex: number, random: () => number, response: Response): number {
  if (response.status === 429 || response.status === 503) {
    const retryAfter = response.headers.get("Retry-After");
    if (retryAfter) {
      const seconds = Number(retryAfter);
      if (Number.isFinite(seconds) && seconds >= 0) {
        return seconds * 1000;
      }
      const when = Date.parse(retryAfter);
      if (!Number.isNaN(when)) {
        return Math.max(0, when - Date.now());
      }
    }
  }

  const fallback = RETRY_BACKOFF_MS[RETRY_BACKOFF_MS.length - 1] ?? 2100;
  const base = RETRY_BACKOFF_MS[attemptIndex] ?? fallback;
  return base + Math.floor(random() * base * 0.2);
}

function resolveUrl(path: string): string {
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }
  const base = env.VITE_API_BASE_URL.replace(/\/$/, "");
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${base}${suffix}`;
}

function isFormData(body: unknown): body is FormData {
  return typeof FormData !== "undefined" && body instanceof FormData;
}

function normalizeToken(token: string | null | undefined): string | null {
  if (typeof token !== "string") {
    return null;
  }
  const trimmed = token.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseJson(text: string): unknown {
  if (text.trim().length === 0) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function errorFromResponse(status: number, statusText: string, body: unknown): ApiRequestError {
  const parsed = problemDetailSchema.safeParse(body);
  if (parsed.success) {
    return new ApiRequestError(parsed.data);
  }
  const detail = statusText.length > 0 ? statusText : `Request failed with status ${status}.`;
  return new ApiRequestError({
    status,
    title: "Request failed",
    detail,
    error_code: "http_error",
  });
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && (error.name === "AbortError" || error.name === "TimeoutError")) ||
    (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError"))
  );
}

function timeoutError(): ApiRequestError {
  return new ApiRequestError({
    status: 408,
    title: "Request timed out",
    detail: "The request exceeded the time limit.",
    error_code: "timeout",
  });
}

function networkError(error: TypeError): ApiRequestError {
  return new ApiRequestError({
    status: 503,
    title: "Network error",
    detail: error.message,
    error_code: "network_error",
  });
}

async function resolveInitialToken(
  getAccessToken: HttpAuthConfig["getAccessToken"],
): Promise<string | null> {
  if (!getAccessToken) {
    return null;
  }
  try {
    return normalizeToken(await getAccessToken({ forceRefresh: false }));
  } catch {
    return null;
  }
}

async function refreshAccessToken(
  getAccessToken: HttpAuthConfig["getAccessToken"],
  failedToken: string,
): Promise<string | null> {
  if (!getAccessToken) {
    return null;
  }
  try {
    const nextToken = normalizeToken(await getAccessToken({ forceRefresh: true }));
    if (!nextToken || nextToken === failedToken) {
      return null;
    }
    return nextToken;
  } catch {
    return null;
  }
}

export async function request<TResponse>(
  path: string,
  options: RequestOptions<TResponse>,
): Promise<TResponse> {
  const method = options.method ?? "GET";
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const url = resolveUrl(path);
  const getAccessToken = options.getAccessToken ?? authConfig.getAccessToken;
  const onUnauthorized = options.onUnauthorized ?? authConfig.onUnauthorized;

  let lastError: ApiRequestError | null = null;
  let attempt = 0;
  let authRetryUsed = false;
  let overrideToken: string | null = null;

  while (attempt < MAX_ATTEMPTS) {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;
    const headers = new Headers(options.headers);
    if (!headers.has("Accept")) {
      headers.set("Accept", "application/json");
    }

    let bodyPayload: BodyInit | undefined;
    if (options.body !== undefined) {
      if (isFormData(options.body)) {
        bodyPayload = options.body;
      } else {
        if (!headers.has("Content-Type")) {
          headers.set("Content-Type", "application/json");
        }
        bodyPayload = JSON.stringify(options.body);
      }
    }

    if (options.idempotencyKey) {
      headers.set("Idempotency-Key", options.idempotencyKey);
    }

    let sentToken: string | null = null;
    if (!options.skipAuth && !headers.has("Authorization")) {
      sentToken = overrideToken ?? (await resolveInitialToken(getAccessToken));
      if (sentToken) {
        headers.set("Authorization", `Bearer ${sentToken}`);
      }
    }

    try {
      const response = await fetchImpl(url, {
        method,
        headers,
        body: bodyPayload,
        signal,
      });
      const body = parseJson(await response.text());

      if (!response.ok) {
        const error = errorFromResponse(response.status, response.statusText, body);

        if (response.status === 401) {
          if (!authRetryUsed && !options.skipAuth && sentToken !== null && getAccessToken) {
            authRetryUsed = true;
            const refreshed = await refreshAccessToken(getAccessToken, sentToken);
            if (refreshed) {
              overrideToken = refreshed;
              continue;
            }
          }
          if (!options.skipAuth) {
            onUnauthorized?.();
          }
          throw error;
        }

        const canTryAgain =
          attempt + 1 < MAX_ATTEMPTS &&
          isTransientStatus(response.status) &&
          mayRetryMethod(method, options);
        if (canTryAgain) {
          lastError = error;
          await sleep(delayForAttempt(attempt, random, response));
          attempt += 1;
          continue;
        }
        throw error;
      }

      const parsed = options.schema.safeParse(body);
      if (!parsed.success) {
        throw new ApiRequestError({
          status: response.status,
          title: "Unexpected response",
          detail: "The server returned a payload that does not match the expected shape.",
          error_code: "invalid_response",
        });
      }
      return parsed.data;
    } catch (error) {
      if (error instanceof ApiRequestError) {
        throw error;
      }
      if (options.signal?.aborted) {
        throw error;
      }
      if (timeoutSignal.aborted || isAbortError(error)) {
        throw timeoutError();
      }
      if (error instanceof TypeError && attempt + 1 < MAX_ATTEMPTS && mayRetryMethod(method, options)) {
        lastError = networkError(error);
        await sleep(delayForAttempt(attempt, random, new Response(null, { status: 503 })));
        attempt += 1;
        continue;
      }
      if (error instanceof TypeError) {
        throw networkError(error);
      }
      throw error;
    }
  }

  throw (
    lastError ??
    new ApiRequestError({
      status: 503,
      title: "Request failed",
      detail: "The request failed after multiple attempts.",
      error_code: "request_failed",
    })
  );
}
