import { Feather } from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Text, View } from "react-native";

import { api, tzOffset } from "@/src/api";
import { makeStyles, radius, spacing, useTheme, fonts } from "@/src/theme";

type Reflection = {
  days: { date: string; minutes: number }[];
  total_minutes: number;
  sessions: number;
  active_days: number;
  moods: { mood: string; count: number }[];
  top_mood: string | null;
  best_day: string | null;
  note: string;
};

// Journey → "Your week": minutes per day, moods that showed up, and a gentle note.
export function WeeklyReflection() {
  const styles = useStyles();
  const { colors } = useTheme();
  const q = useQuery({ queryKey: ["reflection"], queryFn: () => api<Reflection>(`/reflection/week?tz_offset_min=${tzOffset()}`) });
  if (!q.data) return null;
  const r = q.data;
  const max = Math.max(10, ...r.days.map((d) => d.minutes));

  return (
    <View style={styles.card} testID="weekly-reflection">
      <View style={styles.head}>
        <Text style={styles.title}>Your week</Text>
        <Text style={styles.meta} testID="weekly-reflection-summary">
          {r.total_minutes} min · {r.active_days} of 7 days
        </Text>
      </View>
      <View style={styles.bars}>
        {r.days.map((d) => {
          const isBest = d.date === r.best_day && d.minutes > 0;
          return (
            <View key={d.date} style={styles.barCol}>
              <View style={styles.barTrack}>
                <View style={[styles.bar, { height: `${Math.max(d.minutes ? 8 : 0, (d.minutes / max) * 100)}%` }, isBest && { backgroundColor: colors.brandPrimary }]} />
              </View>
              <Text style={[styles.day, isBest && { color: colors.brandPrimary }]}>{format(parseISO(d.date), "EEEEE")}</Text>
            </View>
          );
        })}
      </View>
      {r.moods.length ? (
        <View style={styles.moods}>
          {r.moods.map((m) => (
            <View key={m.mood} style={[styles.mood, m.mood === r.top_mood && styles.moodTop]}>
              <Text style={[styles.moodText, m.mood === r.top_mood && styles.moodTextTop]}>
                {m.mood.charAt(0).toUpperCase() + m.mood.slice(1)} · {m.count}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.noteRow}>
        <Feather name="feather" size={16} color={colors.brandPrimary} style={{ marginTop: 2 }} />
        <Text style={styles.note} testID="weekly-reflection-note">{r.note}</Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { padding: spacing.lg, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, marginTop: spacing.lg, gap: spacing.md },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  title: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface },
  meta: { fontSize: 13, color: c.muted, fontWeight: "600" },
  bars: { flexDirection: "row", justifyContent: "space-between", height: 96, gap: spacing.xs },
  barCol: { flex: 1, alignItems: "center", gap: spacing.xs },
  barTrack: { flex: 1, width: 18, borderRadius: 9, backgroundColor: c.border, justifyContent: "flex-end", overflow: "hidden" },
  bar: { width: 18, borderRadius: 9, backgroundColor: c.brandSecondary },
  day: { fontSize: 12, fontWeight: "600", color: c.muted },
  moods: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  mood: { paddingHorizontal: spacing.md, height: 30, borderRadius: radius.pill, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, justifyContent: "center" },
  moodTop: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  moodText: { fontSize: 12, fontWeight: "600", color: c.onSurfaceSecondary },
  moodTextTop: { color: c.onBrandPrimary },
  noteRow: { flexDirection: "row", gap: spacing.sm },
  note: { flex: 1, fontSize: 14, lineHeight: 21, color: c.onSurfaceSecondary },
}));
