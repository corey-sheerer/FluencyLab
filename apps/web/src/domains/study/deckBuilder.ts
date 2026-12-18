import { conjugateRegular } from "@/domains/language/conjugation";
import type { SenseFrequency, StudySense, StudySubtopic, StudyVisualAsset } from "@/domains/study/studySense";

export const FLASHCARD_COUNTS = [10, 20, 30, 40] as const;

export const FLASHCARD_TENSES = [
  { id: "present", label: "Present" },
  { id: "preterite", label: "Preterite" },
  { id: "imperfect", label: "Imperfect" },
  { id: "future", label: "Future" },
] as const;

export const FLASHCARD_PERSONS = [
  { id: "tu", label: "tú" },
  { id: "el", label: "él / ella" },
] as const;

export type FlashcardCount = (typeof FLASHCARD_COUNTS)[number];
export type FlashcardTense = (typeof FLASHCARD_TENSES)[number]["id"];
export type FlashcardPerson = (typeof FLASHCARD_PERSONS)[number]["id"];
export type FlashcardMode = "normal" | "speak" | "write";
export type SpanishSide = "front" | "back";

export interface FlashcardSetup {
  mode: FlashcardMode;
  count: FlashcardCount;
  subtopicIds?: readonly string[];
  verbsOnly: boolean;
  conjugate: boolean;
  tenses: readonly FlashcardTense[];
  person: FlashcardPerson;
  spanishSide: SpanishSide;
}

export interface SessionCard {
  id: string;
  senseId: string;
  tense?: FlashcardTense;
  person?: FlashcardPerson;
  term: string;
  prompt: string;
  detail: string | null;
  answer: string;
  translation: string;
  definition: string;
  exampleTarget: string | null;
  exampleEnglish: string | null;
  icon: string;
  visualAsset: StudyVisualAsset | null;
  partOfSpeech: string;
  answerLanguage: "es" | "en";
  frequency: SenseFrequency | null;
}

export interface BuiltDeck {
  cards: SessionCard[];
  skipped: number;
}

export function filterSensesBySubtopics(
  senses: readonly StudySense[],
  subtopics: readonly StudySubtopic[],
  selectedSubtopicIds?: readonly string[],
): readonly StudySense[] {
  if (!selectedSubtopicIds || selectedSubtopicIds.length === 0) {
    return senses;
  }
  const selected = new Set(selectedSubtopicIds);
  const allowed = new Set<string>();
  for (const subtopic of subtopics) {
    if (!selected.has(subtopic.subtopicId)) {
      continue;
    }
    for (const senseId of subtopic.senseIds) {
      allowed.add(senseId);
    }
  }
  return senses.filter((sense) => allowed.has(sense.senseId));
}

export function buildDeck(
  senses: readonly StudySense[],
  setup: FlashcardSetup,
  random: () => number = Math.random,
  subtopics: readonly StudySubtopic[] = [],
): BuiltDeck {
  const scoped = filterSensesBySubtopics(senses, subtopics, setup.subtopicIds);
  const pool = setup.verbsOnly ? scoped.filter((sense) => sense.partOfSpeech === "verb") : scoped;
  const tenses = setup.conjugate ? setup.tenses : [];
  if (setup.conjugate && tenses.length === 0) {
    return { cards: [], skipped: 0 };
  }
  const built: SessionCard[] = [];
  let skipped = 0;

  for (const sense of pool) {
    if (tenses.length === 0 || sense.partOfSpeech !== "verb") {
      built.push(sessionCard(sense, { id: sense.senseId, promptSide: sense.term, answerSide: sense.term, detail: null, spanishSide: setup.spanishSide }));
      continue;
    }
    let produced = false;
    for (const tense of tenses) {
      const form = conjugateRegular(sense.term, tense, setup.person);
      if (!form) {
        continue;
      }
      produced = true;
      const tenseLabel = FLASHCARD_TENSES.find((item) => item.id === tense)?.label ?? tense;
      const personLabel = FLASHCARD_PERSONS.find((item) => item.id === setup.person)?.label ?? setup.person;
      built.push(
        sessionCard(sense, {
          id: `${sense.senseId}:${tense}:${setup.person}`,
          tense,
          person: setup.person,
          promptSide: form,
          answerSide: form,
          detail: `${personLabel} · ${tenseLabel}`,
          spanishSide: setup.spanishSide,
        }),
      );
    }
    if (!produced) {
      skipped += 1;
    }
  }

  return { cards: sampleWeighted(built, setup.count, random), skipped };
}

function sessionCard(
  sense: StudySense,
  fields: {
    id: string;
    tense?: FlashcardTense;
    person?: FlashcardPerson;
    promptSide: string;
    answerSide: string;
    detail: string | null;
    spanishSide: SpanishSide;
  },
): SessionCard {
  const spanishOnFront = fields.spanishSide === "front";
  return {
    id: fields.id,
    senseId: sense.senseId,
    ...(fields.tense !== undefined ? { tense: fields.tense } : {}),
    ...(fields.person !== undefined ? { person: fields.person } : {}),
    term: sense.term,
    prompt: spanishOnFront ? fields.promptSide : sense.translation,
    detail: fields.detail,
    answer: spanishOnFront ? sense.translation : fields.answerSide,
    translation: sense.translation,
    definition: sense.definition,
    exampleTarget: sense.exampleTarget,
    exampleEnglish: sense.exampleEnglish,
    icon: sense.icon,
    visualAsset: sense.visualAsset,
    partOfSpeech: sense.partOfSpeech,
    answerLanguage: spanishOnFront ? "en" : "es",
    frequency: sense.frequency,
  };
}

function cardWeight(frequency: SenseFrequency | null): number {
  switch (frequency) {
    case "common":
      return 4;
    case "rare":
      return 1;
    case "standard":
    case null:
      return 2;
  }
}

function sampleWeighted<T extends { frequency: SenseFrequency | null }>(
  items: readonly T[],
  count: number,
  random: () => number,
): T[] {
  const pool = [...items];
  const picked: T[] = [];
  const draws = Math.min(count, pool.length);
  for (let draw = 0; draw < draws; draw += 1) {
    const total = pool.reduce((sum, card) => sum + cardWeight(card.frequency), 0);
    let ticket = random() * total;
    let chosen = pool.length - 1;
    for (let index = 0; index < pool.length; index += 1) {
      const card = pool[index];
      if (!card) {
        continue;
      }
      ticket -= cardWeight(card.frequency);
      if (ticket < 0) {
        chosen = index;
        break;
      }
    }
    const [card] = pool.splice(chosen, 1);
    if (card) {
      picked.push(card);
    }
  }
  return picked;
}
