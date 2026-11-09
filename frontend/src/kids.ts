import type { Href } from "expo-router";

import type { Script } from "@/src/api";

// Replays a saved story as a session; its voice is cached, so nothing is regenerated.
export function storySessionHref(s: Script): Href {
  return {
    pathname: "/session",
    params: {
      minutes: String(s.duration_min),
      kind: "ai",
      title: s.title,
      scriptId: s.id,
      mood: s.mood,
      audience: s.audience ?? "kids",
      ambient: "lullaby",
    },
  };
}

/** Replays any saved meditation or story (grown-up or kids). Replays never create a new script. */
export function replayHref(s: Script): Href {
  if (s.audience === "kids") return storySessionHref(s);
  return { pathname: "/session", params: { minutes: String(s.duration_min), kind: "ai", title: s.title, scriptId: s.id, mood: s.mood } };
}

export const KIDS_FAVORITES_PATH = "/meditations?audience=kids&favorite=true";
