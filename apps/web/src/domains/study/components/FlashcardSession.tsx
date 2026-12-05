import { useEffect, useReducer, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { FlashcardFace, ListeningBars, SessionSummary } from "@/domains/study/components/FlashcardFace";
import { answersMatch, readAnswer } from "@/domains/language/answerEvaluation";
import type { FlashcardMode, SessionCard } from "@/domains/study/deckBuilder";
import {
  flashcardSessionReducer,
  initialFlashcardSession,
  type GradeMap,
  type SessionGrade,
} from "@/domains/study/flashcardSessionReducer";
import { browserSpeech, type MicAccess, type SpeechListenSession, type SpeechListener } from "@/domains/study/speech";
import { browserTimer, type Timer } from "@/domains/study/timer";

interface FlashcardSessionProps {
  cards: readonly SessionCard[];
  mode: FlashcardMode;
  onBack: () => void;
  speech?: SpeechListener;
  timer?: Timer;
}

const ACCENT_KEYS = ["á", "é", "í", "ó", "ú", "ü", "ñ", "¿", "¡", "Á", "É", "Í", "Ó", "Ú", "Ü", "Ñ"] as const;
const SPEAK_LISTEN_MS = 8000;
const SPEAK_ADVANCE_MS = 700;

const SHIFT_ACCENTS: Readonly<Record<string, string>> = {
  a: "á",
  e: "é",
  i: "í",
  o: "ó",
  u: "ú",
  n: "ñ",
};

export function FlashcardSession({ cards, mode, onBack, speech = browserSpeech, timer = browserTimer }: FlashcardSessionProps) {
  const [session, dispatch] = useReducer(flashcardSessionReducer, initialFlashcardSession);
  const { index, grades, attempts, flipped, revealed, finished } = session;
  const [typed, setTyped] = useState("");
  const [listening, setListening] = useState(false);
  const [hearing, setHearing] = useState<string | null>(null);
  const [speechNote, setSpeechNote] = useState<string | null>(null);
  const [mic, setMic] = useState<MicAccess | "checking">("checking");
  const [accentsOpen, setAccentsOpen] = useState(false);
  const [nudge, setNudge] = useState<string | null>(null);
  const speechRef = useRef<SpeechListenSession | null>(null);
  const answerRef = useRef<HTMLInputElement>(null);
  const indexRef = useRef(0);
  const micChosen = useRef(false);
  const heardFinal = useRef(false);
  const speechNoteRef = useRef<string | null>(null);
  const listenTimerRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const listenRef = useRef<() => void>(() => undefined);
  const card = cards[index];
  const currentCorrect = card !== undefined && grades[card.id] === "correct";

  useEffect(() => {
    return () => {
      speechRef.current?.stop();
      if (listenTimerRef.current !== null) {
        timer.clear(listenTimerRef.current);
      }
      if (advanceTimerRef.current !== null) {
        timer.clear(advanceTimerRef.current);
      }
    };
  }, [timer]);

  useEffect(() => {
    if (mode !== "speak") {
      return;
    }
    let live = true;
    void speech.microphoneState().then((state) => {
      if (live && !micChosen.current) {
        setMic(state);
      }
    });
    return () => {
      live = false;
    };
  }, [mode, speech]);

  useEffect(() => {
    if (mode !== "speak" || mic !== "granted" || finished) {
      return;
    }
    if (!card || currentCorrect) {
      return;
    }
    listenRef.current();
  }, [mode, mic, index, finished, currentCorrect, card]);

  if (finished) {
    return <SessionSummary cards={cards} grades={grades} onBack={onBack} />;
  }

  if (!card) {
    return null;
  }

  function clearListenTimer() {
    if (listenTimerRef.current !== null) {
      timer.clear(listenTimerRef.current);
      listenTimerRef.current = null;
    }
  }

  function clearAdvanceTimer() {
    if (advanceTimerRef.current !== null) {
      timer.clear(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }

  function show(nextIndex: number, nextGrades?: GradeMap) {
    speechRef.current?.stop();
    clearListenTimer();
    clearAdvanceTimer();
    indexRef.current = nextIndex;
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
    setListening(false);
    setHearing(null);
    noteSpeech(null);
    if (mode === "write" || mode === "speak") {
      if (mode === "write") {
        setTyped(typeof stored === "string" ? stored : "");
      } else {
        setTyped("");
      }
      setNudge(null);
      return;
    }
    setTyped("");
    setNudge(null);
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
    if (event.key === "Enter" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      commitWrite();
      return;
    }
    if (!event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const accent = SHIFT_ACCENTS[event.key.toLowerCase()];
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
    speechRef.current?.stop();
    const nextGrades = { ...grades, [card.id]: next };
    if (index === cards.length - 1) {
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

  async function allowMic() {
    micChosen.current = true;
    setMic(await speech.requestMicrophone());
  }

  function recordSpeak(next: SessionGrade, transcript: string | null, cardId: string) {
    dispatch({
      type: "record",
      cardId,
      grade: next,
      attempt: transcript,
      reveal: cards[indexRef.current]?.id === cardId,
    });
  }

  function noteSpeech(note: string | null) {
    speechNoteRef.current = note;
    setSpeechNote(note);
  }

  function scheduleAdvance(cardId: string, fromIndex: number) {
    clearAdvanceTimer();
    advanceTimerRef.current = timer.set(() => {
      advanceTimerRef.current = null;
      if (indexRef.current !== fromIndex || cards[fromIndex]?.id !== cardId) {
        return;
      }
      if (fromIndex >= cards.length - 1) {
        dispatch({ type: "finish" });
        return;
      }
      show(fromIndex + 1);
    }, SPEAK_ADVANCE_MS);
  }

  function listen() {
    if (!card || mic !== "granted") {
      return;
    }
    speechRef.current?.stop();
    clearListenTimer();
    heardFinal.current = false;
    setListening(true);
    setHearing(null);
    noteSpeech(null);
    const cardId = card.id;
    const expected = card.answer;
    const fromIndex = indexRef.current;
    listenTimerRef.current = timer.set(() => {
      listenTimerRef.current = null;
      if (heardFinal.current || indexRef.current !== fromIndex) {
        return;
      }
      speechRef.current?.stop();
      setListening(false);
      if (speechNoteRef.current === null) {
        noteSpeech("I didn't hear any words. Try again.");
      }
    }, SPEAK_LISTEN_MS);
    speechRef.current = speech.listen(card.answerLanguage, {
      onHearing(transcript) {
        if (cards[indexRef.current]?.id === cardId) {
          setHearing(transcript);
        }
      },
      onResult(transcript) {
        heardFinal.current = true;
        clearListenTimer();
        speechRef.current?.stop();
        setListening(false);
        setHearing(null);
        noteSpeech(null);
        const matched = answersMatch(transcript, expected);
        recordSpeak(matched ? "correct" : "missed", transcript, cardId);
        if (matched) {
          scheduleAdvance(cardId, fromIndex);
        }
      },
      onUnavailable() {
        setListening(false);
        setMic("unavailable");
      },
      onDenied() {
        setListening(false);
        setMic("denied");
      },
      onSilent() {
        setListening(false);
        noteSpeech("I didn't hear any words. Try again.");
      },
      onService(microphones) {
        setListening(false);
        const found = microphones.length > 0 ? ` Microphones: ${microphones.join(", ")}.` : "";
        noteSpeech(`The microphone opened, then speech recognition failed before any words came back.${found}`);
      },
      onEnd() {
        clearListenTimer();
        setListening(false);
        if (!heardFinal.current && speechNoteRef.current === null) {
          noteSpeech("I didn't hear any words. Try again.");
        }
      },
    });
  }

  listenRef.current = listen;

  const showTranslation = card.answer !== card.translation;
  const gradeForCard = grades[card.id];
  const attempt = attempts[card.id];
  const showTyped = mode === "write" && revealed && typeof attempt === "string" && !answersMatch(attempt, card.answer);
  const showHeard = mode === "speak" && revealed && typeof attempt === "string" && !answersMatch(attempt, card.answer);
  const nudgeReading = nudge === null ? null : readAnswer(nudge, card.answer);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5 px-4 py-5">
      <Button type="button" variant="ghost" className="min-h-11 min-w-11 w-fit gap-2 px-2" onClick={onBack}>
        <AppIcon icon="lucide:arrow-left" />
        Back to setup
      </Button>

      <p className="text-sm text-muted-foreground">
        {index + 1} of {cards.length}
      </p>

      {mode === "normal" ? (
        <FlashcardFace
          card={card}
          shown={flipped ? card.answer : card.prompt}
          note={null}
          showDetails={flipped}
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
          note={
            showTyped ? (
              <span className="text-base text-muted-foreground">You wrote {attempt}</span>
            ) : showHeard ? (
              <span className="text-base text-muted-foreground">You said {attempt}</span>
            ) : null
          }
          showDetails={revealed}
          showTranslation={showTranslation}
          grade={gradeForCard}
          onGrade={(next) => {
            dispatch({ type: "replaceGrades", grades: { ...grades, [card.id]: next } });
          }}
        />
      )}


      {mode === "write" ? (
        <form className="flex items-center gap-2" onSubmit={onWriteSubmit}>
          <Button
            type="button"
            variant="outline"
            className="size-11 shrink-0 p-0"
            aria-label="Previous"
            disabled={index === 0}
            onClick={() => {
              show(index - 1);
            }}
          >
            <AppIcon icon="lucide:arrow-left" />
          </Button>
          <label htmlFor="flashcard-answer" className="sr-only">
            Answer
          </label>
          <input
            ref={answerRef}
            id="flashcard-answer"
            value={typed}
            autoComplete="off"
            autoCapitalize="none"
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            onChange={(event) => {
              setTyped(event.target.value);
            }}
            onKeyDown={onAnswerKeyDown}
          />
          <Button
            type="button"
            variant="outline"
            className="h-11 min-h-11 min-w-11 shrink-0 px-3"
            aria-pressed={accentsOpen}
            aria-expanded={accentsOpen}
            onClick={() => {
              setAccentsOpen((current) => !current);
            }}
          >
            <span aria-hidden="true">áéí</span>
            <span className="sr-only">{accentsOpen ? "Hide accents" : "Show accents"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="size-11 shrink-0 p-0"
            aria-label="Next"
            disabled={index === cards.length - 1}
            onClick={() => {
              show(index + 1);
            }}
          >
            <AppIcon icon="lucide:arrow-right" />
          </Button>
        </form>
      ) : mode === "speak" ? (
        <div className="mx-auto flex w-full max-w-xl flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 min-w-11 px-4"
            disabled={index === 0}
            onClick={() => {
              show(index - 1);
            }}
          >
            Previous
          </Button>
          {mic === "unavailable" || mic === "checking" ? null : (
            <Button
              type="button"
              className="min-h-11 min-w-11 px-4"
              onClick={() => {
                if (mic === "granted") {
                  listen();
                  return;
                }
                void allowMic();
              }}
            >
              {listening ? <ListeningBars /> : null}
              {listening ? "Listening…" : mic === "granted" ? "Listen" : "Allow using mic"}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-11 min-w-11 px-4"
            disabled={index === cards.length - 1}
            onClick={() => {
              show(index + 1);
            }}
          >
            Next
          </Button>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-xl flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 min-w-11 px-4"
            disabled={index === 0}
            onClick={() => {
              show(index - 1);
            }}
          >
            Previous
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 min-w-11 px-4"
            disabled={index === cards.length - 1}
            onClick={() => {
              show(index + 1);
            }}
          >
            Next
          </Button>
        </div>
      )}
      {mode === "write" && nudgeReading === "accent" ? (
        <p className="text-sm text-foreground" role="status">
          Close. Check the accents.
        </p>
      ) : null}
      {mode === "write" && nudgeReading === "typo" ? (
        <p className="text-sm text-foreground" role="status">
          Close. That looks like a typing error.
        </p>
      ) : null}
      {mode === "write" && nudgeReading === "partial" ? (
        <p className="text-sm text-foreground" role="status">
          Close. There is more to this answer.
        </p>
      ) : null}
      {mode === "speak" && listening ? (
        <p className="text-sm text-foreground" role="status">
          {hearing ? `Hearing “${hearing}”` : "Listening… words will appear here."}
        </p>
      ) : null}
      {mode === "speak" && !listening && speechNote ? (
        <p className="text-sm text-foreground" role="status">
          {speechNote}
        </p>
      ) : null}
      {mode === "speak" && mic === "unknown" ? (
        <p className="text-sm text-muted-foreground" role="status">
          This uses the microphone on this device.
        </p>
      ) : null}
      {mode === "speak" && mic === "denied" ? (
        <p className="text-sm text-foreground" role="status">
          The microphone is blocked. Allow using mic in the browser to try again.
        </p>
      ) : null}
      {mode === "speak" && mic === "unavailable" ? (
        <p className="text-sm text-foreground" role="status">
          Listening is unavailable in this browser.
        </p>
      ) : null}
      {mode === "write" && !gradeForCard ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-11 self-start px-4"
          onClick={() => {
            recordWrite("missed", null);
          }}
        >
          Show answer
        </Button>
      ) : null}
      {mode === "speak" && !gradeForCard ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-11 self-start px-4"
          onClick={() => {
            recordSpeak("missed", null, card.id);
          }}
        >
          Show answer
        </Button>
      ) : null}
      {(mode === "write" || mode === "speak") && index === cards.length - 1 ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-11 self-start px-4"
          onClick={() => {
            dispatch({ type: "finish" });
          }}
        >
          Summary
        </Button>
      ) : null}
      {mode === "write" && accentsOpen ? (
        <div className="flex flex-wrap gap-2">
          {ACCENT_KEYS.map((symbol) => (
            <button
              key={symbol}
              type="button"
              className="min-h-11 min-w-11 rounded-lg border border-border bg-card px-2 text-base text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => {
                insertSymbol(symbol);
              }}
            >
              {symbol}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

