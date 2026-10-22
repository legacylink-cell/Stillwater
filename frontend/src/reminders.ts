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

// Messages follow what the person told us in "About me".
const DAILY: Record<string, string[]> = {
  parenting: ["A few quiet minutes for you, before everyone needs you.", "You care for everyone. Who cares for you? Five minutes, just yours."],
  sleep: ["Your body remembers rest. A slow few minutes helps tonight's sleep.", "Ease into the day gently. Breathe with Stillwater."],
  stress: ["Pause. One slow breath changes the next hour.", "Your shoulders called. They'd like to drop a little."],
  focus: ["Clear the noise for five minutes, then come back sharper.", "One thing at a time. Start with this breath."],
  connection: ["Come back to yourself first. Then to the people you love.", "Presence is a gift. Practice it for five minutes."],
  grief: ["Be gentle with yourself today. A soft few minutes is here.", "However today feels, you don't have to hold it alone."],
  default: ["Your quiet minutes are waiting.", "A slow breath, a softer day. Shall we?", "Come back to now. Just a few minutes."],
};
const CHECKIN = ["How are you, really?", "Before the day ends: how are you feeling?", "One tap: how was today, really?"];

const pick = (arr: string[], i: number) => arr[i % arr.length];
const at = (day: number, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  d.setDate(d.getDate() + day);
  d.setHours(h, m, 0, 0);
  return d;
};

// Schedules the next 7 days so the wording can vary; refreshed whenever the app opens.
export async function scheduleReminders(p: ReminderPrefs, reasons: string[] = []) {
  if (!remindersSupported) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  const pool = reasons.flatMap((r) => DAILY[r] ?? []);
  const daily = pool.length ? pool : DAILY.default;
  const now = Date.now();
  for (let day = 0; day < 7; day++) {
    if (p.daily) {
      const when = at(day, p.dailyTime);
      if (when.getTime() > now)
        await Notifications.scheduleNotificationAsync({
          content: { title: "Stillwater", body: pick(daily, day), data: { url: "/" } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
        });
    }
    if (p.checkin) {
      const when = at(day, p.checkinTime);
      if (when.getTime() > now)
        await Notifications.scheduleNotificationAsync({
          content: { title: "Stillwater check-in", body: pick(CHECKIN, day), data: { url: "/checkin" } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
        });
    }
  }
}

export async function saveReminders(p: ReminderPrefs, reasons: string[] = []) {
  await storage.setItem(KEY, JSON.stringify(p));
  await scheduleReminders(p, reasons);
}

export async function clearReminders() {
  await storage.removeItem(KEY);
  if (remindersSupported) await Notifications.cancelAllScheduledNotificationsAsync();
}
