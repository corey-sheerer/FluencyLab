import type { FlashcardMode } from "@/domains/study/deckBuilder";
import { MAX_CARD_ACTIVE_MS } from "@/domains/study/sessionMetrics";

export type SessionGrade = "correct" | "missed";
export type GradeMap = Readonly<Record<string, SessionGrade>>;
export type AttemptMap = Readonly<Record<string, string | null>>;
export type ElapsedMap = Readonly<Record<string, number>>;
export type RetriedMap = Readonly<Record<string, true>>;

export interface FlashcardSessionState {
  index: number;
  grades: GradeMap;
  firstGrades: GradeMap;
  retriedCards: RetriedMap;
  attempts: AttemptMap;
  cardElapsedMs: ElapsedMap;
  sessionActiveMs: number;
  startedAtMs: number;
  completedAtMs: number | null;
  activeSinceMs: number | null;
  hidden: boolean;
  flipped: boolean;
  revealed: boolean;
  finished: boolean;
}

export function createInitialFlashcardSession(startedAtMs: number, hidden = false): FlashcardSessionState {
  return {
    index: 0,
    grades: {},
    firstGrades: {},
    retriedCards: {},
    attempts: {},
    cardElapsedMs: {},
    sessionActiveMs: 0,
    startedAtMs,
    completedAtMs: null,
    activeSinceMs: hidden ? null : startedAtMs,
    hidden,
    flipped: false,
    revealed: false,
    finished: false,
  };
}

export const initialFlashcardSession: FlashcardSessionState = createInitialFlashcardSession(0);

export type FlashcardSessionAction =
  | {
      type: "show";
      index: number;
      currentCardId?: string;
      grades?: GradeMap;
      gradedCardId?: string;
      mode: FlashcardMode;
      graded: boolean;
      now?: number;
    }
  | { type: "record"; cardId: string; grade: SessionGrade; attempt: string | null; reveal: boolean; now?: number }
  | { type: "nudge"; cardId: string }
  | { type: "replaceGrades"; grades: GradeMap; cardId?: string; now?: number }
  | { type: "setVisibility"; hidden: boolean; now: number; currentCardId?: string }
  | { type: "flip" }
  | { type: "finish"; now?: number; currentCardId?: string };

function resolveNow(state: FlashcardSessionState, now: number | undefined): number {
  return now ?? state.activeSinceMs ?? state.startedAtMs;
}

function flushActive(
  state: FlashcardSessionState,
  cardId: string | undefined,
  now: number,
): { sessionActiveMs: number; cardElapsedMs: ElapsedMap } {
  if (state.finished || state.hidden || state.activeSinceMs === null) {
    return { sessionActiveMs: state.sessionActiveMs, cardElapsedMs: state.cardElapsedMs };
  }
  const delta = Math.min(Math.max(0, now - state.activeSinceMs), MAX_CARD_ACTIVE_MS);
  if (delta === 0) {
    return { sessionActiveMs: state.sessionActiveMs, cardElapsedMs: state.cardElapsedMs };
  }
  const sessionActiveMs = state.sessionActiveMs + delta;
  if (!cardId || cardId in state.grades) {
    return { sessionActiveMs, cardElapsedMs: state.cardElapsedMs };
  }
  const prevCardMs = state.cardElapsedMs[cardId] ?? 0;
  const nextCardMs = Math.min(prevCardMs + delta, MAX_CARD_ACTIVE_MS);
  return {
    sessionActiveMs,
    cardElapsedMs: { ...state.cardElapsedMs, [cardId]: nextCardMs },
  };
}

function lockFirstGrades(firstGrades: GradeMap, grades: GradeMap, cardId?: string): GradeMap {
  if (cardId) {
    const nextGrade = grades[cardId];
    if (!nextGrade || cardId in firstGrades) {
      return firstGrades;
    }
    return { ...firstGrades, [cardId]: nextGrade };
  }
  let updated: Record<string, SessionGrade> | null = null;
  for (const [id, grade] of Object.entries(grades)) {
    if (!(id in firstGrades)) {
      if (!updated) {
        updated = { ...firstGrades };
      }
      updated[id] = grade;
    }
  }
  return updated ?? firstGrades;
}

export function flashcardSessionReducer(
  state: FlashcardSessionState,
  action: FlashcardSessionAction,
): FlashcardSessionState {
  switch (action.type) {
    case "show": {
      if (state.finished) {
        return state;
      }
      const now = resolveNow(state, action.now);
      const flushed = flushActive(state, action.currentCardId ?? action.gradedCardId, now);
      const nextGrades = action.grades ?? state.grades;
      const nextFirstGrades = action.grades
        ? lockFirstGrades(state.firstGrades, action.grades, action.gradedCardId)
        : state.firstGrades;
      return {
        ...state,
        index: action.index,
        grades: nextGrades,
        firstGrades: nextFirstGrades,
        sessionActiveMs: flushed.sessionActiveMs,
        cardElapsedMs: flushed.cardElapsedMs,
        activeSinceMs: state.hidden ? null : now,
        flipped: action.graded,
        revealed: action.mode === "normal" ? false : action.graded,
        finished: false,
      };
    }
    case "record": {
      if (state.finished) {
        return state;
      }
      const now = resolveNow(state, action.now);
      const flushed = flushActive(state, action.cardId, now);
      const nextGrades = { ...state.grades, [action.cardId]: action.grade };
      const nextFirstGrades = lockFirstGrades(state.firstGrades, nextGrades, action.cardId);
      return {
        ...state,
        grades: nextGrades,
        firstGrades: nextFirstGrades,
        attempts: { ...state.attempts, [action.cardId]: action.attempt },
        sessionActiveMs: flushed.sessionActiveMs,
        cardElapsedMs: flushed.cardElapsedMs,
        activeSinceMs: state.hidden ? null : now,
        revealed: action.reveal ? true : state.revealed,
      };
    }
    case "nudge": {
      if (state.finished || state.retriedCards[action.cardId]) {
        return state;
      }
      return {
        ...state,
        retriedCards: { ...state.retriedCards, [action.cardId]: true },
      };
    }
    case "replaceGrades": {
      if (state.finished) {
        return state;
      }
      const now = resolveNow(state, action.now);
      const flushed = flushActive(state, action.cardId, now);
      const nextFirstGrades = lockFirstGrades(state.firstGrades, action.grades, action.cardId);
      return {
        ...state,
        grades: action.grades,
        firstGrades: nextFirstGrades,
        sessionActiveMs: flushed.sessionActiveMs,
        cardElapsedMs: flushed.cardElapsedMs,
        activeSinceMs: state.hidden ? null : now,
      };
    }
    case "setVisibility": {
      if (state.finished || state.hidden === action.hidden) {
        return state;
      }
      if (action.hidden) {
        const flushed = flushActive(state, action.currentCardId, action.now);
        return {
          ...state,
          hidden: true,
          activeSinceMs: null,
          sessionActiveMs: flushed.sessionActiveMs,
          cardElapsedMs: flushed.cardElapsedMs,
        };
      }
      return {
        ...state,
        hidden: false,
        activeSinceMs: action.now,
      };
    }
    case "flip":
      return { ...state, flipped: !state.flipped };
    case "finish": {
      if (state.finished) {
        return state;
      }
      const now = resolveNow(state, action.now);
      const flushed = flushActive(state, action.currentCardId, now);
      return {
        ...state,
        sessionActiveMs: flushed.sessionActiveMs,
        cardElapsedMs: flushed.cardElapsedMs,
        activeSinceMs: null,
        completedAtMs: now,
        finished: true,
      };
    }
    default:
      return state;
  }
}
