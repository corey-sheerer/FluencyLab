import type { MicAccess } from "@/domains/study/speechTypes";

export async function readMicrophoneState(): Promise<MicAccess> {
  try {
    const status = await navigator.permissions?.query({ name: "microphone" });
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

export async function requestMicrophone(): Promise<Exclude<MicAccess, "unknown">> {
  if (!navigator.mediaDevices?.getUserMedia) {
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

export function watchMediaDevices(onChange: () => void): () => void {
  const media = navigator.mediaDevices;
  if (!media || typeof media.addEventListener !== "function") {
    return () => undefined;
  }
  const handle = () => {
    onChange();
  };
  media.addEventListener("devicechange", handle);
  return () => {
    media.removeEventListener("devicechange", handle);
  };
}

export function isDeniedError(error: unknown): boolean {
  const name = error instanceof DOMException ? error.name : "";
  return name === "NotAllowedError" || name === "SecurityError";
}
