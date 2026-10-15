import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Platform } from "react-native";

import { api, setApiToken, setUnauthorizedHandler, type User } from "@/src/api";
import { queryClient } from "@/src/query-client";
import { storage } from "@/src/utils/storage";

WebBrowser.maybeCompleteAuthSession();

const TOKEN_KEY = "auth_token";
const AUTH_BASE = "https://auth.emergentagent.com/";

// Capture web URL before the router can rewrite it on redirect.
const initialWebUrl = Platform.OS === "web" && typeof window !== "undefined" ? window.location.href : null;

const extractSessionId = (url?: string | null) => url?.match(/[?#&]session_id=([^&#]+)/)?.[1] ?? null;

type AuthCtx = {
  user: User | null;
  loading: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);

function cleanWebUrl() {
  if (Platform.OS !== "web") return;
  const url = new URL(window.location.href);
  url.searchParams.delete("session_id");
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  hash.delete("session_id");
  const h = hash.toString();
  window.history.replaceState(window.history.state, "", url.pathname + url.search + (h ? `#${h}` : ""));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const sent = useRef(new Set<string>());

  const clear = useCallback(async () => {
    await storage.secureRemove(TOKEN_KEY);
    setApiToken(null);
    queryClient.clear();
    setUser(null);
  }, []);

  const exchange = useCallback(async (sessionId: string) => {
    if (sent.current.has(sessionId)) return;
    sent.current.add(sessionId);
    const res = await api<{ session_token: string; user: User }>("/auth/session", {
      method: "POST",
      body: { session_id: sessionId },
    });
    await storage.secureSet(TOKEN_KEY, res.session_token);
    setApiToken(res.session_token);
    setUser(res.user);
    cleanWebUrl();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clear();
    });
    let mounted = true;
    (async () => {
      try {
        const startUrl = Platform.OS === "web" ? initialWebUrl : await Linking.getInitialURL();
        const sid = extractSessionId(startUrl);
        if (sid) {
          await exchange(sid);
          return;
        }
        const saved = await storage.secureGet<string | null>(TOKEN_KEY, null);
        if (saved) {
          setApiToken(saved);
          const me = await api<User>("/auth/me");
          if (mounted) setUser(me);
        }
      } catch {
        await clear();
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    const sub =
      Platform.OS !== "web"
        ? Linking.addEventListener("url", ({ url }) => {
            const sid = extractSessionId(url);
            if (sid) exchange(sid).catch(() => {});
          })
        : null;
    return () => {
      mounted = false;
      sub?.remove();
    };
  }, [exchange, clear]);

  const signIn = useCallback(async () => {
    if (Platform.OS === "web") {
      const redirect = window.location.origin + "/";
      window.location.href = `${AUTH_BASE}?redirect=${encodeURIComponent(redirect)}`;
      return;
    }
    const redirect = Linking.createURL("");
    let captured: string | null = null;
    const sub = Linking.addEventListener("url", ({ url }) => {
      captured = url;
    });
    try {
      const result = await WebBrowser.openAuthSessionAsync(
        `${AUTH_BASE}?redirect=${encodeURIComponent(redirect)}`,
        redirect,
      );
      const url = (result.type === "success" ? result.url : null) ?? captured ?? (await Linking.getInitialURL());
      const sid = extractSessionId(url);
      if (sid) await exchange(sid);
    } finally {
      sub.remove();
    }
  }, [exchange]);

  const signOut = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {}
    await clear();
  }, [clear]);

  return <Ctx.Provider value={{ user, loading, signIn, signOut }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth outside AuthProvider");
  return ctx;
}
