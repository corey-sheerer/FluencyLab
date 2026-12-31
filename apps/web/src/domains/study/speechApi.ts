import type { components } from "@/api/schema";
import { request } from "@/lib/http/request";
import { z } from "zod";

const speechLanguages = ["es-419", "es-MX", "es-US", "es-ES", "es", "en-US", "en"] as const;

export const transcribeSpeechRequestSchema = z.object({
  audio_base64: z.string().min(1),
  mime_type: z.string().min(1),
  language: z.enum(speechLanguages),
  phrase_hints: z.array(z.string().min(1).max(64)).max(10).optional(),
}) satisfies z.ZodType<components["schemas"]["TranscribeSpeechRequest"]>;

export const transcribeSpeechResponseSchema = z.object({
  transcript: z.string(),
  alternatives: z.array(z.string()),
}) satisfies z.ZodType<components["schemas"]["TranscribeSpeechResponse"]>;

export type TranscribeSpeechRequest = z.infer<typeof transcribeSpeechRequestSchema>;
export type TranscribeSpeechResponse = z.infer<typeof transcribeSpeechResponseSchema>;

export function isSpeechLanguage(value: string): value is TranscribeSpeechRequest["language"] {
  return speechLanguages.some((language) => language === value);
}

export const SPEECH_REQUEST_TIMEOUT_MS = 12_000;

export interface TranscribeSpeechOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export function transcribeSpeech(
  payload: TranscribeSpeechRequest,
  options: TranscribeSpeechOptions = {},
): Promise<TranscribeSpeechResponse> {
  return request("/v1/speech/transcribe", {
    method: "POST",
    body: payload,
    schema: transcribeSpeechResponseSchema,
    timeoutMs: SPEECH_REQUEST_TIMEOUT_MS,
    retry: false,
    signal: options.signal,
    fetchImpl: options.fetchImpl,
  });
}
