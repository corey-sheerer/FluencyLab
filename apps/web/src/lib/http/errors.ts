import { z } from "zod";

export const problemDetailSchema = z.object({
  type: z.string().optional(),
  title: z.string(),
  status: z.number(),
  detail: z.string(),
  error_code: z.string(),
  errors: z.record(z.string(), z.string()).optional(),
});

export type ProblemDetailPayload = z.infer<typeof problemDetailSchema>;

export class ApiRequestError extends Error {
  readonly status: number;
  readonly errorCode: string;
  readonly title: string;
  readonly detail: string;
  readonly fieldErrors: Record<string, string>;

  constructor(payload: ProblemDetailPayload) {
    super(payload.detail || payload.title);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = "ApiRequestError";
    this.status = payload.status;
    this.errorCode = payload.error_code;
    this.title = payload.title;
    this.detail = payload.detail;
    this.fieldErrors = payload.errors ?? {};
  }
}

/**
 * Returns the trimmed detail message when `error` is an `ApiRequestError` with a
 * non-empty detail, or `fallback` otherwise.
 */
export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiRequestError) {
    const trimmed = error.detail.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }
  return fallback;
}
