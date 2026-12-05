interface SpeechRecognitionAlternative {
  transcript: string;
}

interface SpeechRecognitionResultItem {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultItem>;
}

interface SpeechRecognitionErrorEvent {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRoot {
  SpeechRecognition?: new () => SpeechRecognitionInstance;
  webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
}

export type MicAccess = "unknown" | "granted" | "denied" | "unavailable";

export interface SpeechListenHandlers {
  onHearing: (transcript: string) => void;
  onResult: (transcript: string) => void;
  onUnavailable: () => void;
  onDenied: () => void;
  onSilent: () => void;
  onService: (microphones: readonly string[]) => void;
  onEnd: () => void;
}

export interface SpeechListenSession {
  stop: () => void;
}

export interface SpeechListener {
  microphoneState: () => Promise<MicAccess>;
  requestMicrophone: () => Promise<Exclude<MicAccess, "unknown">>;
  listen: (language: "es" | "en", handlers: SpeechListenHandlers) => SpeechListenSession;
}

export const browserSpeech: SpeechListener = {
  microphoneState,
  requestMicrophone,
  listen: listenForSpeech,
};

export function listenForSpeech(language: "es" | "en", handlers: SpeechListenHandlers): SpeechListenSession {
  const Recognition = recognitionCtor();
  if (!Recognition) {
    handlers.onUnavailable();
    return { stop() {} };
  }

  const recognition = new Recognition();
  let stopped = false;
  recognition.lang = language === "en" ? "en-US" : "es-ES";
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.onresult = (event) => {
    if (stopped) {
      return;
    }
    const heard = heardTranscript(event);
    if (!heard.text) {
      return;
    }
    if (heard.finalText) {
      handlers.onResult(heard.finalText);
      return;
    }
    handlers.onHearing(heard.text);
  };
  recognition.onerror = (event) => {
    if (stopped || event.error === "aborted") {
      return;
    }
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      handlers.onDenied();
      return;
    }
    if (event.error === "no-speech") {
      handlers.onSilent();
      return;
    }
    if (event.error === "network" || event.error === "audio-capture") {
      void inputLabels().then((labels) => {
        if (!stopped) {
          handlers.onService(labels);
        }
      });
      return;
    }
    handlers.onUnavailable();
  };
  recognition.onend = () => {
    if (!stopped) {
      handlers.onEnd();
    }
  };
  try {
    recognition.start();
  } catch {
    handlers.onUnavailable();
    return { stop() {} };
  }
  return {
    stop() {
      stopped = true;
      try {
        recognition.stop();
      } catch {
        return;
      }
    },
  };
}

async function microphoneState(): Promise<MicAccess> {
  if (!recognitionCtor()) {
    return "unavailable";
  }
  try {
    const status = await navigator.permissions?.query({ name: "microphone" as PermissionName });
    if (status?.state === "granted") {
      return "granted";
    }
    if (status?.state === "denied") {
      return "denied";
    }
  } catch {
    return "unknown";
  }
  return "unknown";
}

async function requestMicrophone(): Promise<Exclude<MicAccess, "unknown">> {
  if (!recognitionCtor() || !navigator.mediaDevices?.getUserMedia) {
    return "unavailable";
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const track of stream.getTracks()) {
      track.stop();
    }
    return "granted";
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name === "NotFoundError" || name === "NotReadableError") {
      return "unavailable";
    }
    return "denied";
  }
}

async function inputLabels(): Promise<string[]> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((device) => device.kind === "audioinput" && device.label !== "" && device.deviceId !== "default")
      .map((device) => device.label);
  } catch {
    return [];
  }
}

function heardTranscript(event: SpeechRecognitionResultEvent): { text: string; finalText: string } {
  let text = "";
  let finalText = "";
  for (let index = 0; index < event.results.length; index += 1) {
    const result = event.results[index];
    const piece = result?.[0]?.transcript ?? "";
    text += piece;
    if (result?.isFinal) {
      finalText += piece;
    }
  }
  return { text: text.trim(), finalText: finalText.trim() };
}

function recognitionCtor(): (new () => SpeechRecognitionInstance) | undefined {
  const root = globalThis as typeof globalThis & SpeechRoot;
  return root.SpeechRecognition ?? root.webkitSpeechRecognition;
}
