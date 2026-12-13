import { z } from "zod";

const optionalUrl = z
  .string()
  .trim()
  .refine((value) => value.length === 0 || URL.canParse(value), { error: "Must be a URL" });

export const envSchema = z.object({
  VITE_API_BASE_URL: z.url().default("http://localhost:8000"),
  VITE_MEDIA_BASE_URL: optionalUrl.default(""),
});

export function readEnv(source: { VITE_API_BASE_URL?: string; VITE_MEDIA_BASE_URL?: string }) {
  return envSchema.parse({
    VITE_API_BASE_URL: source.VITE_API_BASE_URL || undefined,
    VITE_MEDIA_BASE_URL: source.VITE_MEDIA_BASE_URL || undefined,
  });
}

export const env = readEnv(import.meta.env);
