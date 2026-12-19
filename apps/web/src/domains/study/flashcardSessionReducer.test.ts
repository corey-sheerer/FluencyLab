import { describe, expect, it } from "vitest";

import {
  createInitialFlashcardSession,
  flashcardSessionReducer,
} from "@/domains/study/flashcardSessionReducer";
import { MAX_CARD_ACTIVE_MS } from "@/domains/study/sessionMetrics";

describe("flashcardSessionReducer timing and first-try tracking", () => {
  it("accumulates active time across revisits for ungraded cards and freezes response time once graded", () => {
    let state = createInitialFlashcardSession(1000);

    // Spend 2s on card A, skip to card B
    state = flashcardSessionReducer(state, {
      type: "show",
      index: 1,
      currentCardId: "a",
      mode: "normal",
      graded: false,
      now: 3000,
    });
    expect(state.cardElapsedMs.a).toBe(2000);
    expect(state.sessionActiveMs).toBe(2000);

    // Spend 1s on card B, return to ungraded card A
    state = flashcardSessionReducer(state, {
      type: "show",
      index: 0,
      currentCardId: "b",
      mode: "normal",
      graded: false,
      now: 4000,
    });
    expect(state.cardElapsedMs.b).toBe(1000);

    // Spend 1.5s more on card A, then grade A correct and advance to B
    state = flashcardSessionReducer(state, {
      type: "show",
      index: 1,
      currentCardId: "a",
      gradedCardId: "a",
      grades: { a: "correct" },
      mode: "normal",
      graded: false,
      now: 5500,
    });
    expect(state.cardElapsedMs.a).toBe(3500);
    expect(state.firstGrades.a).toBe("correct");

    // Revisit already-graded card A and linger 4s before toggling thumb to missed:
    // cardElapsedMs.a must stay frozen at 3500ms while firstGrades.a stays "correct".
    state = flashcardSessionReducer(state, {
      type: "show",
      index: 0,
      currentCardId: "b",
      mode: "normal",
      graded: true,
      now: 6500,
    });
    state = flashcardSessionReducer(state, {
      type: "replaceGrades",
      cardId: "a",
      grades: { a: "missed" },
      now: 10500,
    });
    expect(state.cardElapsedMs.a).toBe(3500);
    expect(state.grades.a).toBe("missed");
    expect(state.firstGrades.a).toBe("correct");
  });

  it("excludes hidden background periods via setVisibility", () => {
    let state = createInitialFlashcardSession(1000);

    // Active for 2s before tab goes hidden
    state = flashcardSessionReducer(state, {
      type: "setVisibility",
      hidden: true,
      currentCardId: "a",
      now: 3000,
    });
    expect(state.cardElapsedMs.a).toBe(2000);
    expect(state.sessionActiveMs).toBe(2000);
    expect(state.activeSinceMs).toBeNull();

    // 10 minutes pass while hidden, then tab becomes visible again
    state = flashcardSessionReducer(state, {
      type: "setVisibility",
      hidden: false,
      currentCardId: "a",
      now: 603_000,
    });
    expect(state.cardElapsedMs.a).toBe(2000);
    expect(state.sessionActiveMs).toBe(2000);
    expect(state.activeSinceMs).toBe(603_000);

    // 3s later, grade card A and finish
    state = flashcardSessionReducer(state, {
      type: "record",
      cardId: "a",
      grade: "correct",
      attempt: "pot",
      reveal: true,
      now: 606_000,
    });
    state = flashcardSessionReducer(state, {
      type: "finish",
      currentCardId: "a",
      now: 606_000,
    });

    expect(state.cardElapsedMs.a).toBe(5000);
    expect(state.sessionActiveMs).toBe(5000);
    expect(state.completedAtMs).toBe(606_000);
  });

  it("caps idle time at MAX_CARD_ACTIVE_MS when the tab stays visible", () => {
    let state = createInitialFlashcardSession(0);

    // User walks away for 5 minutes with the tab visible
    state = flashcardSessionReducer(state, {
      type: "record",
      cardId: "a",
      grade: "correct",
      attempt: "olla",
      reveal: true,
      now: 300_000,
    });
    state = flashcardSessionReducer(state, {
      type: "finish",
      currentCardId: "a",
      now: 300_000,
    });

    expect(state.cardElapsedMs.a).toBe(MAX_CARD_ACTIVE_MS);
    expect(state.sessionActiveMs).toBe(MAX_CARD_ACTIVE_MS);
  });

  it("tracks firstGrades and retriedCards across retries and nudges, and keeps finish idempotent", () => {
    let state = createInitialFlashcardSession(0);

    // Card A: missed first, then corrected on retry
    state = flashcardSessionReducer(state, {
      type: "record",
      cardId: "a",
      grade: "missed",
      attempt: "pan",
      reveal: true,
      now: 2000,
    });
    state = flashcardSessionReducer(state, {
      type: "record",
      cardId: "a",
      grade: "correct",
      attempt: "pot",
      reveal: true,
      now: 4000,
    });
    expect(state.grades.a).toBe("correct");
    expect(state.firstGrades.a).toBe("missed");
    expect(state.cardElapsedMs.a).toBe(2000);

    // Card B: nudged before grading correct
    state = flashcardSessionReducer(state, {
      type: "show",
      index: 1,
      currentCardId: "a",
      mode: "write",
      graded: false,
      now: 4000,
    });
    state = flashcardSessionReducer(state, { type: "nudge", cardId: "b" });
    state = flashcardSessionReducer(state, {
      type: "record",
      cardId: "b",
      grade: "correct",
      attempt: "café",
      reveal: true,
      now: 6500,
    });
    expect(state.retriedCards.b).toBe(true);
    expect(state.firstGrades.b).toBe("correct");

    // Finish is idempotent
    state = flashcardSessionReducer(state, { type: "finish", currentCardId: "b", now: 6500 });
    const afterSecondFinish = flashcardSessionReducer(state, { type: "finish", currentCardId: "b", now: 99_000 });
    expect(afterSecondFinish).toBe(state);
    expect(afterSecondFinish.completedAtMs).toBe(6500);
  });
});
