import { useCallback, useEffect, useReducer, useRef, type Dispatch } from "react";

import type { SessionCard } from "@/domains/study/deckBuilder";
import type { FlashcardSessionAction } from "@/domains/study/flashcardSessionReducer";
import type { MicBoostLevel, MicPreferenceStore, SpanishLocale } from "@/domains/study/micPreferences";
import { sharedMicPreferences } from "@/domains/study/micPreferences";
import {
  SPEAK_ACTIVE_GRACE_MS,
  SPEAK_ADVANCE_MS,
  SPEAK_IDLE_MS,
  SPEAK_MAX_MS,
  SPEAK_READY_FALLBACK_MS,
  createSpeakPassRunner,
} from "@/domains/study/speakPassRunner";
import {
  QUIET_PEAK_THRESHOLD,
  SESSION_EXPIRED_NOTE,
  initialSpeakRecognitionState,
  phraseHints,
  speakRecognitionReducer,
} from "@/domains/study/speakRecognitionReducer";
import type { SpeechListener } from "@/domains/study/speechTypes";
import { browserClock, type Clock, type Timer } from "@/domains/study/timer";
import { useMicDevices } from "@/domains/study/useMicDevices";

export {
  QUIET_PEAK_THRESHOLD,
  SESSION_EXPIRED_NOTE,
  SPEAK_ACTIVE_GRACE_MS,
  SPEAK_ADVANCE_MS,
  SPEAK_IDLE_MS,
  SPEAK_MAX_MS,
  SPEAK_READY_FALLBACK_MS,
  phraseHints,
};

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
  const [state, dispatchPass] = useReducer(speakRecognitionReducer, initialSpeakRecognitionState);
  const {
    mic,
    microphones,
    activeMicLabel,
    prefs,
    getPrefs,
    allowMic,
    handleDeviceResolved,
    markUnavailable,
    markDenied,
    updateDeviceId,
    updateBoost,
    updateSpanishLocale,
  } = useMicDevices({ enabled, speech, preferences });

  const indexRef = useRef(index);
  const cardsRef = useRef(cards);
  const onContinueRef = useRef(onContinue);
  const autoStartKeyRef = useRef<string | null>(null);
  const runnerRef = useRef<ReturnType<typeof createSpeakPassRunner> | null>(null);

  useEffect(() => {
    indexRef.current = index;
    cardsRef.current = cards;
    onContinueRef.current = onContinue;
  }, [index, cards, onContinue]);

  useEffect(() => {
    const runner = createSpeakPassRunner({
      speech,
      timer,
      clock,
      dispatchPass,
      dispatchSession: dispatch,
      isCardActive: (fromIndex, cardId) =>
        indexRef.current === fromIndex && cardsRef.current[fromIndex]?.id === cardId,
      onContinue: (fromIndex) => {
        onContinueRef.current(fromIndex);
      },
      onDeviceResolved: handleDeviceResolved,
      onUnavailable: markUnavailable,
      onDenied: markDenied,
    });
    runnerRef.current = runner;
    return () => {
      runner.dispose();
      runnerRef.current = null;
    };
  }, [speech, timer, clock, dispatch, handleDeviceResolved, markUnavailable, markDenied]);

  useEffect(() => {
    if (!finished) {
      return;
    }
    runnerRef.current?.finish();
  }, [finished]);

  const startPass = useCallback(() => {
    const fromIndex = indexRef.current;
    const currentCard = cardsRef.current[fromIndex];
    if (!currentCard || mic !== "granted") {
      return;
    }
    runnerRef.current?.start({
      card: currentCard,
      fromIndex,
      prefs: getPrefs(),
      locale,
    });
  }, [mic, getPrefs, locale]);

  useEffect(() => {
    if (!enabled || mic !== "granted" || finished || !card || correct) {
      autoStartKeyRef.current = null;
      return;
    }
    const key = `${index}:${card.id}`;
    if (autoStartKeyRef.current === key) {
      return;
    }
    autoStartKeyRef.current = key;
    startPass();
  }, [enabled, mic, index, card, finished, correct, startPass]);

  const stop = useCallback(() => {
    runnerRef.current?.stop();
  }, []);

  const clearAdvanceTimer = useCallback(() => {
    runnerRef.current?.clearAdvanceTimer();
  }, []);

  const setDeviceId = useCallback(
    (deviceId: string | null) => {
      updateDeviceId(deviceId);
      if (runnerRef.current?.isListening()) {
        startPass();
      }
    },
    [updateDeviceId, startPass],
  );

  const setBoost = useCallback(
    (boost: MicBoostLevel) => {
      updateBoost(boost);
      if (runnerRef.current?.isListening()) {
        startPass();
      }
    },
    [updateBoost, startPass],
  );

  const setSpanishLocale = useCallback(
    (spanishLocale: SpanishLocale) => {
      updateSpanishLocale(spanishLocale);
      const currentCard = cardsRef.current[indexRef.current];
      const spanishPass = currentCard?.answerLanguage === "es" && !locale?.trim();
      if (spanishPass && runnerRef.current?.isListening()) {
        startPass();
      }
    },
    [updateSpanishLocale, locale, startPass],
  );

  const toggleListen = useCallback(() => {
    if (runnerRef.current?.isListening()) {
      runnerRef.current.pause();
      return;
    }
    if (mic === "granted") {
      startPass();
      return;
    }
    allowMic();
  }, [mic, startPass, allowMic]);

  const revealMiss = useCallback(() => {
    const currentCard = cardsRef.current[indexRef.current];
    if (!currentCard) {
      return;
    }
    runnerRef.current?.stop();
    dispatch({
      type: "record",
      cardId: currentCard.id,
      grade: "missed",
      attempt: null,
      reveal: true,
      now: clock.now(),
    });
  }, [dispatch, clock]);

  return {
    listening: state.listening,
    processing: state.processing,
    hearing: state.hearing,
    speechNote: state.speechNote,
    mic,
    advancing: state.advancing,
    level: state.level,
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
