import { describe, expect, it } from "vitest";

import type { SessionCard } from "@/domains/study/deckBuilder";
import type { FlashcardSessionAction } from "@/domains/study/flashcardSessionReducer";
import { DEFAULT_MIC_PREFERENCES } from "@/domains/study/micPreferences";
import {
  SPEAK_ACTIVE_GRACE_MS,
  SPEAK_ADVANCE_MS,
  SPEAK_IDLE_MS,
  SPEAK_MAX_MS,
  SPEAK_READY_FALLBACK_MS,
  createSpeakPassRunner,
} from "@/domains/study/speakPassRunner";
import {
  NO_WORDS_NOTE,
  QUIET_MIC_NOTE,
  initialSpeakRecognitionState,
  speakRecognitionReducer,
  type SpeakRecognitionState,
} from "@/domains/study/speakRecognitionReducer";
import type { SpeechListenHandlers, SpeechListener } from "@/domains/study/speechTypes";
import type { Clock, Timer } from "@/domains/study/timer";

function makeCard(id: string, prompt: string, answer: string, answerLanguage: "es" | "en" = "en"): SessionCard {
  return {
    id,
    senseId: id,
    term: prompt,
    prompt,
    detail: null,
    answer,
    translation: answer,
    definition: answer,
    exampleTarget: null,
    exampleEnglish: null,
    icon: "lucide:book-open",
    visualAsset: null,
    partOfSpeech: "noun",
    answerLanguage,
    frequency: "common",
  };
}

function createFakeTimer() {
  let nextId = 0;
  const tasks = new Map<number, { delay: number; cb: () => void }>();
  const timer: Timer = {
    set(cb, delay) {
      nextId += 1;
      tasks.set(nextId, { delay, cb });
      return nextId;
    },
    clear(handle) {
      tasks.delete(handle);
    },
  };
  return {
    timer,
    delays: () => [...tasks.values()].map((t) => t.delay),
    count: () => tasks.size,
    fire(delay: number) {
      const due = [...tasks.entries()].filter(([, task]) => task.delay === delay);
      for (const [handle] of due) {
        tasks.delete(handle);
      }
      for (const [, task] of due) {
        task.cb();
      }
    },
  };
}

function setupRunner(options?: { nowMs?: number; activeCard?: { index: number; id: string } }) {
  const clockFake = createFakeTimer();
  const clock: Clock = { now: () => options?.nowMs ?? 5000 };
  let passState: SpeakRecognitionState = initialSpeakRecognitionState;
  const sessionActions: FlashcardSessionAction[] = [];
  const continues: number[] = [];
  let active = options?.activeCard ?? { index: 0, id: "pot" };
  let handlers: SpeechListenHandlers | undefined;
  let stops = 0;
  let releases = 0;
  let unavailableCount = 0;
  let deniedCount = 0;

  const speech: SpeechListener = {
    microphoneState: () => Promise.resolve("granted"),
    requestMicrophone: () => Promise.resolve("granted"),
    release() {
      releases += 1;
    },
    listen(_lang, nextHandlers) {
      handlers = nextHandlers;
      return {
        stop() {
          stops += 1;
        },
      };
    },
  };

  const runner = createSpeakPassRunner({
    speech,
    timer: clockFake.timer,
    clock,
    dispatchPass(action) {
      passState = speakRecognitionReducer(passState, action);
    },
    dispatchSession(action) {
      sessionActions.push(action);
    },
    isCardActive(fromIndex, cardId) {
      return active.index === fromIndex && active.id === cardId;
    },
    onContinue(fromIndex) {
      continues.push(fromIndex);
    },
    onDeviceResolved() {},
    onUnavailable() {
      unavailableCount += 1;
    },
    onDenied() {
      deniedCount += 1;
    },
  });

  return {
    runner,
    clockFake,
    getState: () => passState,
    getHandlers: () => handlers,
    sessionActions,
    continues,
    setActive(index: number, id: string) {
      active = { index, id };
    },
    counts: () => ({ stops, releases, unavailableCount, deniedCount }),
  };
}

describe("createSpeakPassRunner", () => {
  it("arms ready fallback -> idle -> max timers and closes with no-words note after SPEAK_IDLE_MS", () => {
    const { runner, clockFake, getState, getHandlers, counts } = setupRunner();
    const card = makeCard("pot", "olla", "pot");

    runner.start({ card, fromIndex: 0, prefs: DEFAULT_MIC_PREFERENCES });
    expect(runner.isListening()).toBe(true);
    expect(clockFake.delays()).toEqual([SPEAK_READY_FALLBACK_MS]);

    // Ready fallback arms SPEAK_MAX_MS and SPEAK_IDLE_MS
    clockFake.fire(SPEAK_READY_FALLBACK_MS);
    expect(clockFake.delays()).toEqual([SPEAK_MAX_MS, SPEAK_IDLE_MS]);

    // Non-speech level above quiet threshold does not switch to SPEAK_ACTIVE_GRACE_MS
    getHandlers()?.onLevel?.(0.2);
    expect(clockFake.delays()).toEqual([SPEAK_MAX_MS, SPEAK_IDLE_MS]);

    clockFake.fire(SPEAK_IDLE_MS);
    expect(runner.isListening()).toBe(false);
    expect(getState().speechNote).toBe(NO_WORDS_NOTE);
    expect(clockFake.count()).toBe(0);
    expect(counts().stops).toBe(1);
    expect(counts().releases).toBe(0);
  });

  it("caps an active pass with SPEAK_MAX_MS and grades the interim transcript on timeout", () => {
    const { runner, clockFake, getHandlers, sessionActions } = setupRunner();
    const card = makeCard("pot", "olla", "pot");

    runner.start({ card, fromIndex: 0, prefs: DEFAULT_MIC_PREFERENCES });
    getHandlers()?.onReady?.();
    expect(clockFake.delays()).toEqual([SPEAK_MAX_MS, SPEAK_IDLE_MS]);

    getHandlers()?.onHearing("pan");
    expect(clockFake.delays()).toEqual([SPEAK_MAX_MS, SPEAK_ACTIVE_GRACE_MS]);

    // Keep speaking past grace by firing onMax before grace
    clockFake.fire(SPEAK_MAX_MS);
    expect(runner.isListening()).toBe(false);
    expect(clockFake.count()).toBe(0);
    expect(sessionActions).toEqual([
      { type: "record", cardId: "pot", grade: "missed", attempt: "pan", reveal: true, now: 5000 },
    ]);
  });

  it("gives immediate interim match and final onResult precedence over pending timers", () => {
    const { runner, clockFake, getHandlers, getState, sessionActions, continues } = setupRunner();
    const card = makeCard("pot", "olla", "pot");

    runner.start({ card, fromIndex: 0, prefs: DEFAULT_MIC_PREFERENCES });
    getHandlers()?.onReady?.();
    getHandlers()?.onHearing("pan");
    expect(clockFake.delays()).toContain(SPEAK_ACTIVE_GRACE_MS);

    // Final result arrives before grace timer expires and overrides interim "pan"
    getHandlers()?.onResult("pot");
    expect(runner.isListening()).toBe(false);
    expect(getState().advancing).toBe(true);
    expect(clockFake.delays()).toEqual([SPEAK_ADVANCE_MS]);
    expect(sessionActions).toEqual([
      { type: "record", cardId: "pot", grade: "correct", attempt: "pot", reveal: true, now: 5000 },
    ]);

    clockFake.fire(SPEAK_ADVANCE_MS);
    expect(getState().advancing).toBe(false);
    expect(continues).toEqual([0]);

    // Next pass: exact interim match grades immediately without waiting for onResult
    const next = setupRunner();
    next.runner.start({ card, fromIndex: 0, prefs: DEFAULT_MIC_PREFERENCES });
    next.getHandlers()?.onHearing("pot");
    expect(next.runner.isListening()).toBe(false);
    expect(next.sessionActions).toEqual([
      { type: "record", cardId: "pot", grade: "correct", attempt: "pot", reveal: true, now: 5000 },
    ]);
  });

  it("distinguishes quiet microphone levels from no-words silence", () => {
    const quietByLevel = setupRunner();
    quietByLevel.runner.start({ card: makeCard("pot", "olla", "pot"), fromIndex: 0, prefs: DEFAULT_MIC_PREFERENCES });
    quietByLevel.getHandlers()?.onReady?.();
    quietByLevel.getHandlers()?.onLevel?.(0.01);
    quietByLevel.clockFake.fire(SPEAK_IDLE_MS);
    expect(quietByLevel.getState().speechNote).toBe(QUIET_MIC_NOTE);

    const quietByEnd = setupRunner();
    quietByEnd.runner.start({ card: makeCard("pot", "olla", "pot"), fromIndex: 0, prefs: DEFAULT_MIC_PREFERENCES });
    quietByEnd.getHandlers()?.onEnd({ peakLevel: 0.01 });
    expect(quietByEnd.getState().speechNote).toBe(QUIET_MIC_NOTE);
  });

  it("cancels stale passId callbacks and timers on stop() and finish()", () => {
    const stopped = setupRunner();
    const card = makeCard("pot", "olla", "pot");

    stopped.runner.start({ card, fromIndex: 0, prefs: DEFAULT_MIC_PREFERENCES });
    const staleHandlers = stopped.getHandlers();
    stopped.runner.stop();
    expect(stopped.runner.isListening()).toBe(false);
    expect(stopped.clockFake.count()).toBe(0);
    expect(stopped.counts().stops).toBe(1);
    expect(stopped.counts().releases).toBe(0);

    // Late callbacks from the stopped pass must be ignored
    staleHandlers?.onHearing("pot");
    staleHandlers?.onResult("pot");
    staleHandlers?.onEnd();
    expect(stopped.sessionActions).toEqual([]);
    expect(stopped.getState().speechNote).toBeNull();

    // finish() cancels pending advanceTimer and releases speech
    const finished = setupRunner();
    finished.runner.start({ card, fromIndex: 0, prefs: DEFAULT_MIC_PREFERENCES });
    finished.getHandlers()?.onResult("pot");
    expect(finished.clockFake.delays()).toEqual([SPEAK_ADVANCE_MS]);
    finished.runner.finish();
    expect(finished.clockFake.count()).toBe(0);
    expect(finished.counts().releases).toBe(1);
    expect(finished.continues).toEqual([]);
  });

  it("stops a synchronously-closed session returned by speech.listen", () => {
    const clockFake = createFakeTimer();
    let stops = 0;
    const speech: SpeechListener = {
      microphoneState: () => Promise.resolve("granted"),
      requestMicrophone: () => Promise.resolve("granted"),
      listen(_lang, handlers) {
        handlers.onEnd();
        return {
          stop() {
            stops += 1;
          },
        };
      },
    };
    const runner = createSpeakPassRunner({
      speech,
      timer: clockFake.timer,
      clock: { now: () => 0 },
      dispatchPass: () => {},
      dispatchSession: () => {},
      isCardActive: () => true,
      onContinue: () => {},
      onDeviceResolved: () => {},
      onUnavailable: () => {},
      onDenied: () => {},
    });

    runner.start({ card: makeCard("pot", "olla", "pot"), fromIndex: 0, prefs: DEFAULT_MIC_PREFERENCES });
    expect(stops).toBe(1);
    expect(clockFake.count()).toBe(0);
  });
});
