import type { components } from "@/api/schema";
import { z } from "zod";

const cefrLevelSchema = z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]);
const resourceTypeSchema = z.enum(["vocabulary", "song", "recipe", "story", "lesson", "exercise_set"]);

const resourceRefSchema = z.object({
  id: z.string(),
  resource_type: resourceTypeSchema,
  title: z.string(),
});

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

export const vocabularyResourceSchema = z.object({
  schema_version: z.literal("1.0"),
  id: z.string(),
  language: z.string(),
  resource_type: z.literal("vocabulary"),
  visibility: z.enum(["global", "personal"]),
  owner_user_id: z.string().nullable(),
  curation_status: z.enum(["private", "pending_review", "approved"]),
  cefr_level: cefrLevelSchema.nullable(),
  title: z.string(),
  visual_icon: z.string(),
  body: z.object({
    items: z.array(vocabularyItemSchema),
    subtopics: z.array(vocabularySubtopicSchema).optional(),
  }),
  updated_at: z.string(),
}) satisfies z.ZodType<components["schemas"]["VocabularyResource"]>;

export type CatalogModule = z.infer<typeof moduleSchema>;
export type VocabularyResource = z.infer<typeof vocabularyResourceSchema>;
