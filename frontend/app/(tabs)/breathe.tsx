import { Feather } from "@react-native-vector-icons/feather";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Press } from "@/src/components/press";
import { usesNativeTabs } from "@/src/navigation";
import { breatheScene } from "@/src/scenes";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Phase = { label: string; sec: number; scale: number };
const PATTERNS: { id: string; name: string; desc: string; phases: Phase[] }[] = [
  {
    id: "box",
    name: "Box",
    desc: "4 · 4 · 4 · 4",
    phases: [
      { label: "Breathe in", sec: 4, scale: 1 },
      { label: "Hold", sec: 4, scale: 1 },
      { label: "Breathe out", sec: 4, scale: 0.55 },
      { label: "Hold", sec: 4, scale: 0.55 },
    ],
  },
  {
    id: "478",
    name: "4-7-8",
    desc: "Relax · sleep",
    phases: [
      { label: "Breathe in", sec: 4, scale: 1 },
      { label: "Hold", sec: 7, scale: 1 },
      { label: "Breathe out", sec: 8, scale: 0.55 },
    ],
  },
  {
    id: "calm",
    name: "Calm",
    desc: "4 in · 6 out",
    phases: [
      { label: "Breathe in", sec: 4, scale: 1 },
      { label: "Breathe out", sec: 6, scale: 0.55 },
    ],
  },
];

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function Breathe() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const router = useRouter();
  const { guest } = useAuth();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;

  const [patternId, setPatternId] = useState("box");
  const [running, setRunning] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [saved, setSaved] = useState<string | null>(null);
  const startedAt = useRef(0);
  const scale = useSharedValue(0.55);
  const pattern = PATTERNS.find((p) => p.id === patternId)!;

  // Phase loop
  useEffect(() => {
    if (!running) return;
    const phase = pattern.phases[phaseIdx];
    scale.value = withTiming(phase.scale, { duration: phase.sec * 1000, easing: Easing.inOut(Easing.sin) });
    if (Platform.OS !== "web") Haptics.selectionAsync();
    const t = setTimeout(() => setPhaseIdx((i) => (i + 1) % pattern.phases.length), phase.sec * 1000);
    return () => clearTimeout(t);
  }, [running, phaseIdx, pattern, scale]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt.current) / 1000)), 500);
    return () => clearInterval(t);
  }, [running]);

  const circle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const start = () => {
    setSaved(null);
    setElapsed(0);
    setPhaseIdx(0);
    startedAt.current = Date.now();
    setRunning(true);
    if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const stop = async () => {
    setRunning(false);
    scale.value = withTiming(0.55, { duration: 800 });
    const secs = Math.floor((Date.now() - startedAt.current) / 1000);
    if (guest) {
      setSaved("Nice work. Sign in to save sessions to your journey.");
    } else if (secs >= 30) {
      try {
        await api("/sessions", { method: "POST", body: { kind: "breathing", title: `${pattern.name} breathing`, duration_sec: secs } });
        qc.invalidateQueries({ queryKey: ["stats"] });
        qc.invalidateQueries({ queryKey: ["sessions"] });
        qc.invalidateQueries({ queryKey: ["reflection"] });
        setSaved(`Saved ${fmt(secs)} of ${pattern.name} breathing to your journey.`);
      } catch {
        setSaved("Couldn't save this session. Check your connection.");
      }
    } else {
      setSaved("Sessions under 30 seconds aren't saved.");
    }
  };

  return (
    <View style={styles.root} testID="breathe-screen">
      <Image source={breatheScene(patternId)} style={StyleSheet.absoluteFill} contentFit="cover" transition={500} testID="breathe-scene" />
      <LinearGradient
        colors={[`${colors.surface}E6`, `${colors.surface}40`, `${colors.surface}40`, `${colors.surface}F2`]}
        locations={[0, 0.3, 0.7, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
        <Text style={styles.title}>Breathe</Text>
        <Text style={styles.timer} testID="breathe-elapsed">{fmt(elapsed)}</Text>
      </View>

      <View style={styles.chipsWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {PATTERNS.map((p) => {
            const active = p.id === patternId;
            return (
              <Press
                key={p.id}
                testID={`breathe-pattern-${p.id}`}
                disabled={running}
                onPress={() => setPatternId(p.id)}
                style={[styles.chip, active && styles.chipActive, running && !active && { opacity: 0.4 }]}
              >
                <Text style={[styles.chipText, active && { color: colors.onSurfaceInverse }]}>
                  {p.name} <Text style={{ opacity: 0.7 }}>{p.desc}</Text>
                </Text>
              </Press>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.stage}>
        <View style={styles.ring}>
          <Animated.View style={[styles.orb, circle]} />
          <Text style={styles.phase} testID="breathe-phase-label">
            {running ? pattern.phases[phaseIdx].label : "Ready"}
          </Text>
        </View>
      </View>

      <View style={[styles.bottom, { paddingBottom: bottomChrome + spacing.xl }]}>
        {!running ? (
          <Press testID="breathe-brainwaves-link" style={styles.bwLink} onPress={() => router.push({ pathname: "/sounds", params: { wave: patternId === "478" ? "delta" : "alpha", t: String(Date.now()) } })}>
            <Feather name="activity" size={16} color={colors.brandPrimary} />
            <Text style={styles.bwText}>Add brainwave sounds</Text>
            <Feather name="chevron-right" size={16} color={colors.brandPrimary} />
          </Press>
        ) : null}
        {saved ? <Text style={styles.saved} testID="breathe-saved-message">{saved}</Text> : null}
        <Press testID={running ? "breathe-stop-button" : "breathe-start-button"} style={[styles.btn, running && styles.btnGhost]} onPress={running ? stop : start}>
          <Feather name={running ? "square" : "play"} size={18} color={running ? colors.onSurface : colors.onBrandPrimary} />
          <Text style={[styles.btnText, running && { color: colors.onSurface }]}>{running ? "End" : "Begin"}</Text>
        </Press>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingHorizontal: spacing.xl },
  title: { fontFamily: fonts.display, fontSize: 30, color: c.onSurface },
  timer: { fontSize: 16, color: c.muted, fontVariant: ["tabular-nums"], marginBottom: 6 },
  chipsWrap: { height: 56, justifyContent: "center", marginTop: spacing.md },
  chips: { paddingHorizontal: spacing.xl, gap: spacing.sm, alignItems: "center" },
  chip: {
    flexShrink: 0,
    height: 36,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
    justifyContent: "center",
  },
  chipActive: { backgroundColor: c.surfaceInverse, borderColor: c.surfaceInverse },
  chipText: { fontSize: 14, fontWeight: "600", color: c.onSurfaceSecondary },
  stage: { flex: 1, alignItems: "center", justifyContent: "center" },
  ring: {
    width: 280,
    height: 280,
    borderRadius: 140,
    borderWidth: 1,
    borderColor: c.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  orb: { position: "absolute", width: 260, height: 260, borderRadius: 130, backgroundColor: c.brandTertiary },
  phase: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface },
  bottom: { paddingHorizontal: spacing.xl, gap: spacing.md },
  saved: { textAlign: "center", color: c.onSurfaceSecondary, fontSize: 14 },
  btn: {
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: c.brandPrimary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  btnGhost: { backgroundColor: c.surfaceTertiary },
  btnText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "600" },
  bwLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs, minHeight: 44, alignSelf: "center", paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: `${c.surface}D9` },
  bwText: { fontSize: 14, fontWeight: "600", color: c.brandPrimary },
}));
