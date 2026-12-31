export const QUIET_PEAK_THRESHOLD = 0.012;

export const QUIET_MIC_NOTE = "Your microphone was very quiet. Check which mic is selected or turn on Mic boost.";
export const NO_WORDS_NOTE = "I didn't hear any words. Try again.";
export const SESSION_EXPIRED_NOTE = "Session expired — sign in again to keep using voice recognition.";

export interface SpeakRecognitionState {
  listening: boolean;
  processing: boolean;
  hearing: string | null;
  speechNote: string | null;
  advancing: boolean;
  level: number | null;
}

export const initialSpeakRecognitionState: SpeakRecognitionState = {
  listening: false,
  processing: false,
  hearing: null,
  speechNote: null,
  advancing: false,
  level: null,
};

export type SpeakRecognitionAction =
  | { type: "startPass" }
  | { type: "ready" }
  | { type: "processing" }
  | { type: "level"; level: number }
  | { type: "hearing"; transcript: string }
  | { type: "grade" }
  | { type: "closeSilent"; peak?: number }
  | { type: "serviceError"; microphones: readonly string[] }
  | { type: "sessionExpired" }
  | { type: "micBlocked" }
  | { type: "startAdvancing" }
  | { type: "clearAdvancing" }
  | { type: "stop" }
  | { type: "pause" };

export function speakRecognitionReducer(
  state: SpeakRecognitionState,
  action: SpeakRecognitionAction,
): SpeakRecognitionState {
  switch (action.type) {
    case "startPass":
      return {
        ...state,
        listening: true,
        processing: false,
        hearing: null,
        speechNote: null,
        advancing: false,
        level: null,
      };
    case "ready":
      return state.processing ? { ...state, processing: false } : state;
    case "processing":
      return state.processing ? state : { ...state, processing: true };
    case "level":
      return state.level === action.level ? state : { ...state, level: action.level };
    case "hearing":
      return {
        ...state,
        processing: false,
        hearing: action.transcript,
      };
    case "grade":
      return {
        ...state,
        listening: false,
        processing: false,
        hearing: null,
        speechNote: null,
        level: null,
      };
    case "closeSilent":
      return {
        ...state,
        listening: false,
        processing: false,
        hearing: null,
        level: null,
        // Preserve any prior error/auth note if the speech engine closes after reporting an error.
        speechNote: state.speechNote ?? resolveSilentNote(action.peak),
      };
    case "serviceError":
      return {
        ...state,
        listening: false,
        processing: false,
        hearing: null,
        level: null,
        speechNote: formatServiceFailureNote(action.microphones),
      };
    case "sessionExpired":
      return {
        ...state,
        listening: false,
        processing: false,
        hearing: null,
        level: null,
        speechNote: SESSION_EXPIRED_NOTE,
      };
    case "micBlocked":
      return {
        ...state,
        listening: false,
        processing: false,
        hearing: null,
        level: null,
      };
    case "startAdvancing":
      return state.advancing ? state : { ...state, advancing: true };
    case "clearAdvancing":
      return state.advancing ? { ...state, advancing: false } : state;
    case "stop":
      return initialSpeakRecognitionState;
    case "pause":
      return {
        ...state,
        listening: false,
        processing: false,
        hearing: null,
        level: null,
      };
  }
}

export function phraseHints(answer: string): string[] {
  return answer
    .split(/\s*(?:\/|\bor\b)\s*/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .slice(0, 10);
}

export function uniqueTranscripts(transcript: string, alternatives: readonly string[] | undefined): string[] {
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

export function resolveSilentNote(peak: number | undefined): string {
  return peak !== undefined && peak < QUIET_PEAK_THRESHOLD ? QUIET_MIC_NOTE : NO_WORDS_NOTE;
}

export function formatServiceFailureNote(microphones: readonly string[]): string {
  const names = microphones.length > 0 ? ` Microphones: ${microphones.join(", ")}.` : "";
  return `The microphone opened, then speech recognition failed before any words came back.${names}`;
}
