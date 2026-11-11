import * as Notifications from "expo-notifications";
import { Linking, Platform } from "react-native";

import { storage } from "@/src/utils/storage";

// Private, on-device reminders (no server): a daily practice nudge and an evening check-in.
export type ReminderPrefs = { daily: boolean; dailyTime: string; checkin: boolean; checkinTime: string };
export const DEFAULT_REMINDERS: ReminderPrefs = { daily: false, dailyTime: "08:00", checkin: false, checkinTime: "21:00" };
export const DAILY_TIMES = ["07:00", "08:00", "12:30", "18:00", "21:00"];
export const CHECKIN_TIMES = ["19:00", "20:00", "21:00", "22:00"];
export const remindersSupported = Platform.OS !== "web";
const KEY = "reminders_v1";

if (remindersSupported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

export const loadReminders = async (): Promise<ReminderPrefs> => {
  const raw = await storage.getItem<string>(KEY, "");
  try {
    return raw ? { ...DEFAULT_REMINDERS, ...JSON.parse(raw) } : DEFAULT_REMINDERS;
  } catch {
    return DEFAULT_REMINDERS;
  }
};

export type PermissionResult = "granted" | "denied" | "blocked";

// Ask only after the person turns a reminder on. Respects "don't ask again".
export async function ensurePermission(): Promise<PermissionResult> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return "granted";
  if (!cur.canAskAgain) return "blocked";
  const next = await Notifications.requestPermissionsAsync();
  if (next.granted) return "granted";
  return next.canAskAgain ? "denied" : "blocked";
}

export const openSettings = () => Linking.openSettings();

const pick = (arr: string[], i: number) => arr[i % arr.length];
const at = (day: number, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  d.setDate(d.getDate() + day);
  d.setHours(h, m, 0, 0);
  return d;
};

// ---------- Smart, rotating messages ----------
// Each person gets a mix matched to their "About me" (reasons, role, kids, style), the time they chose and
// the sounds they use. Messages rotate and don't repeat until the pool is used up.
type Msg = { title?: string; body: string; url?: string };
export type ReminderContext = {
  reasons?: string[];
  kids?: { name: string; age: number }[];
  style?: string | null;
  name?: string | null;
};

const BY_REASON: Record<string, Msg[]> = {
  stress: [
    { body: "Pause. One slow breath changes the next hour.", url: "/breathe" },
    { body: "Your shoulders called. They'd like to drop a little." },
    { body: "Busy day? Three minutes of quiet still counts.", url: "/generate?mood=Overwhelmed" },
    { body: "Feeling wound up? Alpha waves can help you settle.", url: "/sounds?wave=alpha" },
    { body: "Unclench your jaw. Soften your hands. Now, one breath.", url: "/breathe" },
    { body: "Worry is loud. A few slow minutes make it quieter.", url: "/generate?mood=Anxious" },
  ],
  sleep: [
    { body: "Your body remembers rest. A slow few minutes helps tonight's sleep.", url: "/sounds?wave=delta" },
    { body: "Let tonight be easy. Delta sounds and soft pads are ready.", url: "/sounds?wave=delta" },
    { body: "Screens down, breath slow. Try 4-7-8 before bed.", url: "/breathe" },
    { body: "Rest is allowed here. A sleepy meditation is waiting.", url: "/generate?mood=Tired" },
    { body: "Racing mind at night? Theta waves help thoughts slow down.", url: "/sounds?wave=theta" },
  ],
  parenting: [
    { body: "A few quiet minutes for you, before everyone needs you." },
    { body: "You care for everyone. Who cares for you? Five minutes, just yours." },
    { body: "Calm parent, calmer home. One breath first.", url: "/breathe" },
    { body: "Hard moment today? Calm now is one tap away.", url: "/calm-now" },
  ],
  focus: [
    { body: "Clear the noise for five minutes, then come back sharper.", url: "/generate?mood=Unfocused" },
    { body: "One thing at a time. Start with this breath.", url: "/breathe" },
    { body: "Deep work ahead? Beta waves help you stay steady.", url: "/sounds?wave=beta" },
    { body: "Feeling foggy? Try 40 Hz gamma for clarity.", url: "/sounds?wave=gamma" },
  ],
  connection: [
    { body: "Come back to yourself first. Then to the people you love." },
    { body: "Presence is a gift. Practice it for five minutes." },
    { body: "Who made you smile lately? Sit with that for a moment.", url: "/generate?mood=Grateful" },
  ],
  grief: [
    { body: "Be gentle with yourself today. A soft few minutes is here." },
    { body: "However today feels, you don't have to hold it alone." },
    { body: "Heavy day? Slow breathing can carry some of the weight.", url: "/breathe" },
    { body: "It's okay to rest. A kind meditation is waiting.", url: "/generate?mood=Sad" },
  ],
};
const BY_TIME: Record<"morning" | "midday" | "evening" | "night", Msg[]> = {
  morning: [
    { body: "Good morning. Start the day from calm, not rush." },
    { body: "Before the day begins: three slow breaths.", url: "/breathe" },
    { body: "Set the tone for today with a few quiet minutes." },
  ],
  midday: [
    { body: "Halfway through the day. Time for a calm reset.", url: "/breathe" },
    { body: "A short pause now makes the afternoon lighter." },
    { body: "Lunch break calm: five minutes, eyes closed." },
  ],
  evening: [
    { body: "The day is done. Let it go, slowly." },
    { body: "Wind down with rain, ocean or soft pads.", url: "/sounds" },
    { body: "Evening calm: a meditation written for how today felt." },
  ],
  night: [
    { body: "Time to rest. Delta waves help you drift off.", url: "/sounds?wave=delta" },
    { body: "Lights low, breath slow. Sleep is close.", url: "/breathe" },
    { body: "Let your mind float. Sleep music is ready.", url: "/sounds?wave=delta" },
  ],
};
const GENERAL: Msg[] = [
  { body: "Your quiet minutes are waiting." },
  { body: "A slow breath, a softer day. Shall we?" },
  { body: "Come back to now. Just a few minutes." },
  { body: "Small moments of calm add up. Here's today's.", url: "/breathe" },
  { body: "Your favourites are ready to replay anytime.", url: "/journey" },
];
const STYLE_TAIL: Record<string, string> = {
  spiritual: " Breathe in peace.",
  practical: " Five minutes, then back to it.",
};
const CHECKIN = [
  "How are you, really?",
  "Before the day ends: how are you feeling?",
  "One tap: how was today, really?",
  "Check in with yourself. How's your heart today?",
  "What did today ask of you? Tell Stillwater.",
  "Name today's feeling. It helps it soften.",
];

const slot = (hhmm: string) => {
  const h = Number(hhmm.split(":")[0]);
  return h < 11 ? "morning" : h < 16 ? "midday" : h < 21 ? "evening" : "night";
};
const hash = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7);

function buildPool(p: ReminderPrefs, ctx: ReminderContext, lastWave: string | null): Msg[] {
  const pool: Msg[] = [];
  for (const r of ctx.reasons ?? []) pool.push(...(BY_REASON[r] ?? []));
  pool.push(...BY_TIME[slot(p.dailyTime)]);
  const kids = (ctx.kids ?? []).filter((k) => k.name);
  if (kids.length) {
    const k = kids[0].name;
    pool.push(
      { body: `Bedtime with ${k}? A calm story is one tap away.`, url: "/kids" },
      { body: `Balloon breaths with ${k} make winding down fun.`, url: "/kids-breathing?game=balloon" },
      { body: "Big feelings today? Calm now helps little ones settle.", url: "/calm-now" },
    );
  }
  if (lastWave) {
    pool.push({ body: "Your favourite sound is ready when you are.", url: `/sounds?wave=${lastWave}` });
  }
  if (!pool.length || !(ctx.reasons ?? []).length) pool.push(...GENERAL);
  const first = ctx.name?.trim().split(" ")[0];
  return pool.map((m, i) => ({
    ...m,
    title: first && i % 3 === 0 ? `${first}, a moment for you` : "Stillwater",
    body: m.body + (ctx.style && STYLE_TAIL[ctx.style] && i % 2 === 0 ? STYLE_TAIL[ctx.style] : ""),
  }));
}

// Schedules the next 7 days with varied wording; refreshed whenever the app opens.
export async function scheduleReminders(p: ReminderPrefs, ctx: ReminderContext = {}) {
  if (!remindersSupported) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  const lastWave = await storage.getItem<string | null>("last_wave", null);
  const pool = buildPool(p, ctx, lastWave);
  // A stable per-person order; each calendar day takes the next message, so rescheduling on every
  // app open never changes a day's message and consecutive days always differ.
  const unique = [...new Map(pool.map((m) => [m.body, m])).values()];
  const salt = hash(ctx.name ?? "") ^ hash((ctx.reasons ?? []).join());
  const ordered = unique.sort((x, y) => (hash(x.body) ^ salt) - (hash(y.body) ^ salt));
  // Local calendar day number, so the rotation follows the person's own days (not UTC).
  const dayNo = (d: Date) => Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000 - d.getTimezoneOffset() / 1440);
  const now = Date.now();
  for (let day = 0; day < 7; day++) {
    if (p.daily) {
      const when = at(day, p.dailyTime);
      if (when.getTime() > now) {
        const m = ordered[dayNo(when) % ordered.length];
        await Notifications.scheduleNotificationAsync({
          content: { title: m.title ?? "Stillwater", body: m.body, data: { url: m.url ?? "/" } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
        });
      }
    }
    if (p.checkin) {
      const when = at(day, p.checkinTime);
      if (when.getTime() > now)
        await Notifications.scheduleNotificationAsync({
          content: { title: "Stillwater check-in", body: pick(CHECKIN, dayNo(when)), data: { url: "/checkin" } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
        });
    }
  }
}

export async function saveReminders(p: ReminderPrefs, ctx: ReminderContext = {}) {
  await storage.setItem(KEY, JSON.stringify(p));
  await scheduleReminders(p, ctx);
}

export async function clearReminders() {
  await storage.removeItem(KEY);
  if (remindersSupported) await Notifications.cancelAllScheduledNotificationsAsync();
}
