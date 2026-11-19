import { Feather } from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useRouter } from "expo-router";
import { Text, View } from "react-native";

import { api, tzOffset } from "@/src/api";
import { Press } from "@/src/components/press";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Trend = { weeks: { week_start: string; lighter: number; heavier: number; total: number }[]; total: number; note: string };

// Journey → "Mood over the weeks": check-ins per week, lighter (calm, grateful) stacked on heavier moods.
export function MoodTrend() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const q = useQuery({ queryKey: ["reflection", "trend"], queryFn: () => api<Trend>(`/checkins/trend?tz_offset_min=${tzOffset()}`) });
  if (!q.data) return null;
  const t = q.data;
  const max = Math.max(3, ...t.weeks.map((w) => w.total));
  const last = t.weeks.length - 1;

  return (
    <View style={styles.card} testID="mood-trend">
      <View style={styles.head}>
        <Text style={styles.title}>Mood over the weeks</Text>
        <Text style={styles.meta}>{t.total} {t.total === 1 ? "check-in" : "check-ins"}</Text>
      </View>
      {t.total ? (
        <>
          <View style={styles.chart}>
            {t.weeks.map((w, i) => (
              <View key={w.week_start} style={styles.col} testID={`mood-trend-week-${i}`}>
                <View style={styles.track}>
                  {w.lighter ? <View style={[styles.seg, { flex: w.lighter, backgroundColor: colors.brandPrimary }]} /> : null}
                  {w.heavier ? <View style={[styles.seg, { flex: w.heavier, backgroundColor: colors.brandSecondary }]} /> : null}
                  <View style={{ flex: max - w.total }} />
                </View>
                <Text style={[styles.label, i === last && styles.labelNow]}>{i === last ? "This wk" : format(parseISO(w.week_start), "MMM d")}</Text>
              </View>
            ))}
          </View>
          <View style={styles.legend}>
            <View style={[styles.dot, { backgroundColor: colors.brandPrimary }]} />
            <Text style={styles.legendText}>Lighter (calm, grateful)</Text>
            <View style={[styles.dot, { backgroundColor: colors.brandSecondary, marginLeft: spacing.md }]} />
            <Text style={styles.legendText}>Heavier</Text>
          </View>
        </>
      ) : (
        <Press testID="mood-trend-checkin" style={styles.cta} onPress={() => router.push("/checkin")}>
          <Text style={styles.ctaText}>Check in now</Text>
        </Press>
      )}
      <View style={styles.noteRow}>
        <Feather name="feather" size={16} color={colors.brandPrimary} style={{ marginTop: 2 }} />
        <Text style={styles.note} testID="mood-trend-note">{t.note}</Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { padding: spacing.lg, borderRadius: radius.lg, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, marginTop: spacing.lg, gap: spacing.md },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  title: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface, flexShrink: 1 },
  meta: { fontSize: 13, color: c.muted, fontWeight: "600" },
  chart: { flexDirection: "row", justifyContent: "space-between", height: 120, gap: spacing.xs },
  col: { flex: 1, alignItems: "center", gap: spacing.xs },
  track: { flex: 1, width: 22, borderRadius: 11, backgroundColor: c.border, overflow: "hidden", flexDirection: "column-reverse" },
  seg: { width: 22 },
  label: { fontSize: 12, fontWeight: "600", color: c.onSurfaceSecondary },
  labelNow: { color: c.brandPrimary },
  legend: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing.xs },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 12, color: c.onSurfaceSecondary },
  cta: { alignSelf: "flex-start", minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: c.brandPrimary, justifyContent: "center" },
  ctaText: { color: c.onBrandPrimary, fontSize: 15, fontWeight: "600" },
  noteRow: { flexDirection: "row", gap: spacing.sm },
  note: { flex: 1, fontSize: 14, lineHeight: 21, color: c.onSurfaceSecondary },
}));
