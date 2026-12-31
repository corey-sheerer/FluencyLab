import { useEffect, useRef, useState, type Dispatch } from "react";

import { answersMatch } from "@/domains/language/answerEvaluation";
import type { AudioInputDevice } from "@/domains/study/audioInput";
import type { SessionCard } from "@/domains/study/deckBuilder";
import type { FlashcardSessionAction } from "@/domains/study/flashcardSessionReducer";
import type { MicBoostLevel, MicPreferenceStore, MicPreferences, SpanishLocale } from "@/domains/study/micPreferences";
import { sharedMicPreferences } from "@/domains/study/micPreferences";
import type { MicAccess, SpeechListener, SpeechPassInfo } from "@/domains/study/speechTypes";
import { browserClock, type Clock, type Timer } from "@/domains/study/timer";

export const SPEAK_IDLE_MS = 10000;
export const SPEAK_ACTIVE_GRACE_MS = 3500;
export const SPEAK_MAX_MS = 20000;
export const SPEAK_READY_FALLBACK_MS = 400;
export const SPEAK_ADVANCE_MS = 1500;
export const QUIET_PEAK_THRESHOLD = 0.012;

const QUIET_MIC_NOTE = "Your microphone was very quiet. Check which mic is selected or turn on Mic boost.";
const NO_WORDS_NOTE = "I didn't hear any words. Try again.";
export const SESSION_EXPIRED_NOTE = "Session expired — sign in again to keep using voice recognition.";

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
  clock = browserClock,
  locale,
  onContinue,
  preferences = sharedMicPreferences(),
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
  clock?: Clock;
  locale?: string;
  onContinue: (fromIndex: number) => void;
  preferences?: MicPreferenceStore;
}) {
  const [listening, setListening] = useState(false);
  const [hearing, setHearing] = useState<string | null>(null);
  const [speechNote, setSpeechNote] = useState<string | null>(null);
  const [mic, setMic] = useState<MicAccess | "checking">("checking");
  const [advancing, setAdvancing] = useState(false);
  const [level, setLevel] = useState<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const [microphones, setMicrophones] = useState<readonly AudioInputDevice[]>([]);
  const [activeMicLabel, setActiveMicLabel] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<MicPreferences>(() => preferences.read());
  const speechRef = useRef<ReturnType<SpeechListener["listen"]> | null>(null);
  const indexRef = useRef(index);
  const cardsRef = useRef(cards);
  const prefsRef = useRef(prefs);
  const micChosen = useRef(false);
  const heardFinal = useRef(false);
  const speechNoteRef = useRef<string | null>(null);
  const listenTimerRef = useRef<number | null>(null);
  const readyTimerRef = useRef<number | null>(null);
  const maxTimerRef = useRef<number | null>(null);
  const refreshMicsRef = useRef<() => void>(() => undefined);
  const advanceTimerRef = useRef<number | null>(null);
  const listenRef = useRef<() => void>(() => undefined);
  const onContinueRef = useRef(onContinue);
  const listeningRef = useRef(false);
  const passRef = useRef(0);
  const lastHearingRef = useRef("");
  const peakRef = useRef(0);
  const sawLevelRef = useRef(false);

  useEffect(() => {
    indexRef.current = index;
    cardsRef.current = cards;
    onContinueRef.current = onContinue;
  }, [index, cards, onContinue]);

  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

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

  function clearReadyTimer() {
    if (readyTimerRef.current !== null) {
      timer.clear(readyTimerRef.current);
      readyTimerRef.current = null;
    }
  }

  function clearMaxTimer() {
    if (maxTimerRef.current !== null) {
      timer.clear(maxTimerRef.current);
      maxTimerRef.current = null;
    }
  }

  function clearAdvanceTimer() {
    if (advanceTimerRef.current !== null) {
      timer.clear(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setAdvancing(false);
  }

  function releaseEngine() {
    passRef.current += 1;
    const current = speechRef.current;
    speechRef.current = null;
    current?.stop();
    listeningRef.current = false;
    clearListenTimer();
    clearReadyTimer();
    clearMaxTimer();
    setProcessing(false);
  }

  function stop() {
    releaseEngine();
    clearAdvanceTimer();
    setListening(false);
    setHearing(null);
    setLevel(null);
    noteSpeech(null);
  }

  function pause() {
    releaseEngine();
    speech.release?.();
    setListening(false);
    setHearing(null);
    setLevel(null);
  }

  useEffect(() => {
    return () => {
      const current = speechRef.current;
      speechRef.current = null;
      current?.stop();
      listeningRef.current = false;
      if (listenTimerRef.current !== null) {
        timer.clear(listenTimerRef.current);
      }
      if (readyTimerRef.current !== null) {
        timer.clear(readyTimerRef.current);
      }
      if (maxTimerRef.current !== null) {
        timer.clear(maxTimerRef.current);
      }
      if (advanceTimerRef.current !== null) {
        timer.clear(advanceTimerRef.current);
      }
      speech.release?.();
    };
  }, [speech, timer]);

  useEffect(() => {
    if (!finished) {
      return;
    }
    const current = speechRef.current;
    speechRef.current = null;
    current?.stop();
    listeningRef.current = false;
    speech.release?.();
  }, [finished, speech]);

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

  useEffect(() => {
    if (!enabled || mic !== "granted") {
      return;
    }
    let live = true;
    let generation = 0;
    const refresh = () => {
      const request = ++generation;
      void speech.listMicrophones?.().then((devices) => {
        if (live && request === generation) {
          setMicrophones(devices);
        }
      });
    };
    refreshMicsRef.current = refresh;
    refresh();
    const stopWatch = speech.watchDevices?.(refresh);
    return () => {
      live = false;
      refreshMicsRef.current = () => undefined;
      stopWatch?.();
    };
  }, [enabled, mic, speech]);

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

  function commitPrefs(next: MicPreferences, restart: boolean) {
    prefsRef.current = next;
    preferences.write(next);
    setPrefs(next);
    if (restart && listeningRef.current) {
      listenRef.current();
    }
  }

  function setDeviceId(deviceId: string | null) {
    commitPrefs({ ...prefsRef.current, deviceId }, true);
  }

  function setBoost(boost: MicBoostLevel) {
    commitPrefs({ ...prefsRef.current, boost }, true);
  }

  function setSpanishLocale(spanishLocale: SpanishLocale) {
    const spanishPass = card?.answerLanguage === "es" && !locale?.trim();
    commitPrefs({ ...prefsRef.current, spanishLocale }, spanishPass);
  }

  function listen() {
    if (!card || mic !== "granted") {
      return;
    }
    releaseEngine();
    clearAdvanceTimer();
    const pass = passRef.current;
    const cardId = card.id;
    const expected = card.answer;
    const fromIndex = indexRef.current;
    const chosen = prefsRef.current;
    let phase: "idle" | "active" = "idle";
    let maxArmed = false;
    heardFinal.current = false;
    lastHearingRef.current = "";
    peakRef.current = 0;
    sawLevelRef.current = false;
    listeningRef.current = true;
    setListening(true);
    setHearing(null);
    setLevel(null);
    noteSpeech(null);

    function live() {
      return passRef.current === pass && cardsRef.current[indexRef.current]?.id === cardId;
    }

    function peakOf(info?: SpeechPassInfo): number | undefined {
      if (info && Number.isFinite(info.peakLevel)) {
        return info.peakLevel;
      }
      if (sawLevelRef.current) {
        return peakRef.current;
      }
      return undefined;
    }

    function grade(transcript: string, alternatives?: readonly string[]) {
      if (!live() || heardFinal.current) {
        return;
      }
      heardFinal.current = true;
      releaseEngine();
      setListening(false);
      setHearing(null);
      setLevel(null);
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
        now: clock.now(),
      });
      if (matched) {
        scheduleAdvance(cardId, fromIndex);
      }
    }

    function closePass(info?: SpeechPassInfo) {
      if (!live() || heardFinal.current) {
        return;
      }
      const interim = lastHearingRef.current.trim();
      if (interim) {
        grade(interim);
        return;
      }
      heardFinal.current = true;
      releaseEngine();
      setListening(false);
      setHearing(null);
      setLevel(null);
      if (speechNoteRef.current !== null) {
        return;
      }
      const peak = peakOf(info);
      noteSpeech(peak !== undefined && peak < QUIET_PEAK_THRESHOLD ? QUIET_MIC_NOTE : NO_WORDS_NOTE);
    }

    function arm(delay: number) {
      clearListenTimer();
      listenTimerRef.current = timer.set(() => {
        listenTimerRef.current = null;
        if (indexRef.current !== fromIndex) {
          return;
        }
        closePass();
      }, delay);
    }

    function armMax() {
      if (maxArmed || !live() || heardFinal.current) {
        return;
      }
      maxArmed = true;
      maxTimerRef.current = timer.set(() => {
        maxTimerRef.current = null;
        if (indexRef.current !== fromIndex) {
          return;
        }
        closePass();
      }, SPEAK_MAX_MS);
    }

    function noteActivity() {
      if (!live() || heardFinal.current) {
        return;
      }
      phase = "active";
      clearReadyTimer();
      armMax();
      arm(SPEAK_ACTIVE_GRACE_MS);
    }

    function beginIdle() {
      if (!live() || heardFinal.current || phase === "active") {
        return;
      }
      phase = "idle";
      armMax();
      arm(SPEAK_IDLE_MS);
    }

    readyTimerRef.current = timer.set(() => {
      readyTimerRef.current = null;
      beginIdle();
    }, SPEAK_READY_FALLBACK_MS);

    speechRef.current = speech.listen(
      card.answerLanguage,
      {
        onReady() {
          if (!live()) {
            return;
          }
          setProcessing(false);
          clearReadyTimer();
          beginIdle();
        },
        onBusy() {
          if (!live() || heardFinal.current) {
            return;
          }
          phase = "active";
          clearReadyTimer();
          clearListenTimer();
          clearMaxTimer();
        },
        onProcessing() {
          if (!live() || heardFinal.current) {
            return;
          }
          clearReadyTimer();
          clearListenTimer();
          clearMaxTimer();
          setProcessing(true);
        },
        onLevel(next) {
          if (!live()) {
            return;
          }
          setLevel(next);
          sawLevelRef.current = true;
          if (next > peakRef.current) {
            peakRef.current = next;
          }
        },
        onDeviceResolved(label, fellBack) {
          if (!live()) {
            return;
          }
          setActiveMicLabel(label);
          refreshMicsRef.current();
          if (fellBack && prefsRef.current.deviceId !== null) {
            const next = { ...prefsRef.current, deviceId: null };
            prefsRef.current = next;
            preferences.write(next);
            setPrefs(next);
          }
        },
        onHearing(transcript) {
          if (!live()) {
            return;
          }
          setProcessing(false);
          const trimmed = transcript.trim();
          if (!trimmed) {
            return;
          }
          lastHearingRef.current = trimmed;
          setHearing(trimmed);
          if (answersMatch(trimmed, expected)) {
            grade(trimmed);
            return;
          }
          noteActivity();
        },
        onResult(transcript, alternatives) {
          grade(transcript, alternatives);
        },
        onUnavailable() {
          if (!live()) {
            return;
          }
          releaseEngine();
          setListening(false);
          setLevel(null);
          setMic("unavailable");
        },
        onDenied() {
          if (!live()) {
            return;
          }
          releaseEngine();
          setListening(false);
          setLevel(null);
          setMic("denied");
        },
        onSilent(info) {
          closePass(info);
        },
        onService(found) {
          if (!live()) {
            return;
          }
          releaseEngine();
          setListening(false);
          setLevel(null);
          const names = found.length > 0 ? ` Microphones: ${found.join(", ")}.` : "";
          noteSpeech(`The microphone opened, then speech recognition failed before any words came back.${names}`);
        },
        onSessionExpired() {
          if (!live()) {
            return;
          }
          releaseEngine();
          setListening(false);
          setLevel(null);
          noteSpeech(SESSION_EXPIRED_NOTE);
        },
        onEnd(info) {
          closePass(info);
        },
      },
      {
        locale: locale?.trim() || (card.answerLanguage === "es" ? chosen.spanishLocale : undefined),
        deviceId: chosen.deviceId,
        boost: chosen.boost,
        hints: phraseHints(expected),
      },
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
    dispatch({ type: "record", cardId: card.id, grade: "missed", attempt: null, reveal: true, now: clock.now() });
  }

  return {
    listening,
    processing,
    hearing,
    speechNote,
    mic,
    advancing,
    level,
    microphones,
    selectedDeviceId: prefs.deviceId,
    activeMicLabel,
    boost: prefs.boost,
    spanishLocale: prefs.spanishLocale,
    setDeviceId,
    setBoost,
    setSpanishLocale,
    stop,
    toggleListen,
    revealMiss,
    clearAdvanceTimer,
  };
}

export function phraseHints(answer: string): string[] {
  return answer
    .split(/\s*(?:\/|\bor\b)\s*/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .slice(0, 10);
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
