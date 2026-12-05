import type { FlashcardMode } from "@/domains/study/deckBuilder";

export type SessionGrade = "correct" | "missed";
export type GradeMap = Readonly<Record<string, SessionGrade>>;
export type AttemptMap = Readonly<Record<string, string | null>>;

export interface FlashcardSessionState {
  index: number;
  grades: GradeMap;
  attempts: AttemptMap;
  flipped: boolean;
  revealed: boolean;
  finished: boolean;
}

export const initialFlashcardSession: FlashcardSessionState = {
  index: 0,
  grades: {},
  attempts: {},
  flipped: false,
  revealed: false,
  finished: false,
};

export type FlashcardSessionAction =
  | { type: "show"; index: number; grades?: GradeMap; mode: FlashcardMode; graded: boolean }
  | { type: "record"; cardId: string; grade: SessionGrade; attempt: string | null; reveal: boolean }
  | { type: "replaceGrades"; grades: GradeMap }
  | { type: "flip" }
  | { type: "finish" };

export function flashcardSessionReducer(state: FlashcardSessionState, action: FlashcardSessionAction): FlashcardSessionState {
  switch (action.type) {
    case "show":
      return {
        ...state,
        index: action.index,
        grades: action.grades ?? state.grades,
        flipped: action.graded,
        revealed: action.mode === "normal" ? false : action.graded,
        finished: false,
      };
    case "record":
      return {
        ...state,
        grades: { ...state.grades, [action.cardId]: action.grade },
        attempts: { ...state.attempts, [action.cardId]: action.attempt },
        revealed: action.reveal ? true : state.revealed,
      };
    case "replaceGrades":
      return { ...state, grades: action.grades };
    case "flip":
      return { ...state, flipped: !state.flipped };
    case "finish":
      return { ...state, finished: true };
    default:
      return state;
  }
}
