import { describe, expect, it } from "vitest";

import type { VocabularyResource } from "@/domains/catalog/schemas";
import { studySensesFromVocabulary } from "@/app/toStudySenses";

const resource = {
  schema_version: "1.0",
  id: "VOCAB-1",
  language: "es",
  resource_type: "vocabulary",
  visibility: "global",
  owner_user_id: null,
  curation_status: "approved",
  cefr_level: null,
  title: "Cooking",
  visual_icon: "lucide:library",
  updated_at: "2026-11-28T17:41:00Z",
  body: { items: [
    {
      lexeme_id: "LEX-1",
      term: "olla",
      part_of_speech: "noun",
      senses: [
        {
          sense_id: "sense-olla",
          context_tag: "kitchen",
          translation: "pot",
          definition: "A pot.",
          frequency: "rare",
          visual_icon: "lucide:cooking-pot",
          seed_examples: [],
        },
      ],
    },
  ] },
} satisfies VocabularyResource;

describe("flashcards from vocabulary", () => {
  it("copies frequency from each sense", () => {
    const cards = studySensesFromVocabulary(resource);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.frequency).toBe("rare");
    expect(cards[0]?.senseId).toBe("sense-olla");
  });
});
