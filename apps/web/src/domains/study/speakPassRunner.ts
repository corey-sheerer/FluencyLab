import { answersMatch } from "@/domains/language/answerEvaluation";
import type { SessionCard } from "@/domains/study/deckBuilder";
import type { FlashcardSessionAction } from "@/domains/study/flashcardSessionReducer";
import type { MicPreferences } from "@/domains/study/micPreferences";
import {
  phraseHints,
  type SpeakRecognitionAction,
  uniqueTranscripts,
} from "@/domains/study/speakRecognitionReducer";
import type { SpeechListenSession, SpeechListener, SpeechPassInfo } from "@/domains/study/speechTypes";
import type { Clock, Timer } from "@/domains/study/timer";

export const SPEAK_IDLE_MS = 10000;
export const SPEAK_ACTIVE_GRACE_MS = 3500;
export const SPEAK_MAX_MS = 20000;
export const SPEAK_READY_FALLBACK_MS = 400;
export const SPEAK_ADVANCE_MS = 1500;

interface PassRuntime {
  passId: number;
  heardFinal: boolean;
  lastHearing: string;
  peakLevel: number;
  sawLevel: boolean;
  session: SpeechListenSession | null;
  listening: boolean;
  listenTimer: number | null;
  readyTimer: number | null;
  maxTimer: number | null;
  advanceTimer: number | null;
}

export interface SpeakPassRunnerDeps {
  speech: SpeechListener;
  timer: Timer;
  clock: Clock;
  dispatchPass: (action: SpeakRecognitionAction) => void;
  dispatchSession: (action: FlashcardSessionAction) => void;
  isCardActive: (fromIndex: number, cardId: string) => boolean;
  onContinue: (fromIndex: number) => void;
  onDeviceResolved: (label: string | null, fellBack: boolean) => void;
  onUnavailable: () => void;
  onDenied: () => void;
}

export interface SpeakPassStartParams {
  card: SessionCard;
  fromIndex: number;
  prefs: MicPreferences;
  locale?: string;
}

function clearHandle(timer: Timer, handle: number | null): null {
  if (handle !== null) {
    timer.clear(handle);
  }
  return null;
}

/**
 * Coordinates a single imperative speech recognition pass, its idle/grace/max/advance timers,
 * and pass-id cancellation guards without React or DOM dependencies.
 */
export function createSpeakPassRunner({
  speech,
  timer,
  clock,
  dispatchPass,
  dispatchSession,
  isCardActive,
  onContinue,
  onDeviceResolved,
  onUnavailable,
  onDenied,
}: SpeakPassRunnerDeps) {
  const rt: PassRuntime = {
    passId: 0,
    heardFinal: false,
    lastHearing: "",
    peakLevel: 0,
    sawLevel: false,
    session: null,
    listening: false,
    listenTimer: null,
    readyTimer: null,
    maxTimer: null,
    advanceTimer: null,
  };

  function releaseEngine() {
    rt.passId += 1;
    const current = rt.session;
    rt.session = null;
    current?.stop();
    rt.listening = false;
    rt.listenTimer = clearHandle(timer, rt.listenTimer);
    rt.readyTimer = clearHandle(timer, rt.readyTimer);
    rt.maxTimer = clearHandle(timer, rt.maxTimer);
  }

  function clearAllTimersAndRelease() {
    releaseEngine();
    rt.advanceTimer = clearHandle(timer, rt.advanceTimer);
    speech.release?.();
  }

  function clearAdvanceTimer() {
    rt.advanceTimer = clearHandle(timer, rt.advanceTimer);
    dispatchPass({ type: "clearAdvancing" });
  }

  function stop() {
    releaseEngine();
    rt.advanceTimer = clearHandle(timer, rt.advanceTimer);
    dispatchPass({ type: "stop" });
  }

  function pause() {
    releaseEngine();
    speech.release?.();
    dispatchPass({ type: "pause" });
  }

  function start({ card, fromIndex, prefs, locale }: SpeakPassStartParams) {
    releaseEngine();
    rt.advanceTimer = clearHandle(timer, rt.advanceTimer);
    const pass = rt.passId;
    const cardId = card.id;
    const expected = card.answer;
    let phase: "idle" | "active" = "idle";
    let maxArmed = false;

    rt.heardFinal = false;
    rt.lastHearing = "";
    rt.peakLevel = 0;
    rt.sawLevel = false;
    rt.listening = true;
    dispatchPass({ type: "startPass" });

    function live() {
      return rt.passId === pass && isCardActive(fromIndex, cardId);
    }

    function peakOf(info?: SpeechPassInfo): number | undefined {
      if (info && Number.isFinite(info.peakLevel)) {
        return info.peakLevel;
      }
      if (rt.sawLevel) {
        return rt.peakLevel;
      }
      return undefined;
    }

    function scheduleAdvance() {
      rt.advanceTimer = clearHandle(timer, rt.advanceTimer);
      dispatchPass({ type: "startAdvancing" });
      rt.advanceTimer = timer.set(() => {
        rt.advanceTimer = null;
        dispatchPass({ type: "clearAdvancing" });
        if (!isCardActive(fromIndex, cardId)) {
          return;
        }
        onContinue(fromIndex);
      }, SPEAK_ADVANCE_MS);
    }

    function grade(transcript: string, alternatives?: readonly string[]) {
      if (!live() || rt.heardFinal) {
        return;
      }
      rt.heardFinal = true;
      releaseEngine();
      dispatchPass({ type: "grade" });
      const options = uniqueTranscripts(transcript, alternatives);
      const heard = options.find((option) => answersMatch(option, expected)) ?? transcript;
      const matched = options.some((option) => answersMatch(option, expected));
      dispatchSession({
        type: "record",
        cardId,
        grade: matched ? "correct" : "missed",
        attempt: heard,
        reveal: isCardActive(fromIndex, cardId),
        now: clock.now(),
      });
      if (matched) {
        scheduleAdvance();
      }
    }

    function closePass(info?: SpeechPassInfo) {
      if (!live() || rt.heardFinal) {
        return;
      }
      const interim = rt.lastHearing.trim();
      if (interim) {
        grade(interim);
        return;
      }
      rt.heardFinal = true;
      releaseEngine();
      dispatchPass({ type: "closeSilent", peak: peakOf(info) });
    }

    function arm(delay: number) {
      rt.listenTimer = clearHandle(timer, rt.listenTimer);
      rt.listenTimer = timer.set(() => {
        rt.listenTimer = null;
        closePass();
      }, delay);
    }

    function armMax() {
      if (maxArmed || !live() || rt.heardFinal) {
        return;
      }
      maxArmed = true;
      rt.maxTimer = timer.set(() => {
        rt.maxTimer = null;
        closePass();
      }, SPEAK_MAX_MS);
    }

    function noteActivity() {
      if (!live() || rt.heardFinal) {
        return;
      }
      phase = "active";
      rt.readyTimer = clearHandle(timer, rt.readyTimer);
      armMax();
      arm(SPEAK_ACTIVE_GRACE_MS);
    }

    function beginIdle() {
      if (!live() || rt.heardFinal || phase === "active") {
        return;
      }
      phase = "idle";
      armMax();
      arm(SPEAK_IDLE_MS);
    }

    rt.readyTimer = timer.set(() => {
      rt.readyTimer = null;
      beginIdle();
    }, SPEAK_READY_FALLBACK_MS);

    const session = speech.listen(
      card.answerLanguage,
      {
        onReady() {
          if (!live()) {
            return;
          }
          dispatchPass({ type: "ready" });
          rt.readyTimer = clearHandle(timer, rt.readyTimer);
          beginIdle();
        },
        onBusy() {
          if (!live() || rt.heardFinal) {
            return;
          }
          phase = "active";
          rt.readyTimer = clearHandle(timer, rt.readyTimer);
          rt.listenTimer = clearHandle(timer, rt.listenTimer);
          rt.maxTimer = clearHandle(timer, rt.maxTimer);
        },
        onProcessing() {
          if (!live() || rt.heardFinal) {
            return;
          }
          rt.readyTimer = clearHandle(timer, rt.readyTimer);
          rt.listenTimer = clearHandle(timer, rt.listenTimer);
          rt.maxTimer = clearHandle(timer, rt.maxTimer);
          dispatchPass({ type: "processing" });
        },
        onLevel(next) {
          if (!live()) {
            return;
          }
          dispatchPass({ type: "level", level: next });
          rt.sawLevel = true;
          if (next > rt.peakLevel) {
            rt.peakLevel = next;
          }
        },
        onDeviceResolved(label, fellBack) {
          if (!live()) {
            return;
          }
          onDeviceResolved(label, fellBack);
        },
        onHearing(transcript) {
          if (!live()) {
            return;
          }
          const trimmed = transcript.trim();
          if (!trimmed) {
            dispatchPass({ type: "ready" });
            return;
          }
          rt.lastHearing = trimmed;
          dispatchPass({ type: "hearing", transcript: trimmed });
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
          dispatchPass({ type: "micBlocked" });
          onUnavailable();
        },
        onDenied() {
          if (!live()) {
            return;
          }
          releaseEngine();
          dispatchPass({ type: "micBlocked" });
          onDenied();
        },
        onSilent(info) {
          closePass(info);
        },
        onService(found) {
          if (!live()) {
            return;
          }
          releaseEngine();
          dispatchPass({ type: "serviceError", microphones: found });
        },
        onSessionExpired() {
          if (!live()) {
            return;
          }
          releaseEngine();
          dispatchPass({ type: "sessionExpired" });
        },
        onEnd(info) {
          closePass(info);
        },
      },
      {
        locale: locale?.trim() || (card.answerLanguage === "es" ? prefs.spanishLocale : undefined),
        deviceId: prefs.deviceId,
        boost: prefs.boost,
        hints: phraseHints(expected),
      },
    );

    if (rt.passId === pass) {
      rt.session = session;
    } else {
      session.stop();
    }
  }

  return {
    start,
    stop,
    pause,
    finish: clearAllTimersAndRelease,
    dispose: clearAllTimersAndRelease,
    clearAdvanceTimer,
    isListening: () => rt.listening,
  };
}
