import type { components } from "@/api/schema";
import { z } from "zod";

export const cefrLevelSchema = z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]);
export type CEFRLevel = z.infer<typeof cefrLevelSchema>;

export const MAX_MODULE_RESOURCES = 50;

export const resourceTypeSchema = z.enum([
  "vocabulary",
  "song",
  "recipe",
  "story",
  "lesson",
  "exercise_set",
]) satisfies z.ZodType<components["schemas"]["ResourceType"]>;
export type ResourceType = z.infer<typeof resourceTypeSchema>;

const moduleVisualIconSchema = z
  .string()
  .regex(/^(lucide|tabler|fluent-emoji-flat|noto|phosphor):[a-z0-9-]+$/);
const moduleLanguageSchema = z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/);
const moduleResourceIdSchema = z.string().regex(/^[A-Z]+-[0-9A-F]{16}$/);

export const resourceRefSchema = z.object({
  id: z.string(),
  resource_type: resourceTypeSchema,
  title: z.string(),
}) satisfies z.ZodType<components["schemas"]["ResourceRef"]>;

export type ResourceRef = z.infer<typeof resourceRefSchema>;

export const moduleSchema = z.object({
  schema_version: z.literal("1.0"),
  id: z.string(),
  slug: z.string(),
  language: z.string(),
  visibility: z.enum(["global", "personal"]),
  owner_user_id: z.string().nullable(),
  curation_status: z.enum(["private", "pending_review", "approved"]),
  cefr_level: cefrLevelSchema.nullable(),
  title: z.string(),
  description: z.string(),
  visual_icon: z.string(),
  resources: z.array(resourceRefSchema),
  updated_at: z.string(),
}) satisfies z.ZodType<components["schemas"]["Module"]>;

export const moduleListSchema = z.array(moduleSchema);

export const createModuleRequestSchema = z.object({
  title: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(280),
  language: moduleLanguageSchema,
  cefr_level: cefrLevelSchema.nullable().optional(),
  visual_icon: moduleVisualIconSchema,
  resource_ids: z.array(moduleResourceIdSchema).max(MAX_MODULE_RESOURCES).optional(),
}) satisfies z.ZodType<components["schemas"]["CreateModuleRequest"]>;

export const updateModuleRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().min(1).max(280).optional(),
    cefr_level: cefrLevelSchema.nullable().optional(),
    visual_icon: moduleVisualIconSchema.optional(),
    resource_ids: z.array(moduleResourceIdSchema).max(MAX_MODULE_RESOURCES).optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: "At least one field must be updated.",
  }) satisfies z.ZodType<components["schemas"]["UpdateModuleRequest"]>;

export type CreateModuleInput = z.infer<typeof createModuleRequestSchema>;
export type UpdateModuleInput = z.infer<typeof updateModuleRequestSchema>;

const seedExampleSchema = z.object({
  target: z.string(),
  english: z.string(),
});

const visualAssetSchema = z.object({
  path: z.string(),
  concept_key: z.string(),
  alt: z.string(),
  style_version: z.string(),
});

const vocabularySenseSchema = z.object({
  sense_id: z.string(),
  context_tag: z.string(),
  translation: z.string(),
  definition: z.string(),
  frequency: z.enum(["common", "standard", "rare"]),
  visual_icon: z.string(),
  visual_asset: visualAssetSchema.nullable().optional(),
  seed_examples: z.array(seedExampleSchema),
});

const vocabularyItemSchema = z.object({
  lexeme_id: z.string(),
  term: z.string(),
  part_of_speech: z.enum(["noun", "verb", "adjective", "adverb", "other"]),
  senses: z.array(vocabularySenseSchema),
});

const vocabularySubtopicSchema = z.object({
  subtopic_id: z.string(),
  title: z.string(),
  sense_ids: z.array(z.string()),
});

const resourceEnvelopeShape = {
  schema_version: z.literal("1.0"),
  id: z.string(),
  language: z.string(),
  visibility: z.enum(["global", "personal"]),
  owner_user_id: z.string().nullable(),
  curation_status: z.enum(["private", "pending_review", "approved"]),
  cefr_level: cefrLevelSchema.nullable(),
  title: z.string(),
  visual_icon: z.string(),
  updated_at: z.string(),
};

export const resourceSummarySchema = z.object({
  ...resourceEnvelopeShape,
  resource_type: resourceTypeSchema,
}) satisfies z.ZodType<
  components["schemas"]["ResourceEnvelope"] & {
    resource_type: components["schemas"]["ResourceType"];
  }
>;

export const resourceListSchema = z.array(resourceSummarySchema);

export const vocabularyResourceSchema = z.object({
  ...resourceEnvelopeShape,
  resource_type: z.literal("vocabulary"),
  body: z.object({
    items: z.array(vocabularyItemSchema),
    subtopics: z.array(vocabularySubtopicSchema).optional(),
  }),
}) satisfies z.ZodType<components["schemas"]["VocabularyResource"]>;

export type CatalogModule = z.infer<typeof moduleSchema>;
export type CatalogResource = z.infer<typeof resourceSummarySchema>;
export type VocabularyResource = z.infer<typeof vocabularyResourceSchema>;
