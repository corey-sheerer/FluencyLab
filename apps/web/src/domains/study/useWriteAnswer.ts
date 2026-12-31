import { useCallback, useEffect, useRef, useState, type Dispatch, type FormEvent, type KeyboardEvent } from "react";

import { readAnswer } from "@/domains/language/answerEvaluation";
import type { FlashcardMode, SessionCard } from "@/domains/study/deckBuilder";
import type { FlashcardSessionAction, SessionGrade } from "@/domains/study/flashcardSessionReducer";
import { browserClock, type Clock } from "@/domains/study/timer";

export const ALT_ACCENTS: Readonly<Record<string, string>> = {
  a: "á",
  e: "é",
  i: "í",
  o: "ó",
  u: "ú",
  n: "ñ",
};

const defaultScheduleFrame = (callback: () => void): void => {
  if (typeof globalThis.requestAnimationFrame === "function") {
    globalThis.requestAnimationFrame(callback);
    return;
  }
  callback();
};

export interface UseWriteAnswerOptions {
  mode: FlashcardMode;
  index: number;
  total: number;
  card: SessionCard | undefined;
  finished: boolean;
  gradeForCard: SessionGrade | undefined;
  attempt: string | null | undefined;
  dispatch: Dispatch<FlashcardSessionAction>;
  clock?: Clock;
  onAdvance: (fromIndex: number) => void;
  scheduleFrame?: (callback: () => void) => void;
}

export function useWriteAnswer({
  mode,
  index,
  total,
  card,
  finished,
  gradeForCard,
  attempt,
  dispatch,
  clock = browserClock,
  onAdvance,
  scheduleFrame = defaultScheduleFrame,
}: UseWriteAnswerOptions) {
  const [typed, setTyped] = useState("");
  const [accentsOpen, setAccentsOpen] = useState(false);
  const [nudge, setNudge] = useState<string | null>(null);
  const answerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (mode !== "write" || finished) {
      return;
    }
    answerRef.current?.focus();
  }, [mode, index, finished]);

  const toggleAccents = useCallback(() => {
    setAccentsOpen((current) => !current);
  }, []);

  const resetForCard = useCallback((storedAttempt: string | null | undefined, isWriteMode: boolean) => {
    setAccentsOpen(false);
    setNudge(null);
    setTyped(typeof storedAttempt === "string" && isWriteMode ? storedAttempt : "");
  }, []);

  const recordWrite = useCallback(
    (next: SessionGrade, nextAttempt: string | null) => {
      if (!card) {
        return;
      }
      dispatch({ type: "record", cardId: card.id, grade: next, attempt: nextAttempt, reveal: true, now: clock.now() });
      setNudge(null);
      if (nextAttempt === null) {
        setTyped("");
      }
    },
    [card, clock, dispatch],
  );

  const insertSymbol = useCallback(
    (symbol: string, frameScheduler: (callback: () => void) => void = scheduleFrame) => {
      const input = answerRef.current;
      const current = input?.value ?? typed;
      const start = input?.selectionStart ?? current.length;
      const end = input?.selectionEnd ?? start;
      const next = `${current.slice(0, start)}${symbol}${current.slice(end)}`;
      const caret = start + symbol.length;
      setTyped(next);
      frameScheduler(() => {
        input?.focus();
        input?.setSelectionRange(caret, caret);
      });
    },
    [scheduleFrame, typed],
  );

  const commitWrite = useCallback(() => {
    if (!card) {
      return;
    }
    const value = answerRef.current?.value ?? typed;
    if (gradeForCard && (attempt ?? "") === value) {
      onAdvance(index);
      return;
    }
    const reading = readAnswer(value, card.answer);
    if ((reading === "accent" || reading === "typo" || reading === "partial") && nudge !== value) {
      dispatch({ type: "nudge", cardId: card.id });
      setNudge(value);
      return;
    }
    recordWrite(reading === "match" ? "correct" : "missed", value);
  }, [attempt, card, dispatch, gradeForCard, index, nudge, onAdvance, recordWrite, typed]);

  const onAnswerKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (!card) {
        return;
      }
      if (event.key === "Enter" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        commitWrite();
        return;
      }
      if (card.answerLanguage !== "es" || !event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) {
        return;
      }
      const accent = ALT_ACCENTS[event.key.toLowerCase()];
      if (!accent) {
        return;
      }
      event.preventDefault();
      insertSymbol(accent);
    },
    [card, commitWrite, insertSymbol],
  );

  const onWriteSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      commitWrite();
    },
    [commitWrite],
  );

  const nudgeReading = card && nudge !== null ? readAnswer(nudge, card.answer) : null;
  const dirty = Boolean(gradeForCard) && typed !== (typeof attempt === "string" ? attempt : "");
  const submitLabel = !gradeForCard || dirty ? "Check" : index === total - 1 ? "Summary" : "Next";

  return {
    typed,
    setTyped,
    accentsOpen,
    toggleAccents,
    nudge,
    nudgeReading,
    dirty,
    submitLabel,
    answerRef,
    insertSymbol,
    commitWrite,
    recordWrite,
    onAnswerKeyDown,
    onWriteSubmit,
    resetForCard,
  };
}
