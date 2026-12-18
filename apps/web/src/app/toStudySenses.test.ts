import { describe, expect, it } from "vitest";

import type { VocabularyResource } from "@/domains/catalog/schemas";
import { studySensesFromVocabulary, studySubtopicsFromVocabulary } from "@/app/toStudySenses";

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
    expect(cards[0]?.visualAsset).toBeNull();
  });

  it("copies a portable visual asset into the study sense", () => {
    const item = resource.body.items[0];
    const sense = item?.senses[0];
    if (!item || !sense) {
      throw new Error("expected a sample sense");
    }
    const withAsset = {
      ...resource,
      body: {
        items: [
          {
            ...item,
            senses: [
              {
                ...sense,
                visual_asset: {
                  path: "senses/editorial-v1/noun-pot-9c41e8a2.webp",
                  concept_key: "noun:pot",
                  alt: "A deep cooking pot",
                  style_version: "editorial-v1",
                },
              },
            ],
          },
        ],
      },
    } satisfies VocabularyResource;

    expect(studySensesFromVocabulary(withAsset)[0]?.visualAsset).toEqual({
      path: "senses/editorial-v1/noun-pot-9c41e8a2.webp",
      conceptKey: "noun:pot",
      alt: "A deep cooking pot",
      styleVersion: "editorial-v1",
    });
  });

  it("maps optional subtopics into study subtopics", () => {
    expect(studySubtopicsFromVocabulary(resource)).toEqual([]);

    const withSubtopics = {
      ...resource,
      body: {
        ...resource.body,
        subtopics: [
          {
            subtopic_id: "SUB-1",
            title: "Kitchenware",
            sense_ids: ["sense-olla"],
          },
        ],
      },
    } satisfies VocabularyResource;

    expect(studySubtopicsFromVocabulary(withSubtopics)).toEqual([
      {
        subtopicId: "SUB-1",
        title: "Kitchenware",
        senseIds: ["sense-olla"],
      },
    ]);
  });
});
