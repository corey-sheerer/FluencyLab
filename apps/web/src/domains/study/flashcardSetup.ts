import type { Flashcard, SenseFrequency } from "@/domains/study/flashcards";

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
  verbsOnly: boolean;
  conjugate: boolean;
  tenses: readonly FlashcardTense[];
  person: FlashcardPerson;
  spanishSide: SpanishSide;
}

export interface StudyCard {
  id: string;
  term: string;
  prompt: string;
  detail: string | null;
  answer: string;
  translation: string;
  definition: string;
  exampleTarget: string | null;
  exampleEnglish: string | null;
  icon: string;
  partOfSpeech: string;
  answerLanguage: "es" | "en";
  frequency: SenseFrequency | null;
}

export interface BuiltDeck {
  cards: StudyCard[];
  skipped: number;
}

const UNSTABLE_VERBS = new Set([
  "calentar",
  "empezar",
  "entender",
  "freír",
  "hervir",
  "jugar",
  "pedir",
  "poder",
  "querer",
  "seguir",
  "sentir",
  "ser",
  "sofreír",
  "tener",
  "venir",
  "verter",
  "volver",
]);

type Ending = "ar" | "er" | "ir";

const PRESENT_AND_PAST: Record<Exclude<FlashcardTense, "future">, Record<Ending, Record<FlashcardPerson, string>>> = {
  present: {
    ar: { tu: "as", el: "a" },
    er: { tu: "es", el: "e" },
    ir: { tu: "es", el: "e" },
  },
  preterite: {
    ar: { tu: "aste", el: "ó" },
    er: { tu: "iste", el: "ió" },
    ir: { tu: "iste", el: "ió" },
  },
  imperfect: {
    ar: { tu: "abas", el: "aba" },
    er: { tu: "ías", el: "ía" },
    ir: { tu: "ías", el: "ía" },
  },
};

const FUTURE_ENDINGS: Record<FlashcardPerson, string> = { tu: "ás", el: "á" };

export function conjugateRegular(infinitive: string, tense: FlashcardTense, person: FlashcardPerson): string | null {
  const verb = infinitive.trim().toLocaleLowerCase("es");
  if (UNSTABLE_VERBS.has(verb)) {
    return null;
  }
  const ending = verbEnding(verb);
  if (!ending) {
    return null;
  }
  if (tense === "future") {
    return `${verb}${FUTURE_ENDINGS[person]}`;
  }
  const stem = verb.slice(0, -2);
  return `${stem}${PRESENT_AND_PAST[tense][ending][person]}`;
}

export function buildDeck(
  cards: readonly Flashcard[],
  setup: FlashcardSetup,
  random: () => number = Math.random,
): BuiltDeck {
  const pool = setup.verbsOnly ? cards.filter((card) => card.partOfSpeech === "verb") : cards;
  const tenses = setup.conjugate ? setup.tenses : [];
  const built: StudyCard[] = [];
  let skipped = 0;

  for (const card of pool) {
    if (tenses.length === 0 || card.partOfSpeech !== "verb") {
      built.push(baseCard(card, setup.spanishSide));
      continue;
    }
    let produced = false;
    for (const tense of tenses) {
      const form = conjugateRegular(card.term, tense, setup.person);
      if (!form) {
        continue;
      }
      produced = true;
      built.push(tenseCard(card, tense, setup.person, form, setup.spanishSide));
    }
    if (!produced) {
      skipped += 1;
    }
  }

  return { cards: sampleWeighted(built, setup.count, random), skipped };
}

export function answersMatch(given: string, expected: string): boolean {
  const typed = normalizeAnswer(given);
  const wanted = normalizeAnswer(expected);
  if (typed === wanted) {
    return true;
  }
  if (!typed) {
    return false;
  }
  return answerChoices(expected).some((choice) => normalizeAnswer(choice) === typed);
}

const ANSWER_STOP_WORDS = new Set(["a", "an", "the", "to", "of", "el", "la", "los", "las", "un", "una", "de", "del", "al"]);

export type AnswerReading = "match" | "accent" | "typo" | "partial" | "miss";

export function readAnswer(given: string, expected: string): AnswerReading {
  if (answersMatch(given, expected)) {
    return "match";
  }
  const choices = answerChoices(expected);
  if (choices.length > 1) {
    return bestReading(choices.map((choice) => readSingle(given, choice)));
  }
  return readSingle(given, expected);
}

function readSingle(given: string, expected: string): AnswerReading {
  if (answersMatch(given, expected)) {
    return "match";
  }
  const typed = normalizeAnswer(given);
  const wanted = normalizeAnswer(expected);
  if (!typed || !wanted) {
    return "miss";
  }
  if (stripMarks(typed) === stripMarks(wanted)) {
    return "accent";
  }
  if (isOneEdit(typed, wanted) || isOneEdit(stripMarks(typed), stripMarks(wanted))) {
    return "typo";
  }
  const typedWords = contentWords(typed);
  const wantedWords = contentWords(wanted);
  if (typedWords.length === 0 || wantedWords.length === 0) {
    return "miss";
  }
  const typedInsideWanted = typedWords.every((word) => wantedWords.includes(word)) && typedWords.length < wantedWords.length;
  const sameWords = sameWordList(typedWords, wantedWords);
  const wantedInsideTyped = wantedWords.every((word) => typedWords.includes(word)) && typedWords.length > wantedWords.length;
  if (typedInsideWanted || sameWords || wantedInsideTyped) {
    return "partial";
  }
  if (typedWords.length === 1 && wantedWords.length === 1 && isOneEdit(typedWords[0] ?? "", wantedWords[0] ?? "")) {
    return "typo";
  }
  return "miss";
}

const READING_RANK: Record<AnswerReading, number> = { match: 0, accent: 1, typo: 2, partial: 3, miss: 4 };

function bestReading(readings: readonly AnswerReading[]): AnswerReading {
  return readings.reduce((best, reading) => (READING_RANK[reading] < READING_RANK[best] ? reading : best));
}

function answerChoices(expected: string): string[] {
  return expected
    .split(/\s*(?:\/|\bor\b)\s*/i)
    .map((choice) => choice.trim())
    .filter((choice) => choice.length > 0);
}

function isOneEdit(left: string, right: string): boolean {
  if (left === right) {
    return false;
  }
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  if (shorter.length < 3 || longer.length - shorter.length > 1) {
    return false;
  }
  let index = 0;
  let longerIndex = 0;
  let edits = 0;
  while (index < shorter.length && longerIndex < longer.length) {
    if (shorter[index] === longer[longerIndex]) {
      index += 1;
      longerIndex += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) {
      return false;
    }
    if (shorter.length === longer.length) {
      index += 1;
    }
    longerIndex += 1;
  }
  if (longerIndex < longer.length || index < shorter.length) {
    edits += 1;
  }
  return edits === 1;
}

function stripMarks(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function contentWords(value: string): string[] {
  return value.split(" ").filter((word) => word.length >= 2 && !ANSWER_STOP_WORDS.has(word));
}

function sameWordList(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) {
    return false;
  }
  const pending = [...right];
  return left.every((word) => {
    const index = pending.indexOf(word);
    if (index < 0) {
      return false;
    }
    pending.splice(index, 1);
    return true;
  });
}

function baseCard(card: Flashcard, spanishSide: SpanishSide): StudyCard {
  const spanishOnFront = spanishSide === "front";
  return {
    id: card.senseId,
    term: card.term,
    prompt: spanishOnFront ? card.term : card.translation,
    detail: null,
    answer: spanishOnFront ? card.translation : card.term,
    translation: card.translation,
    definition: card.definition,
    exampleTarget: card.exampleTarget,
    exampleEnglish: card.exampleEnglish,
    icon: card.icon,
    partOfSpeech: card.partOfSpeech,
    answerLanguage: spanishOnFront ? "en" : "es",
    frequency: card.frequency,
  };
}

function tenseCard(
  card: Flashcard,
  tense: FlashcardTense,
  person: FlashcardPerson,
  form: string,
  spanishSide: SpanishSide,
): StudyCard {
  const tenseLabel = FLASHCARD_TENSES.find((item) => item.id === tense)?.label ?? tense;
  const personLabel = FLASHCARD_PERSONS.find((item) => item.id === person)?.label ?? person;
  const task = `${personLabel} · ${tenseLabel}`;
  const spanishOnFront = spanishSide === "front";
  return {
    id: `${card.senseId}:${tense}:${person}`,
    term: card.term,
    prompt: spanishOnFront ? form : card.translation,
    detail: task,
    answer: spanishOnFront ? card.translation : form,
    translation: card.translation,
    definition: card.definition,
    exampleTarget: card.exampleTarget,
    exampleEnglish: card.exampleEnglish,
    icon: card.icon,
    partOfSpeech: card.partOfSpeech,
    answerLanguage: spanishOnFront ? "en" : "es",
    frequency: card.frequency,
  };
}

function verbEnding(verb: string): Ending | null {
  if (verb.endsWith("ar")) {
    return "ar";
  }
  if (verb.endsWith("er")) {
    return "er";
  }
  if (verb.endsWith("ir")) {
    return "ir";
  }
  return null;
}

function normalizeAnswer(value: string): string {
  return value.trim().toLocaleLowerCase("es").normalize("NFC").replace(/\s+/g, " ");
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
