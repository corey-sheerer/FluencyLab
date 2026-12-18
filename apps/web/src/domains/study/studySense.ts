export type SenseFrequency = "common" | "standard" | "rare";

export interface StudyVisualAsset {
  path: string;
  conceptKey: string;
  alt: string;
  styleVersion: string;
}

export interface StudySense {
  senseId: string;
  term: string;
  partOfSpeech: string;
  translation: string;
  definition: string;
  exampleTarget: string | null;
  exampleEnglish: string | null;
  icon: string;
  visualAsset: StudyVisualAsset | null;
  frequency: SenseFrequency | null;
}

export interface StudySubtopic {
  subtopicId: string;
  title: string;
  senseIds: readonly string[];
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

export function vocabularySummary(senses: readonly StudySense[]): { total: number; parts: PartCount[] } {
  const counts = new Map<string, number>();
  for (const sense of senses) {
    counts.set(sense.partOfSpeech, (counts.get(sense.partOfSpeech) ?? 0) + 1);
  }
  const ordered = [
    ...PART_ORDER.filter((part) => counts.has(part)),
    ...[...counts.keys()].filter((part) => !PART_ORDER.includes(part as (typeof PART_ORDER)[number])),
  ];
  return {
    total: senses.length,
    parts: ordered.map((part) => {
      const count = counts.get(part) ?? 0;
      const labels = PART_LABELS[part];
      const label = labels ? (count === 1 ? labels[0] : labels[1]) : part;
      return { part, count, label };
    }),
  };
}
