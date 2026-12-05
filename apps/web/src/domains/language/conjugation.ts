export type ConjugationTense = "present" | "preterite" | "imperfect" | "future";
export type ConjugationPerson = "tu" | "el";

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

const PRESENT_AND_PAST: Record<Exclude<ConjugationTense, "future">, Record<Ending, Record<ConjugationPerson, string>>> = {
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

const FUTURE_ENDINGS: Record<ConjugationPerson, string> = { tu: "ás", el: "á" };

export function conjugateRegular(infinitive: string, tense: ConjugationTense, person: ConjugationPerson): string | null {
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
