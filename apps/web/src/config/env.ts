import { z } from "zod";

const envSchema = z.object({
  VITE_API_BASE_URL: z.url().default("http://localhost:8000"),
});

const rawEnv: unknown = {
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL || undefined,
};

export const env = envSchema.parse(rawEnv);
