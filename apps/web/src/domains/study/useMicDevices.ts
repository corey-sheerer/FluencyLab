import { useCallback, useEffect, useRef, useState } from "react";

import type { AudioInputDevice } from "@/domains/study/audioInput";
import type { MicBoostLevel, MicPreferenceStore, MicPreferences, SpanishLocale } from "@/domains/study/micPreferences";
import type { MicAccess, SpeechListener } from "@/domains/study/speechTypes";

export function useMicDevices({
  enabled,
  speech,
  preferences,
}: {
  enabled: boolean;
  speech: SpeechListener;
  preferences: MicPreferenceStore;
}) {
  const [mic, setMic] = useState<MicAccess | "checking">("checking");
  const [microphones, setMicrophones] = useState<readonly AudioInputDevice[]>([]);
  const [activeMicLabel, setActiveMicLabel] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<MicPreferences>(() => preferences.read());

  const prefsRef = useRef(prefs);
  const micChosenRef = useRef(false);
  const refreshMicsRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let live = true;
    void speech.microphoneState().then((state) => {
      if (live && !micChosenRef.current) {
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

  const commitPrefs = useCallback(
    (next: MicPreferences) => {
      prefsRef.current = next;
      preferences.write(next);
      setPrefs(next);
    },
    [preferences],
  );

  const getPrefs = useCallback(() => prefsRef.current, []);

  const allowMic = useCallback(() => {
    micChosenRef.current = true;
    void speech.requestMicrophone().then((state) => {
      setMic(state);
    });
  }, [speech]);

  const handleDeviceResolved = useCallback(
    (label: string | null, fellBack: boolean) => {
      setActiveMicLabel(label);
      refreshMicsRef.current();
      if (fellBack && prefsRef.current.deviceId !== null) {
        commitPrefs({ ...prefsRef.current, deviceId: null });
      }
    },
    [commitPrefs],
  );

  const markUnavailable = useCallback(() => {
    setMic("unavailable");
  }, []);

  const markDenied = useCallback(() => {
    setMic("denied");
  }, []);

  const updateDeviceId = useCallback(
    (deviceId: string | null) => {
      commitPrefs({ ...prefsRef.current, deviceId });
    },
    [commitPrefs],
  );

  const updateBoost = useCallback(
    (boost: MicBoostLevel) => {
      commitPrefs({ ...prefsRef.current, boost });
    },
    [commitPrefs],
  );

  const updateSpanishLocale = useCallback(
    (spanishLocale: SpanishLocale) => {
      commitPrefs({ ...prefsRef.current, spanishLocale });
    },
    [commitPrefs],
  );

  return {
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
  };
}
