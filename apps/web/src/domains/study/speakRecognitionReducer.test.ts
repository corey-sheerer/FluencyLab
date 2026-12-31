import { describe, expect, it } from "vitest";

import {
  NO_WORDS_NOTE,
  QUIET_MIC_NOTE,
  QUIET_PEAK_THRESHOLD,
  SESSION_EXPIRED_NOTE,
  formatServiceFailureNote,
  initialSpeakRecognitionState,
  phraseHints,
  resolveSilentNote,
  speakRecognitionReducer,
  uniqueTranscripts,
} from "@/domains/study/speakRecognitionReducer";

describe("speakRecognitionReducer", () => {
  it("transitions cleanly through a pass lifecycle from startPass to clearAdvancing", () => {
    let state = initialSpeakRecognitionState;

    state = speakRecognitionReducer(state, { type: "startPass" });
    expect(state).toEqual({
      listening: true,
      processing: false,
      hearing: null,
      speechNote: null,
      advancing: false,
      level: null,
    });

    state = speakRecognitionReducer(state, { type: "processing" });
    expect(state.processing).toBe(true);

    state = speakRecognitionReducer(state, { type: "ready" });
    expect(state.processing).toBe(false);

    state = speakRecognitionReducer(state, { type: "level", level: 0.45 });
    expect(state.level).toBe(0.45);

    state = speakRecognitionReducer(state, { type: "processing" });
    state = speakRecognitionReducer(state, { type: "hearing", transcript: "la olla" });
    expect(state.processing).toBe(false);
    expect(state.hearing).toBe("la olla");

    state = speakRecognitionReducer(state, { type: "grade" });
    expect(state).toEqual({
      listening: false,
      processing: false,
      hearing: null,
      speechNote: null,
      advancing: false,
      level: null,
    });

    state = speakRecognitionReducer(state, { type: "startAdvancing" });
    expect(state.advancing).toBe(true);

    state = speakRecognitionReducer(state, { type: "clearAdvancing" });
    expect(state.advancing).toBe(false);
  });

  it("picks quiet vs no-words note on closeSilent", () => {
    const active = speakRecognitionReducer(initialSpeakRecognitionState, { type: "startPass" });

    const quiet = speakRecognitionReducer(active, { type: "closeSilent", peak: QUIET_PEAK_THRESHOLD - 0.001 });
    expect(quiet.listening).toBe(false);
    expect(quiet.speechNote).toBe(QUIET_MIC_NOTE);

    const loud = speakRecognitionReducer(active, { type: "closeSilent", peak: QUIET_PEAK_THRESHOLD });
    expect(loud.speechNote).toBe(NO_WORDS_NOTE);

    const unknown = speakRecognitionReducer(active, { type: "closeSilent" });
    expect(unknown.speechNote).toBe(NO_WORDS_NOTE);
  });

  it("does not overwrite a serviceError note when closeSilent arrives afterwards", () => {
    let state = speakRecognitionReducer(initialSpeakRecognitionState, { type: "startPass" });
    state = speakRecognitionReducer(state, { type: "level", level: 0.005 });
    state = speakRecognitionReducer(state, { type: "serviceError", microphones: ["Arctis Nova 7", "Built-in"] });

    expect(state.listening).toBe(false);
    expect(state.level).toBeNull();
    expect(state.speechNote).toBe(
      "The microphone opened, then speech recognition failed before any words came back. Microphones: Arctis Nova 7, Built-in.",
    );

    const afterClose = speakRecognitionReducer(state, { type: "closeSilent", peak: 0.005 });
    expect(afterClose.speechNote).toBe(state.speechNote);
  });

  it("sets SESSION_EXPIRED_NOTE on sessionExpired and preserves it across closeSilent", () => {
    let state = speakRecognitionReducer(initialSpeakRecognitionState, { type: "startPass" });
    state = speakRecognitionReducer(state, { type: "hearing", transcript: "hola" });
    state = speakRecognitionReducer(state, { type: "sessionExpired" });

    expect(state.listening).toBe(false);
    expect(state.hearing).toBeNull();
    expect(state.speechNote).toBe(SESSION_EXPIRED_NOTE);

    const afterClose = speakRecognitionReducer(state, { type: "closeSilent" });
    expect(afterClose.speechNote).toBe(SESSION_EXPIRED_NOTE);
  });

  it("distinguishes stop from pause with respect to speechNote and advancing", () => {
    let state = speakRecognitionReducer(initialSpeakRecognitionState, { type: "startPass" });
    state = speakRecognitionReducer(state, { type: "closeSilent" });
    state = speakRecognitionReducer(state, { type: "startAdvancing" });
    state = speakRecognitionReducer(state, { type: "level", level: 0.3 });

    const paused = speakRecognitionReducer(state, { type: "pause" });
    expect(paused.listening).toBe(false);
    expect(paused.level).toBeNull();
    expect(paused.speechNote).toBe(NO_WORDS_NOTE);
    expect(paused.advancing).toBe(true);

    const stopped = speakRecognitionReducer(state, { type: "stop" });
    expect(stopped).toEqual(initialSpeakRecognitionState);
  });

  it("clears active listening state on micBlocked", () => {
    let state = speakRecognitionReducer(initialSpeakRecognitionState, { type: "startPass" });
    state = speakRecognitionReducer(state, { type: "processing" });
    state = speakRecognitionReducer(state, { type: "level", level: 0.25 });
    state = speakRecognitionReducer(state, { type: "micBlocked" });

    expect(state).toEqual(initialSpeakRecognitionState);
  });
});

describe("speakRecognitionReducer helpers", () => {
  it("resolves quiet vs no-words silent notes around QUIET_PEAK_THRESHOLD", () => {
    expect(resolveSilentNote(undefined)).toBe(NO_WORDS_NOTE);
    expect(resolveSilentNote(0)).toBe(QUIET_MIC_NOTE);
    expect(resolveSilentNote(0.01)).toBe(QUIET_MIC_NOTE);
    expect(resolveSilentNote(QUIET_PEAK_THRESHOLD)).toBe(NO_WORDS_NOTE);
    expect(resolveSilentNote(0.2)).toBe(NO_WORDS_NOTE);
  });

  it("deduplicates trimmed transcripts while preserving order", () => {
    expect(uniqueTranscripts("  olla  ", ["olla", "cazuela", "  ", "cazuela", "olla grande"])).toEqual([
      "olla",
      "cazuela",
      "olla grande",
    ]);
    expect(uniqueTranscripts("   ", undefined)).toEqual([]);
  });

  it("splits slash and 'or' alternatives into up to 10 trimmed phrase hints", () => {
    expect(phraseHints("olla / cazuela")).toEqual(["olla", "cazuela"]);
    expect(phraseHints("pot or pan / skillet")).toEqual(["pot", "pan", "skillet"]);
    expect(phraseHints("a / b / c / d / e / f / g / h / i / j / k")).toHaveLength(10);
    expect(phraseHints("   ")).toEqual([]);
  });

  it("formats service failure notes with optional microphone names", () => {
    expect(formatServiceFailureNote([])).toBe(
      "The microphone opened, then speech recognition failed before any words came back.",
    );
    expect(formatServiceFailureNote(["USB Mic", "Headset"])).toBe(
      "The microphone opened, then speech recognition failed before any words came back. Microphones: USB Mic, Headset.",
    );
  });
});
