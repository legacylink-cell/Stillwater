import { fetch as expoFetch } from "expo/fetch";

export const API_URL = `${process.env.EXPO_PUBLIC_BACKEND_URL}/api`;

let token: string | null = null;
let onUnauthorized: () => void = () => {};

export function setApiToken(t: string | null) {
  token = t;
}
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

function headers() {
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: opts.method ?? "GET",
    headers: headers(),
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401) {
    if (path.startsWith("/auth/login") || path.startsWith("/auth/apple")) {
      throw new Error((await res.json().catch(() => ({})))?.detail || "Sign-in failed");
    }
    onUnauthorized();
    throw new Error("Your session has ended. Please sign in again.");
  }
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({})))?.detail;
    throw new Error(typeof detail === "string" ? detail : `Request failed (${res.status})`);
  }
  return res.json();
}

export type User = { user_id: string; email?: string | null; name: string; picture?: string | null; apple_linked?: boolean; has_about?: boolean; promo_premium_until?: string | null; is_admin?: boolean };

export type PromoRedemption = { user_id: string; name: string; email?: string | null; redeemed_at: string; revoked: boolean; active: boolean };
export type PromoCode = { code: string; days: number; max_uses: number; uses: number; active: boolean; redemptions: PromoRedemption[] };

export type AdminUser = { user_id: string; name: string; email?: string | null; signed_in_with: "Apple" | "Email"; created_at: string; last_active: string | null; active_7d: boolean; plan: "subscription" | "promo" | "free" | "unknown" };
export type AdminUsers = { total: number; new_7d: number; active_7d: number; active_30d: number; subscribers: number; promo: number; users: AdminUser[] };

export type AboutMe = {
  reasons: ("stress" | "sleep" | "parenting" | "focus" | "connection" | "grief")[];
  role: string | null;
  weighs: string | null;
  whole: string | null;
  style: "gentle" | "direct" | "spiritual" | "practical" | null;
  kids: { name: string; age: number }[];
};
export type MedSession = {
  id: string;
  kind: "meditation" | "breathing" | "ai" | "brainwave";
  title: string;
  duration_sec: number;
  mood?: string | null;
  script_id?: string | null;
  audience?: "adult" | "kids";
  completed_at: string;
};
export type Stats = {
  current_streak: number;
  longest_streak: number;
  total_minutes: number;
  total_sessions: number;
  today_done: boolean;
};
export type Script = {
  id: string;
  series_id?: string | null;
  chapter?: number | null;
  mood: string;
  duration_min: number;
  title: string;
  content: string;
  audience?: "adult" | "kids";
  favorite?: boolean;
  free_try?: boolean;
  created_at?: string;
};

export const tzOffset = () => -new Date().getTimezoneOffset();

export type Usage = { free_tries_used: number; free_tries_limit: number; month_used: number; month_limit: number; resets_on: string };

export class LimitError extends Error {
  constructor(message: string, public status: 402 | 429) {
    super(message);
  }
}

export async function streamMeditation(
  body: { mood: string; duration_min: number; note?: string; audience?: "adult" | "kids"; free_try?: boolean; continue_from?: string },
  onDelta: (text: string) => void,
): Promise<Script> {
  const res = await expoFetch(`${API_URL}/meditations/generate`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
  });
  if (res.status === 401) {
    onUnauthorized();
    throw new Error("Your session has ended. Please sign in again.");
  }
  if (res.status === 402 || res.status === 429) {
    const j = await res.json().catch(() => ({}));
    throw new LimitError(j?.detail ?? "You've reached your limit.", res.status);
  }
  if (!res.ok || !res.body) throw new Error(`Generation failed (${res.status})`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const events = buf.split("\n\n");
    buf = events.pop() ?? "";
    for (const ev of events) {
      const line = ev.split("\n").find((l) => l.startsWith("data: "));
      if (!line) continue;
      const msg = JSON.parse(line.slice(6));
      if (msg.type === "delta") onDelta(msg.text);
      else if (msg.type === "done") return msg.script as Script;
      else if (msg.type === "error") throw new Error("The guide couldn't write your meditation. Please try again.");
    }
  }
  throw new Error("Connection closed early. Please try again.");
}
