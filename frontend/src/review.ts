import * as StoreReview from "expo-store-review";
import { Platform } from "react-native";

import { storage } from "@/src/utils/storage";

const KEY = "review_prompted";
const AFTER_SESSIONS = 5;

/**
 * Ask once for an App Store rating, right after a calm, completed session once the person
 * has finished 5. Uses Apple's own rating sheet (Apple decides whether it actually appears).
 */
export async function maybeAskForReview(totalSessions?: number) {
  if (Platform.OS === "web" || !totalSessions || totalSessions < AFTER_SESSIONS) return;
  try {
    if (await storage.getItem<boolean>(KEY, false)) return;
    if (!(await StoreReview.hasAction())) return;
    await storage.setItem(KEY, true);
    setTimeout(() => {
      StoreReview.requestReview().catch((e) => console.warn("[Review] requestReview failed:", e));
    }, 1800);
  } catch (e) {
    console.warn("[Review] prompt check failed:", e);
  }
}
