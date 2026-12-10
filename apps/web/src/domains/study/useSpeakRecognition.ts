import { useEffect, useRef, useState, type Dispatch } from "react";

import { answersMatch } from "@/domains/language/answerEvaluation";
import type { SessionCard } from "@/domains/study/deckBuilder";
import type { FlashcardSessionAction } from "@/domains/study/flashcardSessionReducer";
import type { MicAccess, SpeechListener } from "@/domains/study/speech";
import type { Timer } from "@/domains/study/timer";

const SPEAK_LISTEN_MS = 8000;
const SPEAK_ADVANCE_MS = 1500;

export function useSpeakRecognition({
  enabled,
  cards,
  index,
  card,
  correct,
  finished,
  dispatch,
  speech,
  timer,
  locale,
  onContinue,
}: {
  enabled: boolean;
  cards: readonly SessionCard[];
  index: number;
  card: SessionCard | undefined;
  correct: boolean;
  finished: boolean;
  dispatch: Dispatch<FlashcardSessionAction>;
  speech: SpeechListener;
  timer: Timer;
  locale?: string;
  onContinue: (fromIndex: number) => void;
}) {
  const [listening, setListening] = useState(false);
  const [hearing, setHearing] = useState<string | null>(null);
  const [speechNote, setSpeechNote] = useState<string | null>(null);
  const [mic, setMic] = useState<MicAccess | "checking">("checking");
  const [advancing, setAdvancing] = useState(false);
  const speechRef = useRef<ReturnType<SpeechListener["listen"]> | null>(null);
  const indexRef = useRef(index);
  const cardsRef = useRef(cards);
  const micChosen = useRef(false);
  const heardFinal = useRef(false);
  const speechNoteRef = useRef<string | null>(null);
  const listenTimerRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const listenRef = useRef<() => void>(() => undefined);
  const onContinueRef = useRef(onContinue);

  useEffect(() => {
    indexRef.current = index;
    cardsRef.current = cards;
    onContinueRef.current = onContinue;
  }, [index, cards, onContinue]);

  function noteSpeech(note: string | null) {
    speechNoteRef.current = note;
    setSpeechNote(note);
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
    setAdvancing(false);
  }

  function stop() {
    speechRef.current?.stop();
    clearListenTimer();
    clearAdvanceTimer();
    setListening(false);
    setHearing(null);
    noteSpeech(null);
  }

  function pause() {
    speechRef.current?.stop();
    clearListenTimer();
    setListening(false);
    setHearing(null);
  }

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
    if (!enabled) {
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
  }, [enabled, speech]);

  function scheduleAdvance(cardId: string, fromIndex: number) {
    clearAdvanceTimer();
    setAdvancing(true);
    advanceTimerRef.current = timer.set(() => {
      advanceTimerRef.current = null;
      setAdvancing(false);
      const current = cardsRef.current[fromIndex];
      if (indexRef.current !== fromIndex || current?.id !== cardId) {
        return;
      }
      onContinueRef.current(fromIndex);
    }, SPEAK_ADVANCE_MS);
  }

  function listen() {
    if (!card || mic !== "granted") {
      return;
    }
    speechRef.current?.stop();
    clearListenTimer();
    clearAdvanceTimer();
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
    speechRef.current = speech.listen(
      card.answerLanguage,
      {
        onHearing(transcript) {
          if (cardsRef.current[indexRef.current]?.id === cardId) {
            setHearing(transcript);
          }
        },
        onResult(transcript, alternatives) {
          heardFinal.current = true;
          clearListenTimer();
          speechRef.current?.stop();
          setListening(false);
          setHearing(null);
          noteSpeech(null);
          const options = uniqueTranscripts(transcript, alternatives);
          const heard = options.find((option) => answersMatch(option, expected)) ?? transcript;
          const matched = options.some((option) => answersMatch(option, expected));
          dispatch({
            type: "record",
            cardId,
            grade: matched ? "correct" : "missed",
            attempt: heard,
            reveal: cardsRef.current[indexRef.current]?.id === cardId,
          });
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
      },
      locale,
    );
  }

  useEffect(() => {
    listenRef.current = listen;
  });

  useEffect(() => {
    if (!enabled || mic !== "granted" || finished || !card || correct) {
      return;
    }
    listenRef.current();
  }, [enabled, mic, index, finished, correct, card]);

  function allowMic() {
    micChosen.current = true;
    void speech.requestMicrophone().then((state) => {
      setMic(state);
    });
  }

  function toggleListen() {
    if (listening) {
      pause();
      return;
    }
    if (mic === "granted") {
      listen();
      return;
    }
    allowMic();
  }

  function revealMiss() {
    if (!card) {
      return;
    }
    stop();
    dispatch({ type: "record", cardId: card.id, grade: "missed", attempt: null, reveal: true });
  }

  return { listening, hearing, speechNote, mic, advancing, stop, toggleListen, revealMiss, clearAdvanceTimer };
}

function uniqueTranscripts(transcript: string, alternatives: readonly string[] | undefined): string[] {
  const options = [transcript, ...(alternatives ?? [])];
  const unique: string[] = [];
  for (const option of options) {
    const trimmed = option.trim();
    if (trimmed && !unique.includes(trimmed)) {
      unique.push(trimmed);
    }
  }
  return unique;
}
