import { useEffect, useReducer, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { FlashcardFace } from "@/domains/study/components/FlashcardFace";
import { BrowseBar, SessionNotes, SpeakBar } from "@/domains/study/components/SessionControls";
import { SessionProgress } from "@/domains/study/components/SessionProgress";
import { SessionSummary } from "@/domains/study/components/SessionSummary";
import { WriteAnswerForm } from "@/domains/study/components/WriteAnswerForm";
import { answersMatch, readAnswer } from "@/domains/language/answerEvaluation";
import type { FlashcardMode, SessionCard } from "@/domains/study/deckBuilder";
import {
  flashcardSessionReducer,
  initialFlashcardSession,
  type GradeMap,
  type SessionGrade,
} from "@/domains/study/flashcardSessionReducer";
import { sharedMicPreferences, type MicPreferenceStore } from "@/domains/study/micPreferences";
import { apiSpeech } from "@/domains/study/apiSpeech";
import type { SpeechListener } from "@/domains/study/speech";
import { browserTimer, type Timer } from "@/domains/study/timer";
import { useSpeakRecognition } from "@/domains/study/useSpeakRecognition";
import { env } from "@/config/env";
import { browserMediaPreloader, preloadNextVisual, type MediaPreloader } from "@/lib/media/mediaPreloader";

interface FlashcardSessionProps {
  cards: readonly SessionCard[];
  mode: FlashcardMode;
  onBack: () => void;
  onPracticeMissed?: (cards: readonly SessionCard[]) => void;
  onNewDeck?: () => void;
  speech?: SpeechListener;
  speechLocale?: string;
  micPreferences?: MicPreferenceStore;
  timer?: Timer;
  mediaBaseUrl?: string;
  mediaPreloader?: MediaPreloader;
}

const ALT_ACCENTS: Readonly<Record<string, string>> = {
  a: "á",
  e: "é",
  i: "í",
  o: "ó",
  u: "ú",
  n: "ñ",
};

export function FlashcardSession({
  cards,
  mode,
  onBack,
  onPracticeMissed,
  onNewDeck,
  speech = apiSpeech,
  speechLocale,
  micPreferences = sharedMicPreferences(),
  timer = browserTimer,
  mediaBaseUrl = env.VITE_MEDIA_BASE_URL,
  mediaPreloader = browserMediaPreloader,
}: FlashcardSessionProps) {
  const [session, dispatch] = useReducer(flashcardSessionReducer, initialFlashcardSession);
  const { index, grades, attempts, flipped, revealed, finished } = session;
  const [typed, setTyped] = useState("");
  const [accentsOpen, setAccentsOpen] = useState(false);
  const [nudge, setNudge] = useState<string | null>(null);
  const answerRef = useRef<HTMLInputElement>(null);
  const continueRef = useRef<(fromIndex: number) => void>(() => undefined);
  const card = cards[index];
  const correct = card !== undefined && grades[card.id] === "correct";
  const speaking = useSpeakRecognition({
    enabled: mode === "speak",
    cards,
    index,
    card,
    correct,
    finished,
    dispatch,
    speech,
    timer,
    locale: speechLocale,
    preferences: micPreferences,
    onContinue: (fromIndex) => {
      continueRef.current(fromIndex);
    },
  });

  useEffect(() => {
    if (mode !== "write" || finished) {
      return;
    }
    answerRef.current?.focus();
  }, [mode, index, finished]);

  useEffect(() => {
    const current = cards[index];
    const revealedNow = mode === "normal" ? flipped : revealed;
    const hidden = current !== undefined && current.answerLanguage === "en" && !revealedNow;
    preloadNextVisual(cards, index, mediaPreloader, mediaBaseUrl, hidden);
  }, [cards, index, mediaBaseUrl, mediaPreloader, mode, flipped, revealed]);

  useEffect(() => {
    continueRef.current = (fromIndex) => {
      if (fromIndex >= cards.length - 1) {
        speaking.stop();
        dispatch({ type: "finish" });
        return;
      }
      show(fromIndex + 1);
    };
  });

  if (finished) {
    return (
      <SessionSummary
        cards={cards}
        grades={grades}
        onBack={onBack}
        onPracticeMissed={onPracticeMissed}
        onNewDeck={onNewDeck}
      />
    );
  }

  if (!card) {
    return null;
  }

  function show(nextIndex: number, nextGrades?: GradeMap) {
    speaking.stop();
    const knownGrades = nextGrades ?? grades;
    const next = cards[nextIndex];
    const nextGrade = next ? knownGrades[next.id] : undefined;
    const stored = next ? attempts[next.id] : undefined;
    dispatch({
      type: "show",
      index: nextIndex,
      ...(nextGrades ? { grades: nextGrades } : {}),
      mode,
      graded: Boolean(nextGrade),
    });
    setAccentsOpen(false);
    setNudge(null);
    if (mode === "write") {
      setTyped(typeof stored === "string" ? stored : "");
      return;
    }
    setTyped("");
  }

  function recordWrite(next: SessionGrade, attempt: string | null) {
    if (!card) {
      return;
    }
    dispatch({ type: "record", cardId: card.id, grade: next, attempt, reveal: true });
    setNudge(null);
    if (attempt === null) {
      setTyped("");
    }
  }

  function insertSymbol(symbol: string) {
    const input = answerRef.current;
    const current = input?.value ?? typed;
    const start = input?.selectionStart ?? current.length;
    const end = input?.selectionEnd ?? start;
    const next = `${current.slice(0, start)}${symbol}${current.slice(end)}`;
    const caret = start + symbol.length;
    setTyped(next);
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(caret, caret);
    });
  }

  function commitWrite() {
    if (!card) {
      return;
    }
    const value = answerRef.current?.value ?? typed;
    if (grades[card.id] && (attempts[card.id] ?? "") === value) {
      if (index >= cards.length - 1) {
        dispatch({ type: "finish" });
        return;
      }
      show(index + 1);
      return;
    }
    const reading = readAnswer(value, card.answer);
    if ((reading === "accent" || reading === "typo" || reading === "partial") && nudge !== value) {
      setNudge(value);
      return;
    }
    recordWrite(reading === "match" ? "correct" : "missed", value);
  }

  function onAnswerKeyDown(event: KeyboardEvent<HTMLInputElement>) {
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
  }

  function onWriteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    commitWrite();
  }

  function grade(next: SessionGrade) {
    if (!card) {
      return;
    }
    const nextGrades = { ...grades, [card.id]: next };
    if (index === cards.length - 1) {
      speaking.stop();
      dispatch({ type: "replaceGrades", grades: nextGrades });
      dispatch({ type: "finish" });
      return;
    }
    show(index + 1, nextGrades);
  }

  function flip() {
    dispatch({ type: "flip" });
  }

  function onCardKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }
    event.preventDefault();
    flip();
  }

  const showTranslation = card.answer !== card.translation && card.prompt !== card.translation;
  const detailsVisible = mode === "normal" ? flipped : revealed;
  const showVisual = card.answerLanguage === "es" || detailsVisible;
  const gradeForCard = grades[card.id];
  const attempt = attempts[card.id];
  const showTyped = mode === "write" && revealed && typeof attempt === "string" && !answersMatch(attempt, card.answer);
  const showHeard = mode === "speak" && revealed && typeof attempt === "string" && !answersMatch(attempt, card.answer);
  const nudgeReading = nudge === null ? null : readAnswer(nudge, card.answer);
  const dirty = Boolean(gradeForCard) && typed !== (typeof attempt === "string" ? attempt : "");
  const submitLabel = !gradeForCard || dirty ? "Check" : index === cards.length - 1 ? "Summary" : "Next";
  const summaryAvailable = index === cards.length - 1 && !(mode === "write" && submitLabel === "Summary");

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-5">
      <Button type="button" variant="ghost" className="min-h-11 min-w-11 w-fit gap-2 px-2" onClick={onBack}>
        <AppIcon icon="lucide:arrow-left" />
        Back to setup
      </Button>
      <SessionProgress index={index} cards={cards} grades={grades} />
      {mode === "normal" ? (
        <FlashcardFace
          card={card}
          shown={flipped ? card.answer : card.prompt}
          reference={flipped ? card.prompt : null}
          note={null}
          showDetails={detailsVisible}
          showVisual={showVisual}
          mediaBaseUrl={mediaBaseUrl}
          showTranslation={showTranslation}
          grade={gradeForCard}
          onGrade={grade}
          onFlip={flip}
          onKeyDown={onCardKeyDown}
          turnedKey={flipped ? "back" : "front"}
        />
      ) : (
        <FlashcardFace
          card={card}
          shown={revealed ? card.answer : card.prompt}
          reference={revealed ? card.prompt : null}
          note={
            showTyped ? (
              <span className="text-base text-muted-foreground">You wrote {attempt}</span>
            ) : showHeard ? (
              <span className="text-base text-muted-foreground">You said {attempt}</span>
            ) : null
          }
          showDetails={detailsVisible}
          showVisual={showVisual}
          mediaBaseUrl={mediaBaseUrl}
          showTranslation={showTranslation}
          grade={gradeForCard}
          onGrade={(next) => {
            dispatch({ type: "replaceGrades", grades: { ...grades, [card.id]: next } });
          }}
        />
      )}
      {mode === "write" ? (
        <WriteAnswerForm
          value={typed}
          inputRef={answerRef}
          index={index}
          total={cards.length}
          showAccents={card.answerLanguage === "es"}
          accentsOpen={accentsOpen}
          submitLabel={submitLabel}
          enterKeyHint={submitLabel === "Next" ? "next" : "done"}
          onChange={setTyped}
          onSubmit={onWriteSubmit}
          onKeyDown={onAnswerKeyDown}
          onPrevious={() => {
            show(index - 1);
          }}
          onNext={() => {
            show(index + 1);
          }}
          onToggleAccents={() => {
            setAccentsOpen((current) => !current);
          }}
          onInsert={insertSymbol}
        />
      ) : mode === "speak" ? (
        <SpeakBar
          index={index}
          total={cards.length}
          mic={speaking.mic}
          listening={speaking.listening}
          level={speaking.level}
          micSettings={
            speaking.mic === "granted"
              ? {
                  microphones: speaking.microphones,
                  selectedDeviceId: speaking.selectedDeviceId,
                  activeMicLabel: speaking.activeMicLabel,
                  boost: speaking.boost,
                  spanishLocale: speaking.spanishLocale,
                  onDeviceId: speaking.setDeviceId,
                  onBoost: speaking.setBoost,
                  onSpanishLocale: speaking.setSpanishLocale,
                }
              : undefined
          }
          onPrevious={() => {
            show(index - 1);
          }}
          onNext={() => {
            show(index + 1);
          }}
          onListen={speaking.toggleListen}
        />
      ) : (
        <BrowseBar
          index={index}
          total={cards.length}
          onPrevious={() => {
            show(index - 1);
          }}
          onNext={() => {
            show(index + 1);
          }}
        />
      )}
      <SessionNotes
        mode={mode}
        nudgeReading={nudgeReading}
        listening={speaking.listening}
        processing={speaking.processing}
        hearing={speaking.hearing}
        speechNote={speaking.speechNote}
        advancing={speaking.advancing}
        mic={speaking.mic}
        showWriteAnswer={mode === "write" && !gradeForCard}
        showSpeakAnswer={mode === "speak" && !gradeForCard}
        summaryAvailable={summaryAvailable}
        onStay={speaking.clearAdvanceTimer}
        onShowWriteAnswer={() => {
          recordWrite("missed", null);
        }}
        onShowSpeakAnswer={speaking.revealMiss}
        onSummary={() => {
          speaking.stop();
          dispatch({ type: "finish" });
        }}
      />
    </div>
  );
}
