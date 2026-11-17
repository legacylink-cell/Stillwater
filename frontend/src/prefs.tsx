import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { storage } from "@/src/utils/storage";
import { isVoiceId, type VoiceId } from "@/src/voices";

// Listening preferences, remembered on this device for every session.
export type Prefs = { voice: VoiceId; kidsVoice: VoiceId; bgVolume: number; sleepMin: number };
const DEFAULTS: Prefs = { voice: "natasha", kidsVoice: "mira", bgVolume: 0.4, sleepMin: 15 };
const KEY = "listening_prefs";

type Ctx = Prefs & { loaded: boolean; update: (patch: Partial<Prefs>) => void };
const PrefsCtx = createContext<Ctx | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    storage
      .getItem<string>(KEY, "")
      .then((raw) => {
        if (!raw) return;
        const saved = JSON.parse(raw);
        // Older builds offered men's voices; move anyone on those to Natasha.
        if (!isVoiceId(saved.voice)) saved.voice = DEFAULTS.voice;
        if (!isVoiceId(saved.kidsVoice, true)) saved.kidsVoice = DEFAULTS.kidsVoice;
        setPrefs({ ...DEFAULTS, ...saved });
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const update = useCallback((patch: Partial<Prefs>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch };
      storage.setItem(KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  return <PrefsCtx.Provider value={{ ...prefs, loaded, update }}>{children}</PrefsCtx.Provider>;
}

export function usePrefs() {
  const ctx = useContext(PrefsCtx);
  if (!ctx) throw new Error("usePrefs outside PrefsProvider");
  return ctx;
}
