import { useCallback, useEffect, useMemo, useReducer, useRef, type KeyboardEvent } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { env } from "@/config/env";
import { answersMatch } from "@/domains/language/answerEvaluation";
import { apiSpeech } from "@/domains/study/apiSpeech";
import { FlashcardFace } from "@/domains/study/components/FlashcardFace";
import { FlashcardModeControls } from "@/domains/study/components/FlashcardModeControls";
import { SessionProgress } from "@/domains/study/components/SessionProgress";
import { SessionSummary } from "@/domains/study/components/SessionSummary";
import type { FlashcardMode, SessionCard, SpanishSide } from "@/domains/study/deckBuilder";
import { createInitialFlashcardSession, flashcardSessionReducer, type GradeMap, type SessionGrade } from "@/domains/study/flashcardSessionReducer";
import { sharedMicPreferences, type MicPreferenceStore } from "@/domains/study/micPreferences";
import { buildSessionResult, type FlashcardSessionResult } from "@/domains/study/sessionMetrics";
import type { SpeechListener } from "@/domains/study/speechTypes";
import { browserClock, browserTimer, browserVisibility, type Clock, type Timer, type VisibilityObserver } from "@/domains/study/timer";
import { useSpeakRecognition } from "@/domains/study/useSpeakRecognition";
import { useWriteAnswer } from "@/domains/study/useWriteAnswer";
import { browserMediaPreloader, preloadNextVisual, type MediaPreloader } from "@/lib/media/mediaPreloader";

export interface FlashcardSessionProps {
  cards: readonly SessionCard[];
  mode: FlashcardMode;
  spanishSide?: SpanishSide;
  isRetryRound?: boolean;
  onBack: () => void;
  onPracticeMissed?: (cards: readonly SessionCard[]) => void;
  onNewDeck?: () => void;
  onComplete?: (result: FlashcardSessionResult) => void;
  speech?: SpeechListener;
  speechLocale?: string;
  micPreferences?: MicPreferenceStore;
  timer?: Timer;
  clock?: Clock;
  visibility?: VisibilityObserver;
  mediaBaseUrl?: string;
  mediaPreloader?: MediaPreloader;
}

export function FlashcardSession({
  cards,
  mode,
  spanishSide,
  isRetryRound = false,
  onBack,
  onPracticeMissed,
  onNewDeck,
  onComplete,
  speech = apiSpeech,
  speechLocale,
  micPreferences = sharedMicPreferences(),
  timer = browserTimer,
  clock = browserClock,
  visibility = browserVisibility,
  mediaBaseUrl = env.VITE_MEDIA_BASE_URL,
  mediaPreloader = browserMediaPreloader,
}: FlashcardSessionProps) {
  const [session, dispatch] = useReducer(flashcardSessionReducer, undefined, () =>
    createInitialFlashcardSession(clock.now(), visibility.isHidden()),
  );
  const { index, grades, attempts, flipped, revealed, finished } = session;
  const continueRef = useRef<(fromIndex: number) => void>(() => undefined);
  const currentCardIdRef = useRef<string | undefined>(cards[0]?.id);
  const onCompleteRef = useRef(onComplete);
  const completedEmittedRef = useRef(false);
  const card = cards[index];
  const currentCardId = card?.id;
  const gradeForCard = card ? grades[card.id] : undefined;
  const attempt = card ? attempts[card.id] : undefined;
  const effectiveSpanishSide: SpanishSide = spanishSide ?? (cards[0]?.answerLanguage === "es" ? "back" : "front");
  const handleContinue = useCallback((fromIndex: number) => continueRef.current(fromIndex), []);

  const write = useWriteAnswer({
    mode,
    index,
    total: cards.length,
    card,
    finished,
    gradeForCard,
    attempt,
    dispatch,
    clock,
    onAdvance: handleContinue,
  });
  const speaking = useSpeakRecognition({
    enabled: mode === "speak",
    cards,
    index,
    card,
    correct: gradeForCard === "correct",
    finished,
    dispatch,
    speech,
    timer,
    clock,
    locale: speechLocale,
    preferences: micPreferences,
    onContinue: handleContinue,
  });
  const { stop: stopSpeaking } = speaking;
  const { resetForCard: resetWriteForCard } = write;

  useEffect(() => {
    currentCardIdRef.current = currentCardId;
    onCompleteRef.current = onComplete;
  }, [currentCardId, onComplete]);

  useEffect(() => {
    return visibility.subscribe((hidden) => {
      dispatch({ type: "setVisibility", hidden, currentCardId: currentCardIdRef.current, now: clock.now() });
    });
  }, [visibility, clock]);

  const sessionResult = useMemo<FlashcardSessionResult | null>(() => {
    if (!finished) return null;
    return buildSessionResult({
      ...session,
      cards,
      completedAtMs: session.completedAtMs ?? session.startedAtMs,
      mode,
      spanishSide: effectiveSpanishSide,
      isRetryRound,
    });
  }, [finished, session, cards, mode, effectiveSpanishSide, isRetryRound]);

  useEffect(() => {
    if (!sessionResult || completedEmittedRef.current) return;
    completedEmittedRef.current = true;
    onCompleteRef.current?.(sessionResult);
  }, [sessionResult]);

  useEffect(() => {
    const current = cards[index];
    const revealedNow = mode === "normal" ? flipped : revealed;
    const hidden = current !== undefined && current.answerLanguage === "en" && !revealedNow;
    preloadNextVisual(cards, index, mediaPreloader, mediaBaseUrl, hidden);
  }, [cards, index, mediaBaseUrl, mediaPreloader, mode, flipped, revealed]);

  const show = useCallback(
    (nextIndex: number, nextGrades?: GradeMap, gradedCardId?: string, now = clock.now()) => {
      stopSpeaking();
      const knownGrades = nextGrades ?? grades;
      const next = cards[nextIndex];
      dispatch({
        type: "show",
        index: nextIndex,
        currentCardId,
        ...(nextGrades ? { grades: nextGrades } : {}),
        ...(gradedCardId ? { gradedCardId } : {}),
        mode,
        graded: Boolean(next && knownGrades[next.id]),
        now,
      });
      resetWriteForCard(next ? attempts[next.id] : undefined, mode === "write");
    },
    [attempts, cards, clock, currentCardId, grades, mode, resetWriteForCard, stopSpeaking],
  );

  const finishSession = useCallback(
    (cardId: string | undefined, now = clock.now()) => {
      stopSpeaking();
      dispatch({ type: "finish", currentCardId: cardId, now });
    },
    [clock, stopSpeaking],
  );

  useEffect(() => {
    continueRef.current = (fromIndex) => {
      if (fromIndex >= cards.length - 1) {
        finishSession(cards[fromIndex]?.id);
        return;
      }
      show(fromIndex + 1);
    };
  }, [cards, finishSession, show]);

  if (finished && sessionResult) {
    return <SessionSummary result={sessionResult} cards={cards} onBack={onBack} onPracticeMissed={onPracticeMissed} onNewDeck={onNewDeck} />;
  }
  if (!card) return null;

  const grade = (next: SessionGrade) => {
    const nextGrades = { ...grades, [card.id]: next };
    const now = clock.now();
    if (mode !== "normal") {
      dispatch({ type: "replaceGrades", cardId: card.id, grades: nextGrades, now });
      return;
    }
    if (index === cards.length - 1) {
      dispatch({ type: "replaceGrades", cardId: card.id, grades: nextGrades, now });
      finishSession(card.id, now);
      return;
    }
    show(index + 1, nextGrades, card.id, now);
  };

  const onCardKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    dispatch({ type: "flip" });
  };

  const detailsVisible = mode === "normal" ? flipped : revealed;
  const attemptMismatch = mode !== "normal" && revealed && typeof attempt === "string" && !answersMatch(attempt, card.answer);
  const faceNote = attemptMismatch ? (
    <span className="text-base text-muted-foreground">{mode === "write" ? "You wrote" : "You said"} {attempt}</span>
  ) : null;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-5">
      <Button type="button" variant="ghost" className="min-h-11 min-w-11 w-fit gap-2 px-2" onClick={onBack}>
        <AppIcon icon="lucide:arrow-left" />
        Back to setup
      </Button>
      <SessionProgress index={index} cards={cards} grades={grades} />
      <FlashcardFace
        card={card}
        shown={detailsVisible ? card.answer : card.prompt}
        reference={detailsVisible ? card.prompt : null}
        note={faceNote}
        showDetails={detailsVisible}
        showVisual={card.answerLanguage === "es" || detailsVisible}
        mediaBaseUrl={mediaBaseUrl}
        showTranslation={card.answer !== card.translation && card.prompt !== card.translation}
        grade={gradeForCard}
        onGrade={grade}
        onFlip={mode === "normal" ? () => dispatch({ type: "flip" }) : undefined}
        onKeyDown={mode === "normal" ? onCardKeyDown : undefined}
        turnedKey={mode === "normal" ? (flipped ? "back" : "front") : undefined}
      />
      <FlashcardModeControls
        mode={mode}
        index={index}
        total={cards.length}
        showAccents={card.answerLanguage === "es"}
        graded={Boolean(gradeForCard)}
        write={write}
        speaking={speaking}
        onPrevious={() => show(index - 1)}
        onNext={() => show(index + 1)}
        onSummary={() => finishSession(card.id)}
      />
    </div>
  );
}
