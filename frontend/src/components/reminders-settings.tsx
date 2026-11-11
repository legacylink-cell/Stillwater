import { Feather } from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Switch, Text, View } from "react-native";

import { api, type AboutMe } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Press } from "@/src/components/press";
import {
  CHECKIN_TIMES,
  DAILY_TIMES,
  DEFAULT_REMINDERS,
  ensurePermission,
  loadReminders,
  openSettings,
  remindersSupported,
  saveReminders,
  type ReminderPrefs,
} from "@/src/reminders";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

const label = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

// Profile → Reminders: on-device daily nudge + evening check-in.
export function Reminders() {
  const styles = useStyles();
  const { colors } = useTheme();
  const about = useQuery({ queryKey: ["about"], queryFn: () => api<AboutMe>("/me/about") });
  const { user } = useAuth();
  const [p, setP] = useState<ReminderPrefs>(DEFAULT_REMINDERS);
  const [blocked, setBlocked] = useState(false);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    loadReminders().then(setP);
  }, []);

  if (!remindersSupported) return null;

  const update = async (next: ReminderPrefs, turningOn: boolean) => {
    if (turningOn) {
      const res = await ensurePermission();
      setBlocked(res === "blocked");
      setDenied(res === "denied");
      if (res !== "granted") return;
    }
    setP(next);
    saveReminders(next, { ...(about.data ?? {}), name: user?.name });
  };

  const Times = ({ times, value, onPick, id }: { times: string[]; value: string; onPick: (t: string) => void; id: string }) => (
    <View style={styles.times}>
      {times.map((t) => (
        <Press key={t} testID={`${id}-${t.replace(":", "")}`} style={[styles.time, value === t && styles.timeOn]} onPress={() => onPick(t)}>
          <Text style={[styles.timeText, value === t && styles.timeTextOn]}>{label(t)}</Text>
        </Press>
      ))}
    </View>
  );

  return (
    <>
      <Text style={styles.section}>Reminders</Text>
      <View style={styles.list} testID="profile-reminders">
        <View style={styles.row}>
          <Feather name="bell" size={18} color={colors.brandPrimary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.rowLabel}>Daily practice reminder</Text>
            <Text style={styles.sub}>A gentle nudge, worded around what matters to you</Text>
          </View>
          <Switch testID="reminder-daily-switch" value={p.daily} onValueChange={(on) => update({ ...p, daily: on }, on)}
            trackColor={{ true: colors.brandPrimary, false: colors.borderStrong }} thumbColor={colors.surface} />
        </View>
        {p.daily ? <Times id="reminder-daily-time" times={DAILY_TIMES} value={p.dailyTime} onPick={(t) => update({ ...p, dailyTime: t }, false)} /> : null}
        <View style={[styles.row, styles.border]}>
          <Feather name="message-circle" size={18} color={colors.brandPrimary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.rowLabel}>Evening check-in</Text>
            <Text style={styles.sub}>“How are you, really?” One tap, then a matching meditation</Text>
          </View>
          <Switch testID="reminder-checkin-switch" value={p.checkin} onValueChange={(on) => update({ ...p, checkin: on }, on)}
            trackColor={{ true: colors.brandPrimary, false: colors.borderStrong }} thumbColor={colors.surface} />
        </View>
        {p.checkin ? <Times id="reminder-checkin-time" times={CHECKIN_TIMES} value={p.checkinTime} onPick={(t) => update({ ...p, checkinTime: t }, false)} /> : null}
      </View>
      <Text style={styles.note}>{"Reminders stay on your phone. We'll ask permission when you switch one on."}</Text>
      {denied ? <Text style={styles.note} testID="reminder-denied">{"No problem. Switch it on again whenever you'd like reminders."}</Text> : null}
      {blocked ? (
        <Press testID="reminder-open-settings" style={styles.settings} onPress={openSettings}>
          <Text style={styles.settingsText}>Notifications are off for Stillwater. Open Settings</Text>
        </Press>
      ) : null}
    </>
  );
}

const useStyles = makeStyles((c) => ({
  section: { fontSize: 13, fontWeight: "600", color: c.muted, textTransform: "uppercase", letterSpacing: 1, marginTop: spacing.xl, marginBottom: spacing.sm },
  list: { borderRadius: radius.md, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 64, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  border: { borderTopWidth: 1, borderTopColor: c.divider },
  rowLabel: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  sub: { fontSize: 12, color: c.muted, marginTop: 2 },
  times: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  time: { minHeight: 40, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, justifyContent: "center" },
  timeOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  timeText: { fontSize: 13, fontWeight: "600", color: c.onSurface },
  timeTextOn: { color: c.onBrandPrimary },
  note: { fontSize: 12, color: c.muted, marginTop: spacing.sm, lineHeight: 17 },
  settings: { minHeight: 44, justifyContent: "center" },
  settingsText: { fontSize: 13, fontWeight: "600", color: c.brandPrimary, textDecorationLine: "underline" },
}));
