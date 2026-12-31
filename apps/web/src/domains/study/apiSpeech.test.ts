import { describe, expect, it, vi } from "vitest";

import { createApiSpeech } from "@/domains/study/apiSpeech";
import type { AudioCapture, OpenAudioCaptureOptions, PendingAudioCapture } from "@/domains/study/audioInput";
import type { RecordingResult, RecordingSession } from "@/domains/study/audioRecorder";
import { ApiRequestError } from "@/lib/http/errors";
import type { SpeechListener } from "@/domains/study/speechTypes";

function captureDouble() {
  const opens: OpenAudioCaptureOptions[] = [];
  const stops: Array<ReturnType<typeof vi.fn>> = [];
  let live = true;
  const track = {
    get readyState() {
      return live ? "live" : "ended";
    },
    stop: vi.fn(),
  } as unknown as MediaStreamTrack;
  const open = (options: OpenAudioCaptureOptions): PendingAudioCapture => {
    opens.push(options);
    const stopTracks = vi.fn(() => {
      live = false;
    });
    stops.push(stopTracks);
    const capture: AudioCapture = {
      track,
      activeLabel: "Headset",
      peakLevel: () => 0.2,
      resetPeak: vi.fn(),
      fellBackToDefault: false,
      stop: stopTracks,
    };
    options.onRawLevel?.(0.04);
    options.onLevel?.(0.03);
    return { ready: Promise.resolve(capture), stop: stopTracks };
  };
  return { opens, stops, open };
}

function recording(result: RecordingResult): { record: () => RecordingSession; sessions: RecordingSession[] } {
  const sessions: RecordingSession[] = [];
  return {
    sessions,
    record: () => {
      let onStop: () => void = () => undefined;
      const session: RecordingSession = {
        done: new Promise((resolve) => {
          onStop = () => resolve({ kind: "aborted" });
          queueMicrotask(() => {
            if (result.kind !== "aborted") {
              resolve(result);
            }
          });
        }),
        stop() {
          onStop();
        },
      };
      sessions.push(session);
      return session;
    },
  };
}

function handlers() {
  return {
    onHearing: vi.fn(),
    onResult: vi.fn(),
    onUnavailable: vi.fn(),
    onDenied: vi.fn(),
    onSilent: vi.fn(),
    onService: vi.fn(),
    onSessionExpired: vi.fn(),
    onEnd: vi.fn(),
    onReady: vi.fn(),
    onProcessing: vi.fn(),
    onBusy: vi.fn(),
    onLevel: vi.fn(),
    onDeviceResolved: vi.fn(),
  };
}

describe("api speech listener", () => {
  it("sends the boosted clip with language and phrase hints", async () => {
    const audio = captureDouble();
    const clips = recording({
      kind: "clip",
      clip: { blob: new Blob(["hola"]), mimeType: "audio/webm;codecs=opus", peakLevel: 0.2, base64: "aG9sYQ==" },
    });
    const transcribe = vi.fn().mockResolvedValue({ transcript: "olla", alternatives: ["olla", "hola"] });
    const speech = createApiSpeech({
      openCapture: audio.open,
      record: clips.record,
      transcribe,
      recorderSupported: () => true,
      fallback: unusedFallback(),
    });
    const heard = handlers();
    speech.listen("es", heard, { locale: "es-419", deviceId: "headset", boost: "high", hints: ["olla", "cazuela"] });
    await vi.waitFor(() => expect(heard.onResult).toHaveBeenCalledWith("olla", ["olla", "hola"]));
    expect(audio.opens[0]).toMatchObject({ deviceId: "headset", boost: "high" });
    expect(clips.sessions).toHaveLength(1);
    expect(transcribe).toHaveBeenCalledWith(
      {
        audio_base64: "aG9sYQ==",
        mime_type: "audio/webm;codecs=opus",
        language: "es-419",
        phrase_hints: ["olla", "cazuela"],
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(heard.onProcessing).toHaveBeenCalled();
    expect(heard.onReady).toHaveBeenCalled();
  });

  it("falls back to browser speech when transcription is unavailable", async () => {
    const audio = captureDouble();
    const clips = recording({
      kind: "clip",
      clip: { blob: new Blob(["hola"]), mimeType: "audio/webm", peakLevel: 0.2, base64: "aG9sYQ==" },
    });
    const fallbackCalls: string[] = [];
    const fallback: SpeechListener = {
      microphoneState: () => Promise.resolve("granted"),
      requestMicrophone: () => Promise.resolve("granted"),
      listen(language, heard) {
        fallbackCalls.push(language);
        heard.onResult("olla");
        return { stop() {} };
      },
      release: vi.fn(),
    };
    const speech = createApiSpeech({
      openCapture: audio.open,
      record: clips.record,
      transcribe: vi.fn().mockRejectedValue(
        new ApiRequestError({ status: 503, title: "Unavailable", detail: "off", error_code: "speech_unavailable" }),
      ),
      recorderSupported: () => true,
      fallback,
    });
    const heard = handlers();
    speech.listen("es", heard, { locale: "es-MX", hints: ["olla"] });
    await vi.waitFor(() => expect(heard.onResult).toHaveBeenCalledWith("olla"));
    expect(fallbackCalls).toEqual(["es"]);
    expect(audio.stops[0]).toHaveBeenCalled();

    heard.onResult.mockClear();
    speech.listen("es", heard, { locale: "es-MX" });
    await vi.waitFor(() => expect(fallbackCalls).toEqual(["es", "es"]));
    expect(audio.opens).toHaveLength(1);
  });

  it("latches speech_unavailable and retries the API after a transient failure", async () => {
    const permanentAudio = captureDouble();
    const permanentClips = recording({
      kind: "clip",
      clip: { blob: new Blob(["hola"]), mimeType: "audio/webm", peakLevel: 0.2, base64: "aG9sYQ==" },
    });
    const permanentFallbackCalls: string[] = [];
    const permanent = createApiSpeech({
      openCapture: permanentAudio.open,
      record: permanentClips.record,
      transcribe: vi.fn().mockRejectedValue(
        new ApiRequestError({ status: 503, title: "Unavailable", detail: "off", error_code: "speech_unavailable" }),
      ),
      recorderSupported: () => true,
      fallback: {
        microphoneState: () => Promise.resolve("granted"),
        requestMicrophone: () => Promise.resolve("granted"),
        listen(language, heard) {
          permanentFallbackCalls.push(language);
          heard.onResult("olla");
          return { stop() {} };
        },
      },
    });
    const permanentHeard = handlers();
    permanent.listen("es", permanentHeard, { locale: "es-419" });
    await vi.waitFor(() => expect(permanentHeard.onResult).toHaveBeenCalledWith("olla"));
    permanentHeard.onResult.mockClear();
    permanent.listen("es", permanentHeard, { locale: "es-419" });
    await vi.waitFor(() => expect(permanentFallbackCalls).toEqual(["es", "es"]));
    expect(permanentAudio.opens).toHaveLength(1);

    const transientAudio = captureDouble();
    const transientClips = recording({
      kind: "clip",
      clip: { blob: new Blob(["pan"]), mimeType: "audio/webm", peakLevel: 0.2, base64: "cGFu" },
    });
    const transcribe = vi
      .fn()
      .mockRejectedValueOnce(new ApiRequestError({ status: 503, title: "Unavailable", detail: "blip", error_code: "network_error" }))
      .mockResolvedValueOnce({ transcript: "pan", alternatives: ["pan"] });
    const transientFallbackCalls: string[] = [];
    const transient = createApiSpeech({
      openCapture: transientAudio.open,
      record: transientClips.record,
      transcribe,
      recorderSupported: () => true,
      fallback: {
        microphoneState: () => Promise.resolve("granted"),
        requestMicrophone: () => Promise.resolve("granted"),
        listen(language, heard) {
          transientFallbackCalls.push(language);
          heard.onResult("browser");
          return { stop() {} };
        },
      },
    });
    const transientHeard = handlers();
    transient.listen("es", transientHeard, { locale: "es-419", hints: ["pan"] });
    await vi.waitFor(() => expect(transientHeard.onResult).toHaveBeenCalledWith("browser"));
    expect(transientFallbackCalls).toEqual(["es"]);
    transientHeard.onResult.mockClear();
    transient.listen("es", transientHeard, { locale: "es-419", hints: ["pan"] });
    await vi.waitFor(() => expect(transientHeard.onResult).toHaveBeenCalledWith("pan", ["pan"]));
    expect(transientFallbackCalls).toEqual(["es"]);
    expect(transcribe).toHaveBeenCalledTimes(2);
    expect(transientAudio.opens).toHaveLength(2);
  });

  it("reuses one warm stream and stops every track on release", async () => {
    const audio = captureDouble();
    const clips = recording({ kind: "silent", peakLevel: 0.01 });
    const speech = createApiSpeech({
      openCapture: audio.open,
      record: clips.record,
      transcribe: vi.fn(),
      recorderSupported: () => true,
      fallback: unusedFallback(),
    });
    const heard = handlers();
    speech.listen("en", heard, { boost: "boost", deviceId: null });
    await vi.waitFor(() => expect(heard.onSilent).toHaveBeenCalled());
    heard.onSilent.mockClear();
    speech.listen("en", heard, { boost: "boost", deviceId: null });
    await vi.waitFor(() => expect(heard.onSilent).toHaveBeenCalled());
    expect(audio.opens).toHaveLength(1);
    speech.release?.();
    expect(audio.stops[0]).toHaveBeenCalled();
  });

  it("reports session expiration on 401 without calling onService or browser fallback", async () => {
    const audio = captureDouble();
    const clips = recording({
      kind: "clip",
      clip: { blob: new Blob(["hola"]), mimeType: "audio/webm", peakLevel: 0.2, base64: "aG9sYQ==" },
    });
    const fallbackListen = vi.fn(() => ({ stop() {} }));
    const speech = createApiSpeech({
      openCapture: audio.open,
      record: clips.record,
      transcribe: vi.fn().mockRejectedValue(
        new ApiRequestError({
          status: 401,
          title: "Unauthorized",
          detail: "Session expired",
          error_code: "unauthorized",
        }),
      ),
      recorderSupported: () => true,
      fallback: {
        microphoneState: () => Promise.resolve("granted"),
        requestMicrophone: () => Promise.resolve("granted"),
        listen: fallbackListen,
      },
    });
    const heard = handlers();

    speech.listen("es", heard, { locale: "es-419" });
    await vi.waitFor(() => expect(heard.onSessionExpired).toHaveBeenCalledTimes(1));
    expect(heard.onService).not.toHaveBeenCalled();
    expect(fallbackListen).not.toHaveBeenCalled();
  });

  it("reports microphone access without SpeechRecognition", async () => {
    const speech = createApiSpeech({
      recorderSupported: () => true,
      fallback: {
        microphoneState: () => Promise.resolve("unavailable"),
        requestMicrophone: () => Promise.resolve("unavailable"),
        listen: () => ({ stop() {} }),
      },
    });
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "granted" }) },
      mediaDevices: { getUserMedia: vi.fn() },
    });
    try {
      await expect(speech.microphoneState()).resolves.toBe("granted");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

function unusedFallback(): SpeechListener {
  return {
    microphoneState: () => Promise.resolve("unavailable"),
    requestMicrophone: () => Promise.resolve("unavailable"),
    listen: () => ({ stop() {} }),
  };
}
