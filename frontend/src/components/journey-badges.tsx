import { Feather } from "@react-native-vector-icons/feather";
import { Text, View } from "react-native";

import type { Stats } from "@/src/api";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

type FeatherName = "feather" | "sunrise" | "droplet" | "moon" | "star" | "award" | "clock" | "heart";

export type Badge = { id: string; icon: FeatherName; title: string; goal: string; earned: (s: Stats) => boolean };

export const BADGES: Badge[] = [
  { id: "first", icon: "feather", title: "First breath", goal: "Finish 1 session", earned: (s) => s.total_sessions >= 1 },
  { id: "streak3", icon: "sunrise", title: "3 days of calm", goal: "3-day streak", earned: (s) => s.longest_streak >= 3 },
  { id: "streak7", icon: "droplet", title: "7 days of calm", goal: "7-day streak", earned: (s) => s.longest_streak >= 7 },
  { id: "streak30", icon: "moon", title: "A month of calm", goal: "30-day streak", earned: (s) => s.longest_streak >= 30 },
  { id: "sessions10", icon: "star", title: "10 sessions", goal: "Finish 10 sessions", earned: (s) => s.total_sessions >= 10 },
  { id: "sessions50", icon: "award", title: "50 sessions", goal: "Finish 50 sessions", earned: (s) => s.total_sessions >= 50 },
  { id: "minutes60", icon: "clock", title: "1 calm hour", goal: "60 minutes total", earned: (s) => s.total_minutes >= 60 },
  { id: "minutes300", icon: "heart", title: "5 calm hours", goal: "300 minutes total", earned: (s) => s.total_minutes >= 300 },
];

/** Badges earned by going from `prev` to `next` stats (e.g. by the session just saved). */
export function newlyEarned(prev?: Stats, next?: Stats): Badge[] {
  if (!prev || !next) return [];
  return BADGES.filter((b) => b.earned(next) && !b.earned(prev));
}

export function JourneyBadges({ stats }: { stats?: Stats }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const earnedCount = stats ? BADGES.filter((b) => b.earned(stats)).length : 0;

  return (
    <View testID="journey-badges">
      <View style={styles.headRow}>
        <Text style={styles.section}>Milestones</Text>
        <Text style={styles.count} testID="journey-badges-count">{earnedCount} of {BADGES.length}</Text>
      </View>
      <View style={styles.grid}>
        {BADGES.map((b) => {
          const on = !!stats && b.earned(stats);
          return (
            <View key={b.id} style={styles.cell} testID={`badge-${b.id}-${on ? "earned" : "locked"}`}>
              <View style={[styles.circle, on ? styles.circleOn : styles.circleOff]}>
                <Feather name={b.icon} size={20} color={on ? colors.onBrandPrimary : colors.muted} />
              </View>
              <Text style={[styles.title, !on && styles.dim]} numberOfLines={2}>{b.title}</Text>
              {!on ? <Text style={styles.goal} numberOfLines={2}>{b.goal}</Text> : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  headRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginTop: spacing["2xl"], marginBottom: spacing.md },
  section: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  count: { fontSize: 13, color: c.muted },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: spacing.lg },
  cell: { width: "25%", alignItems: "center", paddingHorizontal: spacing.xs },
  circle: { width: 52, height: 52, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", marginBottom: spacing.sm },
  circleOn: { backgroundColor: c.brandPrimary },
  circleOff: { backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border, borderStyle: "dashed" },
  title: { fontSize: 12, fontWeight: "600", color: c.onSurface, textAlign: "center" },
  dim: { color: c.onSurfaceSecondary, fontWeight: "500" },
  goal: { fontSize: 10, color: c.muted, textAlign: "center", marginTop: 2 },
}));
