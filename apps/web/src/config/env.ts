import { z } from "zod";

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const optionalUrl = z
  .string()
  .trim()
  .refine((value) => value.length === 0 || URL.canParse(value), { error: "Must be a URL" });

const optionalEmulatorUrl = z
  .string()
  .trim()
  .refine((value) => value.length === 0 || isHttpUrl(value), {
    error: "Must be an http(s) URL",
  })
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined));

export const envSchema = z.object({
  VITE_API_BASE_URL: z.url().default("http://localhost:8000"),
  VITE_MEDIA_BASE_URL: optionalUrl.default(""),
  VITE_FIREBASE_API_KEY: z.string().trim().default(""),
  VITE_FIREBASE_AUTH_DOMAIN: z.string().trim().default(""),
  VITE_FIREBASE_PROJECT_ID: z.string().trim().default(""),
  VITE_FIREBASE_APP_ID: z.string().trim().default(""),
  VITE_FIREBASE_AUTH_EMULATOR_URL: optionalEmulatorUrl,
});

export interface EnvSource {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_MEDIA_BASE_URL?: string;
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_FIREBASE_AUTH_EMULATOR_URL?: string;
}

export function readEnv(source: EnvSource) {
  return envSchema.parse({
    VITE_API_BASE_URL: source.VITE_API_BASE_URL || undefined,
    VITE_MEDIA_BASE_URL: source.VITE_MEDIA_BASE_URL || undefined,
    VITE_FIREBASE_API_KEY: source.VITE_FIREBASE_API_KEY || undefined,
    VITE_FIREBASE_AUTH_DOMAIN: source.VITE_FIREBASE_AUTH_DOMAIN || undefined,
    VITE_FIREBASE_PROJECT_ID: source.VITE_FIREBASE_PROJECT_ID || undefined,
    VITE_FIREBASE_APP_ID: source.VITE_FIREBASE_APP_ID || undefined,
    VITE_FIREBASE_AUTH_EMULATOR_URL: source.VITE_FIREBASE_AUTH_EMULATOR_URL || undefined,
  });
}

export const env = readEnv(import.meta.env);
