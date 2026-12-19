import { describe, expect, it } from "vitest";

import type { SessionCard } from "@/domains/study/deckBuilder";
import {
  buildSessionResult,
  computeBestStreak,
  formatCardTime,
  formatDuration,
  getSessionHighlights,
  getSummaryTier,
  MAX_CARD_ACTIVE_MS,
  type FlashcardSessionResult,
} from "@/domains/study/sessionMetrics";

function makeCard(id: string, term: string, answer: string, extras: Partial<SessionCard> = {}): SessionCard {
  return {
    id,
    senseId: `SENSE-${id}`,
    term,
    prompt: term,
    detail: null,
    answer,
    translation: answer,
    definition: "Definition.",
    exampleTarget: null,
    exampleEnglish: null,
    icon: "lucide:sparkles",
    visualAsset: null,
    partOfSpeech: "noun",
    answerLanguage: "en",
    frequency: "common",
    ...extras,
  };
}

describe("session metrics", () => {
  it("builds a serializable FlashcardSessionResult with averages over graded cards only", () => {
    const cards = [
      makeCard("a", "olla", "pot"),
      makeCard("b", "mezclar", "to mix", { id: "SENSE-b:present:tu", senseId: "SENSE-b", tense: "present", person: "tu" }),
      makeCard("c", "ajo", "garlic"),
      makeCard("d", "sal", "salt"),
    ];

    const result = buildSessionResult({
      cards,
      grades: {
        a: "correct",
        "SENSE-b:present:tu": "correct",
        c: "missed",
      },
      firstGrades: {
        a: "correct",
        "SENSE-b:present:tu": "missed",
        c: "missed",
      },
      retriedCards: {},
      attempts: {
        c: "onion",
      },
      cardElapsedMs: {
        a: 2400,
        "SENSE-b:present:tu": 3600,
        c: 6000,
        d: 9000, // skipped card should not affect avgTimePerCardMs
      },
      sessionActiveMs: 21000,
      startedAtMs: Date.UTC(2026, 0, 15, 12, 0, 0),
      completedAtMs: Date.UTC(2026, 0, 15, 12, 0, 21),
      mode: "write",
      spanishSide: "back",
      isRetryRound: false,
    });

    expect(result.totalCards).toBe(4);
    expect(result.correctCount).toBe(2);
    expect(result.missedCount).toBe(1);
    expect(result.skippedCount).toBe(1);
    expect(result.accuracy).toBe(50);
    expect(result.totalDurationMs).toBe(21000);
    expect(result.avgTimePerCardMs).toBe(4000); // (2400 + 3600 + 6000) / 3
    expect(result.bestStreak).toBe(2);
    expect(result.startedAt).toBe("2026-01-15T12:00:00.000Z");
    expect(result.completedAt).toBe("2026-01-15T12:00:21.000Z");

    expect(result.cards[0]).toMatchObject({
      cardId: "a",
      senseId: "SENSE-a",
      grade: "correct",
      responseTimeMs: 2400,
      firstTryCorrect: true,
      attempt: null,
    });
    expect(result.cards[1]).toMatchObject({
      cardId: "SENSE-b:present:tu",
      senseId: "SENSE-b",
      tense: "present",
      person: "tu",
      grade: "correct",
      firstTryCorrect: false,
    });
    expect(result.cards[2]).toMatchObject({
      cardId: "c",
      grade: "missed",
      firstTryCorrect: false,
      attempt: "onion",
    });
    expect(result.cards[3]).toMatchObject({
      cardId: "d",
      grade: "skipped",
      firstTryCorrect: false,
    });
  });

  it("marks nudged cards as not firstTryCorrect and caps excessive per-card durations", () => {
    const cards = [makeCard("a", "café", "coffee")];
    const result = buildSessionResult({
      cards,
      grades: { a: "correct" },
      firstGrades: { a: "correct" },
      retriedCards: { a: true },
      attempts: { a: "coffee" },
      cardElapsedMs: { a: MAX_CARD_ACTIVE_MS + 45_000 },
      sessionActiveMs: MAX_CARD_ACTIVE_MS,
      startedAtMs: 0,
      completedAtMs: 120_000,
      mode: "write",
      spanishSide: "front",
      isRetryRound: false,
    });

    expect(result.cards[0]?.firstTryCorrect).toBe(false);
    expect(result.cards[0]?.responseTimeMs).toBe(MAX_CARD_ACTIVE_MS);
  });

  it("computes the longest consecutive correct streak across misses and skips", () => {
    expect(
      computeBestStreak([
        { grade: "correct" },
        { grade: "correct" },
        { grade: "missed" },
        { grade: "correct" },
        { grade: "correct" },
        { grade: "correct" },
        { grade: "skipped" },
        { grade: "correct" },
      ]),
    ).toBe(3);
    expect(computeBestStreak([{ grade: "missed" }, { grade: "skipped" }])).toBe(0);
  });

  it("selects tiered celebration copy across accuracy thresholds and retry rounds", () => {
    const base: FlashcardSessionResult = {
      mode: "normal",
      spanishSide: "front",
      isRetryRound: false,
      totalCards: 10,
      correctCount: 10,
      missedCount: 0,
      skippedCount: 0,
      accuracy: 100,
      totalDurationMs: 30_000,
      avgTimePerCardMs: 3000,
      bestStreak: 10,
      startedAt: "2026-01-15T12:00:00.000Z",
      completedAt: "2026-01-15T12:00:30.000Z",
      cards: [],
    };

    expect(getSummaryTier(base)).toMatchObject({ id: "perfect", headline: "Perfect deck", celebrate: true, retryCleared: false });
    expect(getSummaryTier({ ...base, isRetryRound: true })).toMatchObject({ id: "perfect", retryCleared: true });
    expect(getSummaryTier({ ...base, accuracy: 99, correctCount: 9, missedCount: 1 })).toMatchObject({ id: "strong", celebrate: true });
    expect(getSummaryTier({ ...base, accuracy: 80, correctCount: 8, missedCount: 2 })).toMatchObject({ id: "strong", celebrate: true });
    expect(getSummaryTier({ ...base, accuracy: 79, correctCount: 7, missedCount: 3 })).toMatchObject({ id: "solid", celebrate: false });
    expect(getSummaryTier({ ...base, accuracy: 50, correctCount: 5, missedCount: 5 })).toMatchObject({ id: "solid", celebrate: false });
    expect(getSummaryTier({ ...base, accuracy: 49, correctCount: 4, missedCount: 6 })).toMatchObject({ id: "warmup", celebrate: false });
    expect(getSummaryTier({ ...base, accuracy: 0, correctCount: 0, missedCount: 0, skippedCount: 10 })).toMatchObject({
      id: "warmup",
      celebrate: false,
    });
  });

  it("derives highlights only when earned", () => {
    const result = buildSessionResult({
      cards: [makeCard("a", "olla", "pot"), makeCard("b", "sal", "salt")],
      grades: { a: "correct", b: "correct" },
      firstGrades: { a: "correct", b: "correct" },
      retriedCards: {},
      attempts: {},
      cardElapsedMs: { a: 4200, b: 1350 },
      sessionActiveMs: 5550,
      startedAtMs: 0,
      completedAtMs: 5550,
      mode: "normal",
      spanishSide: "front",
      isRetryRound: false,
    });

    expect(getSessionHighlights(result)).toEqual([
      { id: "streak", label: "Best streak", value: "2 in a row", icon: "lucide:flame" },
      { id: "fastest", label: "Fastest recall", value: "sal · 1.4s", icon: "lucide:zap" },
    ]);

    const empty = buildSessionResult({
      cards: [makeCard("a", "olla", "pot")],
      grades: { a: "missed" },
      firstGrades: { a: "missed" },
      retriedCards: {},
      attempts: {},
      cardElapsedMs: { a: 2000 },
      sessionActiveMs: 2000,
      startedAtMs: 0,
      completedAtMs: 2000,
      mode: "normal",
      spanishSide: "front",
      isRetryRound: false,
    });
    expect(getSessionHighlights(empty)).toEqual([]);
  });

  it("formats session durations and per-card times cleanly", () => {
    expect(formatDuration(0)).toBe("0s");
    expect(formatDuration(42_400)).toBe("42s");
    expect(formatDuration(60_000)).toBe("1m");
    expect(formatDuration(102_000)).toBe("1m 42s");
    expect(formatDuration(3_720_000)).toBe("1h 2m");

    expect(formatCardTime(0)).toBe("0.0s");
    expect(formatCardTime(45)).toBe("<0.1s");
    expect(formatCardTime(4820)).toBe("4.8s");
    expect(formatCardTime(60_000)).toBe("1m");
  });
});
