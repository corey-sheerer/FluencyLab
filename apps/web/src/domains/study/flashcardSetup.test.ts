import { describe, expect, it } from "vitest";

import { answersMatch, readAnswer } from "@/domains/language/answerEvaluation";
import { conjugateRegular } from "@/domains/language/conjugation";
import { buildDeck, filterSensesBySubtopics } from "@/domains/study/deckBuilder";
import type { StudySense, StudySubtopic } from "@/domains/study/studySense";

const olla: StudySense = {
  senseId: "olla",
  term: "olla",
  partOfSpeech: "noun",
  translation: "pot",
  definition: "A pot.",
  exampleTarget: null,
  exampleEnglish: null,
  icon: "lucide:cooking-pot",
  visualAsset: null,
  frequency: "standard",
};

const mezclar: StudySense = {
  senseId: "mezclar",
  term: "mezclar",
  partOfSpeech: "verb",
  translation: "to mix",
  definition: "To mix.",
  exampleTarget: null,
  exampleEnglish: null,
  icon: "lucide:blend",
  visualAsset: {
    path: "senses/editorial-v1/verb-mix-9c41e8a2.webp",
    conceptKey: "verb:mix",
    alt: "A wooden spoon stirring flour and egg",
    styleVersion: "editorial-v1",
  },
  frequency: "common",
};

const hervir: StudySense = {
  ...mezclar,
  senseId: "hervir",
  term: "hervir",
  translation: "to boil",
};

describe("flashcard setup", () => {
  it("conjugates a regular verb and leaves stem-changing verbs out", () => {
    expect(conjugateRegular("mezclar", "present", "tu")).toBe("mezclas");
    expect(conjugateRegular("mezclar", "preterite", "el")).toBe("mezcló");
    expect(conjugateRegular("hervir", "present", "tu")).toBeNull();

    const deck = buildDeck([olla, mezclar, hervir], {
      mode: "write",
      count: 10,
      verbsOnly: true,
      conjugate: true,
      tenses: ["present"],
      person: "tu",
      spanishSide: "back",
    });

    expect(deck.skipped).toBe(1);
    expect(deck.cards.map((card) => card.answer)).toEqual(["mezclas"]);
    expect(deck.cards[0]?.senseId).toBe("mezclar");
    expect(deck.cards[0]?.tense).toBe("present");
    expect(deck.cards[0]?.person).toBe("tu");
    expect(deck.cards[0]?.prompt).toBe("to mix");
    expect(deck.cards[0]?.detail).toBe("tú · Present");
    expect(deck.cards[0]?.frequency).toBe("common");
    expect(deck.cards[0]?.visualAsset).toEqual(mezclar.visualAsset);
  });

  it("caps the deck at the chosen count", () => {
    const cards = Array.from({ length: 15 }, (_, index) => ({
      ...olla,
      senseId: `sense-${index}`,
      term: `word-${index}`,
    }));
    const deck = buildDeck(cards, {
      mode: "normal",
      count: 10,
      verbsOnly: false,
      conjugate: false,
      tenses: ["present"],
      person: "tu",
      spanishSide: "front",
    });
    expect(deck.cards).toHaveLength(10);
    expect(deck.cards[0]?.answer).toBe("pot");
  });

  it("builds no cards when conjugation is on without a tense", () => {
    const deck = buildDeck([olla, mezclar], setup({ conjugate: true, tenses: [] }));
    expect(deck.cards).toEqual([]);
    expect(deck.skipped).toBe(0);
  });

  it("keeps verbs in the infinitive until conjugation is on", () => {
    const deck = buildDeck([mezclar], {
      mode: "normal",
      count: 10,
      verbsOnly: true,
      conjugate: false,
      tenses: ["present"],
      person: "tu",
      spanishSide: "front",
    });
    expect(deck.cards[0]?.senseId).toBe("mezclar");
    expect(deck.cards[0]?.tense).toBeUndefined();
    expect(deck.cards[0]?.person).toBeUndefined();
    expect(deck.cards[0]?.prompt).toBe("mezclar");
    expect(deck.cards[0]?.answer).toBe("to mix");
  });

  it("puts Spanish on the requested side", () => {
    const front = buildDeck([olla], {
      mode: "normal",
      count: 10,
      verbsOnly: false,
      conjugate: false,
      tenses: [],
      person: "tu",
      spanishSide: "front",
    });
    const back = buildDeck([olla], {
      mode: "speak",
      count: 10,
      verbsOnly: false,
      conjugate: false,
      tenses: [],
      person: "tu",
      spanishSide: "back",
    });

    expect(front.cards[0]?.prompt).toBe("olla");
    expect(front.cards[0]?.answer).toBe("pot");
    expect(front.cards[0]?.answerLanguage).toBe("en");
    expect(back.cards[0]?.prompt).toBe("pot");
    expect(back.cards[0]?.answer).toBe("olla");
    expect(back.cards[0]?.answerLanguage).toBe("es");
  });

  it("returns every card when the pool is smaller than the count", () => {
    const cards = [olla, mezclar, hervir];
    const deck = buildDeck(cards, setup({ count: 40 }), lcg(3));
    expect(deck.cards.map((card) => card.id).sort()).toEqual(["hervir", "mezclar", "olla"]);
  });

  it("cuts a larger pool to the chosen count", () => {
    const cards = Array.from({ length: 50 }, (_, index) => ({
      ...olla,
      senseId: `sense-${index}`,
      term: `word-${index}`,
      frequency: frequencyForIndex(index),
    }));
    for (const count of [10, 20, 30, 40] as const) {
      const deck = buildDeck(cards, setup({ count }), lcg(11));
      expect(deck.cards).toHaveLength(count);
      expect(new Set(deck.cards.map((card) => card.id)).size).toBe(count);
    }
  });

  it("selects a common sense more often than a rare sense", () => {
    const common = { ...olla, senseId: "common-pot", frequency: "common" as const };
    const rare = { ...olla, senseId: "rare-pot", frequency: "rare" as const };
    const fillers = Array.from({ length: 15 }, (_, index) => ({
      ...olla,
      senseId: `filler-${index}`,
      frequency: "rare" as const,
    }));
    let commonHits = 0;
    let rareHits = 0;
    const trials = 200;
    for (let seed = 1; seed <= trials; seed += 1) {
      const ids = new Set(buildDeck([common, rare, ...fillers], setup({ count: 10 }), lcg(seed)).cards.map((card) => card.id));
      if (ids.has(common.senseId)) {
        commonHits += 1;
      }
      if (ids.has(rare.senseId)) {
        rareHits += 1;
      }
    }
    expect(commonHits).toBeGreaterThan(rareHits);
  });

  it("weights a missing frequency the same as standard", () => {
    const missing = { ...olla, senseId: "missing", frequency: null };
    const rare = { ...olla, senseId: "rare-pot", frequency: "rare" as const };
    const fillers = Array.from({ length: 15 }, (_, index) => ({
      ...olla,
      senseId: `filler-${index}`,
      frequency: "rare" as const,
    }));
    let missingHits = 0;
    let rareHits = 0;
    const trials = 200;
    for (let seed = 1; seed <= trials; seed += 1) {
      const ids = new Set(buildDeck([missing, rare, ...fillers], setup({ count: 10 }), lcg(seed)).cards.map((card) => card.id));
      if (ids.has(missing.senseId)) {
        missingHits += 1;
      }
      if (ids.has(rare.senseId)) {
        rareHits += 1;
      }
    }
    expect(missingHits).toBeGreaterThan(rareHits);
  });

  it("filters by one or more subtopics without duplicating shared senses", () => {
    const receta: StudySense = { ...olla, senseId: "receta", term: "receta", translation: "recipe" };
    const subtopics: StudySubtopic[] = [
      { subtopicId: "sub-kitchenware", title: "Kitchenware", senseIds: ["olla"] },
      { subtopicId: "sub-prep", title: "Cooking & Prep", senseIds: ["mezclar", "olla"] },
    ];
    const allCards = [olla, mezclar, hervir, receta];

    expect(filterSensesBySubtopics(allCards, subtopics, []).map((sense) => sense.senseId)).toEqual([
      "olla",
      "mezclar",
      "hervir",
      "receta",
    ]);

    const kitchenware = buildDeck(allCards, setup({ subtopicIds: ["sub-kitchenware"] }), lcg(5), subtopics);
    expect(kitchenware.cards.map((card) => card.id)).toEqual(["olla"]);

    const combined = buildDeck(
      allCards,
      setup({ subtopicIds: ["sub-kitchenware", "sub-prep"] }),
      lcg(5),
      subtopics,
    );
    expect(combined.cards.map((card) => card.id).sort()).toEqual(["mezclar", "olla"]);

    const prepVerbs = buildDeck(
      allCards,
      setup({ subtopicIds: ["sub-prep"], verbsOnly: true }),
      lcg(5),
      subtopics,
    );
    expect(prepVerbs.cards.map((card) => card.id)).toEqual(["mezclar"]);
  });
});

describe("answer reading", () => {
  it("keeps accents significant and treats a missing mark as close", () => {
    expect(answersMatch("cafe", "café")).toBe(false);
    expect(answersMatch("Mezclas", "mezclas")).toBe(true);
    expect(readAnswer("cafe", "café")).toBe("accent");
    expect(readAnswer("nino", "niño")).toBe("accent");
    expect(readAnswer("mezclas", "mezclas")).toBe("match");
  });

  it("treats a partial English answer as close and a different word as a miss", () => {
    expect(readAnswer("pan", "frying pan")).toBe("partial");
    expect(readAnswer("mix", "to mix")).toBe("match");
    expect(answersMatch("pinch", "a pinch")).toBe(true);
    expect(answersMatch("pot", "the pot")).toBe(true);
    expect(answersMatch("egg", "an egg")).toBe(true);
    expect(answersMatch("olla", "la olla")).toBe(false);
    expect(readAnswer("to", "to cut")).toBe("miss");
    expect(readAnswer("spoon", "frying pan")).toBe("miss");
    expect(readAnswer("to miz", "to mix")).toBe("typo");
    expect(readAnswer("miz", "to mix")).toBe("typo");
  });

  it("accepts either meaning when the translation lists alternatives", () => {
    expect(answersMatch("to chop", "to chop / to mince")).toBe(true);
    expect(answersMatch("to mince", "to chop / to mince")).toBe(true);
    expect(answersMatch("To Mince", "to chop or to mince")).toBe(true);
    expect(answersMatch("to chop / to mince", "to chop / to mince")).toBe(true);
    expect(readAnswer("to chop", "to chop / to mince")).toBe("match");
    expect(readAnswer("to minc", "to chop / to mince")).toBe("typo");
    expect(readAnswer("chop", "to chop / to mince")).toBe("match");
    expect(answersMatch("pot.", "pot")).toBe(true);
    expect(answersMatch("Mezclas.", "mezclas")).toBe(true);
    expect(readAnswer("to beat", "to whisk / to beat")).toBe("match");
    expect(readAnswer("to pour", "to chop / to mince")).toBe("miss");
  });
});

function setup(overrides: Partial<Parameters<typeof buildDeck>[1]> = {}) {
  return {
    mode: "normal" as const,
    count: 10 as const,
    verbsOnly: false,
    conjugate: false,
    tenses: ["present" as const],
    person: "tu" as const,
    spanishSide: "front" as const,
    ...overrides,
  };
}

function frequencyForIndex(index: number): "common" | "standard" | "rare" {
  if (index % 3 === 0) {
    return "common";
  }
  if (index % 3 === 1) {
    return "standard";
  }
  return "rare";
}

function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}