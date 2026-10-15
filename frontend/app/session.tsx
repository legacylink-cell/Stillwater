import { Feather } from "@react-native-vector-icons/feather";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, type Script } from "@/src/api";
import { Press } from "@/src/components/press";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

export default function Session() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ minutes: string; kind: string; title: string; scriptId?: string; mood?: string }>();
  const total = Math.max(1, parseInt(params.minutes ?? "5", 10)) * 60;

  const script = useQuery({
    queryKey: ["script", params.scriptId],
    queryFn: () => api<Script>(`/meditations/${params.scriptId}`),
    enabled: !!params.scriptId,
  });

  const [running, setRunning] = useState(false);
  const [spent, setSpent] = useState(0); // seconds elapsed
  const [done, setDone] = useState<null | { secs: number; ok: boolean }>(null);
  const anchor = useRef<{ at: number; base: number }>({ at: 0, base: 0 });
  const finished = useRef(false);

  const finish = async (secs: number) => {
    if (finished.current) return;
    finished.current = true;
    setRunning(false);
    if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (secs < 30) {
      router.back();
      return;
    }
    try {
      await api("/sessions", {
        method: "POST",
        body: {
          kind: params.kind ?? "meditation",
          title: script.data?.title ?? params.title ?? "Meditation",
          duration_sec: secs,
          mood: params.mood || null,
          script_id: params.scriptId || null,
        },
      });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["sessions"] });
      setDone({ secs, ok: true });
    } catch {
      setDone({ secs, ok: false });
    }
  };

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      const s = anchor.current.base + Math.floor((Date.now() - anchor.current.at) / 1000);
      setSpent(Math.min(s, total));
      if (s >= total) finish(total);
    }, 250);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, total]);

  const toggle = () => {
    if (!running) {
      anchor.current = { at: Date.now(), base: spent };
      if (Platform.OS !== "web" && spent === 0) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    setRunning((r) => !r);
  };

  const remaining = total - spent;
  const progress = spent / total;

  if (done) {
    return (
      <View style={[styles.root, styles.center, { paddingTop: insets.top, paddingBottom: insets.bottom + spacing.xl }]} testID="session-complete-screen">
        <Animated.View entering={FadeIn.duration(800)} style={styles.doneBox}>
          <View style={styles.doneIcon}><Feather name="check" size={28} color={colors.onBrandPrimary} /></View>
          <Text style={styles.doneTitle}>Well done.</Text>
          <Text style={styles.doneSub} testID="session-complete-message">
            {done.ok
              ? `${Math.round(done.secs / 60) || 1} mindful minutes added to your journey.`
              : "Your session finished, but we couldn't save it. Check your connection."}
          </Text>
          <Press testID="session-done-button" style={styles.primary} onPress={() => router.back()}>
            <Text style={styles.primaryText}>Return</Text>
          </Press>
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={styles.root} testID="session-screen">
      <LinearGradient colors={[colors.surface, colors.surfaceTertiary]} style={styles.fill} />
      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        <Press
          testID="session-close-button"
          style={styles.iconBtn}
          onPress={() => (spent >= 30 ? finish(spent) : router.back())}
          accessibilityLabel="End session"
        >
          <Feather name="x" size={22} color={colors.onSurface} />
        </Press>
        <Text style={styles.topTitle} numberOfLines={1} testID="session-title">
          {script.data?.title ?? params.title}
        </Text>
        <View style={{ width: 44 }} />
      </View>

      <View style={styles.timerWrap}>
        <Text style={styles.timer} testID="session-timer">{fmt(remaining)}</Text>
        <View style={styles.track}>
          <View style={[styles.bar, { width: `${progress * 100}%` }]} />
        </View>
      </View>

      {params.scriptId ? (
        <ScrollView style={styles.script} contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.xl }}>
          {script.isLoading ? (
            <ActivityIndicator color={colors.brandPrimary} />
          ) : script.isError ? (
            <Press testID="session-script-retry" onPress={() => script.refetch()}>
              <Text style={styles.err}>Unable to load your meditation. Tap to retry.</Text>
            </Press>
          ) : (
            <Text style={styles.scriptText} testID="session-script-text">{script.data?.content}</Text>
          )}
        </ScrollView>
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing["2xl"] }}>
          <Text style={styles.hint}>
            {running ? "Rest your attention on the breath. When the mind wanders, gently return." : "Find a comfortable seat. Begin when ready."}
          </Text>
        </View>
      )}

      <View style={[styles.controls, { paddingBottom: insets.bottom + spacing.xl }]}>
        <Press testID="session-play-pause-button" style={styles.play} onPress={toggle}>
          <Feather name={running ? "pause" : "play"} size={30} color={colors.onBrandPrimary} />
        </Press>
        {spent >= 30 && !running ? (
          <Press testID="session-finish-early-button" onPress={() => finish(spent)} style={styles.finishEarly}>
            <Text style={styles.finishEarlyText}>Finish & save</Text>
          </Press>
        ) : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  center: { alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.lg, gap: spacing.sm },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  topTitle: { flex: 1, textAlign: "center", fontSize: 15, fontWeight: "600", color: c.onSurfaceSecondary },
  timerWrap: { alignItems: "center", paddingVertical: spacing["2xl"] },
  timer: { fontFamily: fonts.display, fontSize: 76, color: c.onSurface, fontVariant: ["tabular-nums"] },
  track: { width: 200, height: 3, borderRadius: 2, backgroundColor: c.border, marginTop: spacing.lg, overflow: "hidden" },
  bar: { height: 3, backgroundColor: c.brandPrimary },
  script: { flex: 1 },
  scriptText: { fontFamily: fonts.display, fontSize: 19, lineHeight: 32, color: c.onSurfaceSecondary },
  hint: { textAlign: "center", fontSize: 16, lineHeight: 24, color: c.muted },
  err: { color: c.error, textAlign: "center" },
  controls: { alignItems: "center", gap: spacing.md, paddingTop: spacing.lg },
  play: { width: 80, height: 80, borderRadius: 40, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  finishEarly: { height: 44, justifyContent: "center", paddingHorizontal: spacing.lg },
  finishEarlyText: { color: c.onSurfaceSecondary, fontSize: 14, fontWeight: "600" },
  doneBox: { alignItems: "center", gap: spacing.md, width: "100%" },
  doneIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  doneTitle: { fontFamily: fonts.display, fontSize: 34, color: c.onSurface },
  doneSub: { fontSize: 16, color: c.onSurfaceSecondary, textAlign: "center", lineHeight: 24, marginBottom: spacing.xl },
  primary: { alignSelf: "stretch", height: 56, borderRadius: radius.pill, backgroundColor: c.surfaceInverse, alignItems: "center", justifyContent: "center" },
  primaryText: { color: c.onSurfaceInverse, fontSize: 16, fontWeight: "600" },
}));
