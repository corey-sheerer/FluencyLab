import type { VocabularyResource } from "@/domains/catalog/schemas";

export type SenseFrequency = "common" | "standard" | "rare";

export interface Flashcard {
  senseId: string;
  term: string;
  partOfSpeech: string;
  translation: string;
  definition: string;
  exampleTarget: string | null;
  exampleEnglish: string | null;
  icon: string;
  frequency: SenseFrequency | null;
}

const PART_ORDER = ["noun", "verb", "adjective", "adverb", "other"] as const;

const PART_LABELS: Record<string, readonly [string, string]> = {
  noun: ["noun", "nouns"],
  verb: ["verb", "verbs"],
  adjective: ["adjective", "adjectives"],
  adverb: ["adverb", "adverbs"],
  other: ["other", "other"],
};

export interface PartCount {
  part: string;
  count: number;
  label: string;
}

export function vocabularySummary(cards: readonly Flashcard[]): { total: number; parts: PartCount[] } {
  const counts = new Map<string, number>();
  for (const card of cards) {
    counts.set(card.partOfSpeech, (counts.get(card.partOfSpeech) ?? 0) + 1);
  }
  const ordered = [
    ...PART_ORDER.filter((part) => counts.has(part)),
    ...[...counts.keys()].filter((part) => !PART_ORDER.includes(part as (typeof PART_ORDER)[number])),
  ];
  return {
    total: cards.length,
    parts: ordered.map((part) => {
      const count = counts.get(part) ?? 0;
      const labels = PART_LABELS[part];
      const label = labels ? (count === 1 ? labels[0] : labels[1]) : part;
      return { part, count, label };
    }),
  };
}

export function flashcardsFromVocabulary(resource: VocabularyResource): Flashcard[] {
  return resource.items.flatMap((item) =>
    item.senses.map((sense) => {
      const example = sense.seed_examples[0];
      return {
        senseId: sense.sense_id,
        term: item.term,
        partOfSpeech: item.part_of_speech,
        translation: sense.translation,
        definition: sense.definition,
        exampleTarget: example?.target ?? null,
        exampleEnglish: example?.english ?? null,
        icon: sense.visual_icon,
        frequency: sense.frequency,
      };
    }),
  );
}
