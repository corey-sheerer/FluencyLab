export type AnswerReading = "match" | "accent" | "typo" | "partial" | "miss";

const ANSWER_STOP_WORDS = new Set(["a", "an", "the", "to", "of", "el", "la", "los", "las", "un", "una", "de", "del", "al"]);

export function answersMatch(given: string, expected: string): boolean {
  const typed = normalizeAnswer(given);
  if (!typed) {
    return false;
  }
  if (choiceMatches(typed, normalizeAnswer(expected))) {
    return true;
  }
  return answerChoices(expected).some((choice) => choiceMatches(typed, normalizeAnswer(choice)));
}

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

function choiceMatches(typed: string, wanted: string): boolean {
  if (!wanted) {
    return false;
  }
  if (typed === wanted) {
    return true;
  }
  const bare = wanted.match(/^(?:to|a|an|the) (.+)$/)?.[1];
  return bare !== undefined && typed === bare;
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

function normalizeAnswer(value: string): string {
  return value
    .trim()
    .replace(/[.,!?;:"“”„«»‘’'¿¡…()[\]{}]/g, " ")
    .toLocaleLowerCase("es")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
}
