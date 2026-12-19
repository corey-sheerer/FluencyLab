import type { PermissiveIconName } from "@/components/ui/icon-allowlist";
import type {
  FlashcardMode,
  FlashcardPerson,
  FlashcardTense,
  SessionCard,
  SpanishSide,
} from "@/domains/study/deckBuilder";

export const MAX_CARD_ACTIVE_MS = 60_000;

export type CardGrade = "correct" | "missed" | "skipped";

export interface CardOutcome {
  cardId: string;
  senseId: string;
  tense?: FlashcardTense;
  person?: FlashcardPerson;
  term: string;
  prompt: string;
  answer: string;
  grade: CardGrade;
  responseTimeMs: number;
  firstTryCorrect: boolean;
  attempt: string | null;
}

export interface FlashcardSessionResult {
  mode: FlashcardMode;
  spanishSide: SpanishSide;
  isRetryRound: boolean;
  totalCards: number;
  correctCount: number;
  missedCount: number;
  skippedCount: number;
  /** Integer percentage 0..100 computed as Math.round((correctCount / totalCards) * 100). */
  accuracy: number;
  totalDurationMs: number;
  /** Average active responseTimeMs across graded (correct + missed) cards; 0 when no cards were graded. */
  avgTimePerCardMs: number;
  bestStreak: number;
  startedAt: string;
  completedAt: string;
  cards: readonly CardOutcome[];
}

export type SummaryTierId = "perfect" | "strong" | "solid" | "warmup";
export type SummaryTone = "success" | "primary" | "muted";

export interface SummaryTier {
  id: SummaryTierId;
  headline: string;
  subcopy: string;
  icon: PermissiveIconName;
  tone: SummaryTone;
  celebrate: boolean;
  retryCleared: boolean;
}

export interface SessionHighlight {
  id: "streak" | "fastest";
  label: string;
  value: string;
  icon: PermissiveIconName;
}

export interface BuildSessionResultInput {
  cards: readonly SessionCard[];
  grades: Readonly<Record<string, "correct" | "missed">>;
  firstGrades: Readonly<Record<string, "correct" | "missed">>;
  retriedCards: Readonly<Record<string, true>>;
  attempts: Readonly<Record<string, string | null>>;
  cardElapsedMs: Readonly<Record<string, number>>;
  sessionActiveMs: number;
  startedAtMs: number;
  completedAtMs: number;
  mode: FlashcardMode;
  spanishSide: SpanishSide;
  isRetryRound: boolean;
}

export function computeBestStreak(cards: readonly Pick<CardOutcome, "grade">[]): number {
  let best = 0;
  let current = 0;
  for (const card of cards) {
    if (card.grade === "correct") {
      current += 1;
      if (current > best) {
        best = current;
      }
    } else {
      current = 0;
    }
  }
  return best;
}

export function buildSessionResult(input: BuildSessionResultInput): FlashcardSessionResult {
  const outcomes: CardOutcome[] = input.cards.map((card) => {
    const recorded = input.grades[card.id];
    const grade: CardGrade = recorded ?? "skipped";
    const firstGrade = input.firstGrades[card.id];
    const retried = Boolean(input.retriedCards[card.id]);
    const rawElapsed = input.cardElapsedMs[card.id] ?? 0;
    const responseTimeMs = Math.min(MAX_CARD_ACTIVE_MS, Math.max(0, Math.round(rawElapsed)));
    const firstTryCorrect = grade === "correct" && firstGrade === "correct" && !retried;

    return {
      cardId: card.id,
      senseId: card.senseId,
      ...(card.tense !== undefined ? { tense: card.tense } : {}),
      ...(card.person !== undefined ? { person: card.person } : {}),
      term: card.term,
      prompt: card.prompt,
      answer: card.answer,
      grade,
      responseTimeMs,
      firstTryCorrect,
      attempt: input.attempts[card.id] ?? null,
    };
  });

  const totalCards = outcomes.length;
  const correctCount = outcomes.filter((card) => card.grade === "correct").length;
  const missedCount = outcomes.filter((card) => card.grade === "missed").length;
  const skippedCount = totalCards - correctCount - missedCount;
  const accuracy = totalCards === 0 ? 0 : Math.round((correctCount / totalCards) * 100);

  const gradedOutcomes = outcomes.filter((card) => card.grade !== "skipped");
  const avgTimePerCardMs =
    gradedOutcomes.length === 0
      ? 0
      : Math.round(gradedOutcomes.reduce((sum, card) => sum + card.responseTimeMs, 0) / gradedOutcomes.length);

  return {
    mode: input.mode,
    spanishSide: input.spanishSide,
    isRetryRound: input.isRetryRound,
    totalCards,
    correctCount,
    missedCount,
    skippedCount,
    accuracy,
    totalDurationMs: Math.max(0, Math.round(input.sessionActiveMs)),
    avgTimePerCardMs,
    bestStreak: computeBestStreak(outcomes),
    startedAt: new Date(input.startedAtMs).toISOString(),
    completedAt: new Date(input.completedAtMs).toISOString(),
    cards: outcomes,
  };
}

export function getSummaryTier(result: FlashcardSessionResult): SummaryTier {
  const retryCleared = result.isRetryRound && result.missedCount === 0 && result.correctCount > 0;

  if (result.totalCards > 0 && result.accuracy === 100) {
    return {
      id: "perfect",
      headline: "Perfect deck",
      subcopy: retryCleared
        ? "You cleared every card you missed."
        : "Every single card recalled cleanly.",
      icon: "lucide:trophy",
      tone: "success",
      celebrate: true,
      retryCleared,
    };
  }

  if (result.accuracy >= 80) {
    return {
      id: "strong",
      headline: "Strong session",
      subcopy: "Solid recall across almost the entire deck.",
      icon: "lucide:sparkles",
      tone: "success",
      celebrate: true,
      retryCleared,
    };
  }

  if (result.accuracy >= 50) {
    return {
      id: "solid",
      headline: "Solid progress",
      subcopy: "Nice momentum — a quick review will lock in the rest.",
      icon: "lucide:target",
      tone: "primary",
      celebrate: retryCleared,
      retryCleared,
    };
  }

  return {
    id: "warmup",
    headline: "Good warm-up",
    subcopy:
      result.missedCount > 0
        ? "Every miss highlights what to drill next."
        : "Grade cards as you go to track recall and speed.",
    icon: "lucide:sprout",
    tone: "muted",
    celebrate: retryCleared,
    retryCleared,
  };
}

export function getSessionHighlights(result: FlashcardSessionResult): SessionHighlight[] {
  const highlights: SessionHighlight[] = [];

  if (result.bestStreak >= 2) {
    highlights.push({
      id: "streak",
      label: "Best streak",
      value: `${result.bestStreak} in a row`,
      icon: "lucide:flame",
    });
  }

  let fastest: CardOutcome | null = null;
  for (const card of result.cards) {
    if (card.grade !== "correct" || card.responseTimeMs <= 0) {
      continue;
    }
    if (!fastest || card.responseTimeMs < fastest.responseTimeMs) {
      fastest = card;
    }
  }

  if (fastest) {
    highlights.push({
      id: "fastest",
      label: "Fastest recall",
      value: `${fastest.term} · ${formatCardTime(fastest.responseTimeMs)}`,
      icon: "lucide:zap",
    });
  }

  return highlights;
}

export function formatDuration(ms: number): string {
  const safeMs = Math.max(0, Math.round(ms));
  const totalSeconds = Math.round(safeMs / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  if (totalSeconds < 3600) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return seconds === 0 ? `${minutes}m` : `${minutes}m ${seconds}s`;
  }
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

export function formatCardTime(ms: number): string {
  const safeMs = Math.max(0, ms);
  if (safeMs === 0) {
    return "0.0s";
  }
  if (safeMs < 100) {
    return "<0.1s";
  }
  if (safeMs < 60_000) {
    return `${(safeMs / 1000).toFixed(1)}s`;
  }
  return formatDuration(safeMs);
}
