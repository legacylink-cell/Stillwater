import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { storage } from "@/src/utils/storage";

// Apple 5.1.2(i): ask before any personal data is sent to third-party AI. Stored per device.
type Status = "granted" | "denied" | null;
const KEY = "ai_consent_v2"; // v2: narration moved to ElevenLabs, so everyone is asked again

type Ctx = { status: Status; loaded: boolean; granted: boolean; setConsent: (on: boolean) => void };
const AiConsentCtx = createContext<Ctx | null>(null);

export function AiConsentProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    storage
      .getItem<Status>(KEY, null)
      .then((v) => setStatus(v === "granted" || v === "denied" ? v : null))
      .finally(() => setLoaded(true));
  }, []);

  const setConsent = useCallback((on: boolean) => {
    const v: Status = on ? "granted" : "denied";
    setStatus(v);
    storage.setItem(KEY, v);
  }, []);

  return (
    <AiConsentCtx.Provider value={{ status, loaded, granted: status === "granted", setConsent }}>{children}</AiConsentCtx.Provider>
  );
}

export function useAiConsent() {
  const ctx = useContext(AiConsentCtx);
  if (!ctx) throw new Error("useAiConsent outside AiConsentProvider");
  return ctx;
}
