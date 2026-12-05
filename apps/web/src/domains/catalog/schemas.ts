import { z } from "zod";

const cefrLevelSchema = z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]);

const resourceRefSchema = z.object({
  id: z.string(),
  resource_type: z.enum(["vocabulary", "recipe", "song_lyrics", "exercise_set"]),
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
});

export const moduleListSchema = z.array(moduleSchema);

const seedExampleSchema = z.object({
  target: z.string(),
  english: z.string(),
});

const vocabularySenseSchema = z.object({
  sense_id: z.string(),
  context_tag: z.string(),
  translation: z.string(),
  definition: z.string(),
  frequency: z.enum(["common", "standard", "rare"]),
  visual_icon: z.string(),
  seed_examples: z.array(seedExampleSchema),
});

const vocabularyItemSchema = z.object({
  lexeme_id: z.string(),
  term: z.string(),
  part_of_speech: z.enum(["noun", "verb", "adjective", "adverb", "other"]),
  senses: z.array(vocabularySenseSchema),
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
  items: z.array(vocabularyItemSchema),
  updated_at: z.string(),
});

export type CatalogModule = z.infer<typeof moduleSchema>;
export type VocabularyResource = z.infer<typeof vocabularyResourceSchema>;
