import { Feather } from "@react-native-vector-icons/feather";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { playClip, stopClip, stopSoundsSession } from "@/src/audio";
import { useAuth } from "@/src/auth";
import { BREATHE_INTRO_CLIP, CALM_STEPS, stepSecs, type CalmAge } from "@/src/calm-now";
import { Press } from "@/src/components/press";
import { storage } from "@/src/utils/storage";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const AGE_KEY = "calm_now_age";

export default function CalmNow() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuth();
  const [age, setAge] = useState<CalmAge | null>(null);
  const [lastAge, setLastAge] = useState<CalmAge | null>(null);
  const [step, setStep] = useState(0);
  const [t, setT] = useState(0); // seconds into the current step (0.25s ticks)
  const [muted, setMuted] = useState(false);
  const [done, setDone] = useState(false);
  const scale = useSharedValue(0.6);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  useEffect(() => {
    stopSoundsSession();
    storage.getItem<CalmAge | null>(AGE_KEY, null).then(setLastAge);
    return () => stopClip();
  }, []);

  const steps = age ? CALM_STEPS[age] : [];
  const cur = steps[step];

  // Tick and auto-advance.
  useEffect(() => {
    if (!cur || done) return;
    const id = setInterval(() => setT((x) => x + 0.25), 250);
    return () => clearInterval(id);
  }, [cur, done]);

  useEffect(() => {
    if (!cur || done || t < stepSecs(cur)) return;
    if (step < steps.length - 1) {
      setStep(step + 1);
      setT(0);
    } else finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);

  // Narration at the start of each step.
  useEffect(() => {
    if (!cur || done || mutedRef.current) return;
    playClip(cur.kind === "breathe" ? BREATHE_INTRO_CLIP : cur.clip);
  }, [cur, done]);

  // Breathing phase: which half of which cycle we're in.
  const phase = (() => {
    if (cur?.kind !== "breathe" || t < cur.intro) return null;
    const into = (t - cur.intro) % (cur.inSecs + cur.outSecs);
    return into < cur.inSecs ? "in" : "out";
  })();
  useEffect(() => {
    if (cur?.kind !== "breathe" || !phase) return;
    scale.value = withTiming(phase === "in" ? 1 : 0.6, { duration: (phase === "in" ? cur.inSecs : cur.outSecs) * 1000, easing: Easing.inOut(Easing.quad) });
    if (!mutedRef.current) playClip(phase === "in" ? cur.inClip : cur.outClip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  const circle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const start = (a: CalmAge) => {
    storage.setItem(AGE_KEY, a);
    setAge(a);
    setStep(0);
    setT(0);
    setDone(false);
    scale.value = 0.6;
  };

  function finish() {
    stopClip();
    setDone(true);
    if (user) {
      api("/sessions", { method: "POST", body: { kind: "breathing", title: "Calm now", duration_sec: 90, audience: "kids" } })
        .then(() => {
          qc.invalidateQueries({ queryKey: ["stats"] });
          qc.invalidateQueries({ queryKey: ["sessions"] });
          qc.invalidateQueries({ queryKey: ["reflection"] });
        })
        .catch(() => {});
    }
  }

  const next = () => {
    if (step < steps.length - 1) {
      setStep(step + 1);
      setT(0);
    } else finish();
  };

  const toggleMute = () => {
    if (!muted) stopClip();
    setMuted(!muted);
  };

  const total = steps.reduce((s, x) => s + stepSecs(x), 0);
  const elapsed = steps.slice(0, step).reduce((s, x) => s + stepSecs(x), 0) + t;

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.lg }]} testID="calm-now-screen">
      <View style={styles.top}>
        <Press testID="calm-now-close" style={styles.iconBtn} onPress={() => router.back()} accessibilityLabel="Close">
          <Feather name="x" size={24} color={colors.onKidsNight} />
        </Press>
        <Text style={styles.topTitle}>Calm now</Text>
        {age && !done ? (
          <Press testID="calm-now-mute" style={styles.iconBtn} onPress={toggleMute} accessibilityLabel={muted ? "Turn voice on" : "Mute voice"}>
            <Feather name={muted ? "volume-x" : "volume-2"} size={22} color={colors.onKidsNight} />
          </Press>
        ) : (
          <View style={{ width: 44 }} />
        )}
      </View>

      {!age ? (
        <View style={styles.center}>
          <Text style={styles.big}>{"You've got this."}</Text>
          <Text style={styles.sub}>90 seconds, step by step. How old is your child?</Text>
          <View style={styles.ageRow}>
            {([["little", "Little one", "2–5"], ["big", "Big kid", "6–10"]] as const).map(([id, label, range]) => (
              <Press key={id} testID={`calm-now-age-${id}`} style={[styles.age, lastAge === id && styles.ageLast]} onPress={() => start(id)}>
                <Feather name={id === "little" ? "smile" : "user"} size={28} color={colors.kidsNight} />
                <Text style={styles.ageLabel} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
                <Text style={styles.ageRange}>{range}</Text>
              </Press>
            ))}
          </View>
        </View>
      ) : done ? (
        <Animated.View entering={FadeIn.duration(400)} style={styles.center} testID="calm-now-done">
          <Feather name="heart" size={40} color={colors.kidsSun} />
          <Text style={styles.big}>You stayed calm.</Text>
          <Text style={styles.sub}>{"That's how kids learn to calm down: by borrowing yours. Need another round?"}</Text>
          <Press testID="calm-now-again" style={styles.primary} onPress={() => start(age)}>
            <Text style={styles.primaryText}>Again</Text>
          </Press>
          <Press testID="calm-now-finish" style={styles.ghost} onPress={() => router.back()}>
            <Text style={styles.ghostText}>Done</Text>
          </Press>
        </Animated.View>
      ) : cur ? (
        <Animated.View key={`${age}-${step}`} entering={FadeIn.duration(400)} style={styles.center} testID={`calm-now-step-${cur.kind}`}>
          <Text style={styles.stepNo}>Step {step + 1} of {steps.length}</Text>
          <Text style={styles.big}>{cur.title}</Text>
          <Text style={styles.sub}>{cur.hint}</Text>
          {cur.kind === "breathe" ? (
            <View style={styles.breathWrap}>
              <Animated.View style={[styles.circle, circle]} />
              <Text style={styles.breathWord} testID="calm-now-breath-word">
                {phase === "in" ? cur.inWord : phase === "out" ? cur.outWord : "Get ready…"}
              </Text>
            </View>
          ) : (
            <View style={styles.lines}>
              {cur.lines.map((l, i) => (
                <Animated.Text key={l} entering={FadeIn.delay(i * 900).duration(500)} style={styles.line}>
                  {l}
                </Animated.Text>
              ))}
            </View>
          )}
        </Animated.View>
      ) : null}

      {age && !done ? (
        <View style={styles.footer}>
          <View style={styles.track}>
            <View style={[styles.bar, { width: `${Math.min(100, (elapsed / total) * 100)}%` }]} />
          </View>
          <Press testID="calm-now-next" style={styles.ghost} onPress={next}>
            <Text style={styles.ghostText}>{step < steps.length - 1 ? "Next step" : "Finish"}</Text>
          </Press>
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.kidsNight, paddingHorizontal: spacing.xl },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  topTitle: { fontFamily: fonts.kids, fontSize: 18, color: c.onKidsNight },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md },
  stepNo: { fontSize: 13, fontWeight: "600", color: c.onKidsNight, opacity: 0.6, letterSpacing: 1, textTransform: "uppercase" },
  big: { fontFamily: fonts.display, fontSize: 32, lineHeight: 40, color: c.onKidsNight, textAlign: "center" },
  sub: { fontSize: 16, lineHeight: 23, color: c.onKidsNight, opacity: 0.8, textAlign: "center", maxWidth: 320 },
  ageRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.xl },
  age: { flex: 1, minHeight: 150, borderRadius: 28, backgroundColor: c.kidsCream, alignItems: "center", justifyContent: "center", gap: spacing.xs, borderWidth: 3, borderColor: "transparent" },
  ageLast: { borderColor: c.kidsSun },
  ageLabel: { fontFamily: fonts.kids, fontSize: 20, color: c.kidsNight, textAlign: "center", paddingHorizontal: spacing.sm },
  ageRange: { fontSize: 14, color: c.kidsNight, opacity: 0.7 },
  lines: { gap: spacing.md, marginTop: spacing.lg, alignItems: "center" },
  line: { fontFamily: fonts.kids, fontSize: 24, lineHeight: 32, color: c.onKidsNight, textAlign: "center" },
  breathWrap: { width: 260, height: 260, alignItems: "center", justifyContent: "center", marginTop: spacing.lg },
  circle: { position: "absolute", width: 260, height: 260, borderRadius: 130, backgroundColor: c.kidsSky, opacity: 0.55 },
  breathWord: { fontFamily: fonts.kids, fontSize: 24, color: c.onKidsNight, textAlign: "center", paddingHorizontal: spacing.lg },
  footer: { gap: spacing.sm },
  track: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,247,230,0.2)", overflow: "hidden" },
  bar: { height: 4, backgroundColor: c.kidsSun },
  primary: { height: 56, minWidth: 200, borderRadius: radius.pill, backgroundColor: c.kidsSun, alignItems: "center", justifyContent: "center", marginTop: spacing.lg },
  primaryText: { color: c.kidsNight, fontSize: 17, fontWeight: "700" },
  ghost: { height: 48, alignItems: "center", justifyContent: "center" },
  ghostText: { color: c.onKidsNight, fontSize: 15, fontWeight: "600", opacity: 0.85 },
}));
