import { z } from "zod";

import {
  parseCreateResourcesSearch,
  parseModuleId,
} from "@/domains/create/createSearch";

export const catalogSearchSchema = z
  .object({
    tab: z.literal("library").optional().catch(undefined),
  })
  .transform((value): { tab?: "library" } => (value.tab === "library" ? { tab: "library" } : {}));

export type CatalogSearch = z.infer<typeof catalogSearchSchema>;

export function parseCatalogSearch(raw: Record<string, unknown>): CatalogSearch {
  const result = catalogSearchSchema.safeParse(raw);
  return result.success ? result.data : {};
}

export const studySearchSchema = z
  .object({
    module: z.string().min(1).optional().catch(undefined),
    from: z.literal("library").optional().catch(undefined),
  })
  .transform((value): { module?: string; from?: "library" } => ({
    ...(value.module !== undefined ? { module: value.module } : {}),
    ...(value.from === "library" ? { from: "library" } : {}),
  }));

export type StudySearch = z.infer<typeof studySearchSchema>;

export function parseStudySearch(raw: Record<string, unknown>): StudySearch {
  const result = studySearchSchema.safeParse(raw);
  return result.success ? result.data : {};
}

export const loginSearchSchema = z
  .object({
    redirect: z.string().optional().catch(undefined),
  })
  .transform((value): { redirect?: string } =>
    value.redirect !== undefined ? { redirect: value.redirect } : {},
  );

export type LoginSearch = z.infer<typeof loginSearchSchema>;

export function parseLoginSearch(raw: Record<string, unknown>): LoginSearch {
  const result = loginSearchSchema.safeParse(raw);
  return result.success ? result.data : {};
}

export { parseCreateResourcesSearch, parseModuleId };
