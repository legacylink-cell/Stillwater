import * as AppleAuthentication from "expo-apple-authentication";
import * as LocalAuthentication from "expo-local-authentication";
import { clearReminders } from "@/src/reminders";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";

import { api, setApiToken, setUnauthorizedHandler, type User } from "@/src/api";
import { queryClient } from "@/src/query-client";
import { storage } from "@/src/utils/storage";

const TOKEN_KEY = "auth_token";
const FACEID_KEY = "faceid_enabled";
const RELOCK_AFTER_MS = 5 * 60 * 1000; // ask for Face ID again after 5 minutes away

type AuthResponse = { session_token: string; user: User };

type AuthCtx = {
  user: User | null;
  loading: boolean;
  locked: boolean;
  biometricLabel: string;
  faceIdEnabled: boolean;
  unlock: () => Promise<boolean>;
  setFaceIdEnabled: (on: boolean) => Promise<boolean>;
  signInEmail: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  signInApple: (identityToken: string, fullName?: string | null, email?: string | null) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  guest: boolean;
  continueAsGuest: () => void;
  exitGuest: () => void;
  refreshUser: () => Promise<void>;
};

const GUEST_KEY = "guest_mode";

const Ctx = createContext<AuthCtx | null>(null);

async function biometricsReady() {
  if (Platform.OS === "web") return false;
  return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);
  const [faceIdEnabled, setFaceIdState] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState("Face ID");
  const backgroundedAt = useRef<number | null>(null);
  const [guest, setGuest] = useState(false);

  const continueAsGuest = useCallback(() => {
    storage.setItem(GUEST_KEY, true);
    setGuest(true);
  }, []);
  const exitGuest = useCallback(() => {
    storage.removeItem(GUEST_KEY);
    setGuest(false);
  }, []);

  const clear = useCallback(async () => {
    await storage.secureRemove(TOKEN_KEY);
    setApiToken(null);
    queryClient.clear();
    setLocked(false);
    setUser(null);
  }, []);

  const loadMe = useCallback(async () => {
    try {
      setUser(await api<User>("/auth/me"));
    } catch {
      await clear();
    }
  }, [clear]);

  // Sign-in stores the token first, then sets the user; the root layout gate changes the screen.
  const finishAuth = useCallback(async (res: AuthResponse) => {
    await storage.secureSet(TOKEN_KEY, res.session_token);
    setApiToken(res.session_token);
    storage.removeItem(GUEST_KEY);
    setGuest(false);
    setUser(res.user);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clear();
    });
    (async () => {
      try {
        if (Platform.OS !== "web") {
          const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
          setBiometricLabel(
            types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)
              ? "Face ID"
              : Platform.OS === "ios"
                ? "Touch ID"
                : "fingerprint",
          );
        }
        const enabled = !!(await storage.getItem<boolean>(FACEID_KEY, false)) && (await biometricsReady());
        setFaceIdState(enabled);
        const saved = await storage.secureGet<string | null>(TOKEN_KEY, null);
        if (saved) {
          setApiToken(saved);
          if (enabled) setLocked(true);
          else await loadMe();
        } else if (await storage.getItem<boolean>(GUEST_KEY, false)) {
          setGuest(true);
        }
      } catch {
        await clear();
      } finally {
        setLoading(false);
      }
    })();
  }, [clear, loadMe]);

  // Re-lock when returning after a while.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "background") backgroundedAt.current = Date.now();
      if (st === "active" && backgroundedAt.current && faceIdEnabled && user) {
        if (Date.now() - backgroundedAt.current > RELOCK_AFTER_MS) setLocked(true);
        backgroundedAt.current = null;
      }
    });
    return () => sub.remove();
  }, [faceIdEnabled, user]);

  const unlock = useCallback(async () => {
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: "Unlock Stillwater", fallbackLabel: "Use passcode" });
    if (!r.success) return false;
    setLocked(false);
    if (!user) await loadMe();
    return true;
  }, [user, loadMe]);

  const setFaceIdEnabled = useCallback(async (on: boolean) => {
    if (on) {
      if (!(await biometricsReady())) return false;
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: "Turn on quick unlock" });
      if (!r.success) return false;
    }
    await storage.setItem(FACEID_KEY, on);
    setFaceIdState(on);
    return true;
  }, []);

  const signInEmail = useCallback(
    async (email: string, password: string) =>
      finishAuth(await api<AuthResponse>("/auth/login", { method: "POST", body: { email, password } })),
    [finishAuth],
  );

  const register = useCallback(
    async (name: string, email: string, password: string) =>
      finishAuth(await api<AuthResponse>("/auth/register", { method: "POST", body: { name, email, password } })),
    [finishAuth],
  );

  const signInApple = useCallback(
    async (identityToken: string, fullName?: string | null, email?: string | null) =>
      finishAuth(
        await api<AuthResponse>("/auth/apple", {
          method: "POST",
          body: { identity_token: identityToken, full_name: fullName || null, email: email || null },
        }),
      ),
    [finishAuth],
  );

  // Apple users re-confirm with Apple so the backend can revoke their Sign in with Apple tokens.
  const deleteAccount = useCallback(async () => {
    let code: string | null = null;
    if (user?.apple_linked && Platform.OS === "ios" && (await AppleAuthentication.isAvailableAsync())) {
      const cred = await AppleAuthentication.signInAsync();
      code = cred.authorizationCode;
    }
    await api("/auth/delete-account", { method: "POST", body: { apple_authorization_code: code } });
    await clearReminders().catch(() => {});
    await storage.removeItem(FACEID_KEY);
    setFaceIdState(false);
    await clear();
  }, [user, clear]);

  const signOut = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {}
    await clear();
  }, [clear]);

  return (
    <Ctx.Provider
      value={{ user, loading, locked, biometricLabel, faceIdEnabled, unlock, setFaceIdEnabled, signInEmail, register, signInApple, signOut, deleteAccount, guest, continueAsGuest, exitGuest, refreshUser: loadMe }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth outside AuthProvider");
  return ctx;
}
