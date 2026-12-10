import { describe, expect, it } from "vitest";

import { listenForSpeech, recognitionTranscripts, speechLocale, type SpeechListenHandlers } from "@/domains/study/speech";

describe("speech locales and alternatives", () => {
  it("defaults Spanish recognition to Latin American Spanish", () => {
    expect(speechLocale("es")).toBe("es-419");
    expect(speechLocale("en")).toBe("en-US");
    expect(speechLocale("es", "es-ES")).toBe("es-ES");
  });

  it("keeps every alternative for the latest final result", () => {
    const heard = recognitionTranscripts([
      {
        0: { transcript: "pan" },
        1: { transcript: "pot" },
        isFinal: true,
        length: 2,
      },
    ]);

    expect(heard.finalText).toBe("pan");
    expect(heard.alternatives).toEqual(["pan", "pot"]);
  });

  it("starts recognition in es-419 and asks for several alternatives", () => {
    const seen: { lang: string; maxAlternatives: number }[] = [];
    const root = globalThis as typeof globalThis & {
      SpeechRecognition?: new () => {
        lang: string;
        maxAlternatives: number;
        start: () => void;
        stop: () => void;
      };
    };
    const previous = root.SpeechRecognition;

    root.SpeechRecognition = class {
      lang = "";
      continuous = false;
      interimResults = false;
      maxAlternatives = 0;
      onresult = null;
      onerror = null;
      onend = null;
      start() {
        seen.push({ lang: this.lang, maxAlternatives: this.maxAlternatives });
      }
      stop() {}
    };

    listenForSpeech("es", idleHandlers());
    expect(seen).toEqual([{ lang: "es-419", maxAlternatives: 5 }]);
    root.SpeechRecognition = previous;
  });
});

function idleHandlers(): SpeechListenHandlers {
  return {
    onHearing() {},
    onResult() {},
    onUnavailable() {},
    onDenied() {},
    onSilent() {},
    onService() {},
    onEnd() {},
  };
}
