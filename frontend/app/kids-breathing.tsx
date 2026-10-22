import { Feather } from "@react-native-vector-icons/feather";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, type Script } from "@/src/api";
import { KidsSky } from "@/src/components/kids-sky";
import { Press } from "@/src/components/press";
import { KIDS_FAVORITES_PATH, storySessionHref } from "@/src/kids";
import { fonts, makeStyles, radius, spacing, useTheme, type ThemeColors } from "@/src/theme";

const ROUNDS = 5;
const GAMES: Record<string, { name: string; inSec: number; outSec: number; inText: string; outText: string; color: keyof ThemeColors }> = {
  balloon: { name: "Balloon breaths", inSec: 3, outSec: 4, inText: "Breathe in… fill up your balloon!", outText: "Slowly let the air out…", color: "kidsBerry" },
  snake: { name: "Snake breaths", inSec: 3, outSec: 5, inText: "Smell the pretty flower…", outText: "Hiss like a snake… sssss", color: "kidsMint" },
  bee: { name: "Bumblebee breaths", inSec: 3, outSec: 5, inText: "Breathe in through your nose…", outText: "Hum like a sleepy bee… mmmm", color: "kidsLilac" },
};

export default function KidsBreathing() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { game = "balloon", routine } = useLocalSearchParams<{ game?: string; routine?: string }>();
  const g = GAMES[game] ?? GAMES.balloon;
  const bedtime = routine === "bedtime";
  const favs = useQuery({ queryKey: ["favorites", "kids"], queryFn: () => api<Script[]>(KIDS_FAVORITES_PATH), enabled: bedtime });
  const lastFav = favs.data?.[0];
  const toStory = () => router.replace({ pathname: "/generate", params: { audience: "kids", preset: "bedtime" } });

  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState<"in" | "out">("in");
  const [round, setRound] = useState(0);
  const [done, setDone] = useState(false);
  const startedAt = useRef(0);
  const scale = useSharedValue(0.45);

  useEffect(() => {
    if (!running) return;
    const secs = phase === "in" ? g.inSec : g.outSec;
    scale.value = withTiming(phase === "in" ? 1 : 0.45, { duration: secs * 1000, easing: Easing.inOut(Easing.sin) });
    if (Platform.OS !== "web") Haptics.selectionAsync();
    const t = setTimeout(() => {
      if (phase === "in") return setPhase("out");
      const next = round + 1;
      setRound(next);
      if (next >= ROUNDS) {
        setRunning(false);
        setDone(true);
        save();
      } else setPhase("in");
    }, secs * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, phase, round]);

  const save = async () => {
    if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const secs = Math.max(30, Math.floor((Date.now() - startedAt.current) / 1000));
    try {
      await api("/sessions", { method: "POST", body: { kind: "breathing", title: g.name, duration_sec: secs, audience: "kids" } });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["reflection"] });
    } catch {}
  };

  const start = () => {
    startedAt.current = Date.now();
    setRound(0);
    setPhase("in");
    setDone(false);
    setRunning(true);
  };

  const balloon = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  // Bedtime routine: begin breathing right away.
  useEffect(() => {
    if (bedtime) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={styles.root} testID="kids-breathing-screen">
      <View style={styles.skyWrap}>
        <KidsSky moon={bedtime} />
      </View>
      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        <Press testID="kids-breathing-close-button" style={styles.iconBtn} onPress={() => router.back()} accessibilityLabel="Close">
          <Feather name="x" size={22} color={colors.onSurface} />
        </Press>
        <Text style={styles.topTitle}>{g.name}</Text>
        <View style={{ width: 44 }} />
      </View>

      <View style={styles.stars} testID="kids-breathing-stars">
        {Array.from({ length: ROUNDS }).map((_, i) => (
          <Feather key={i} name="star" size={26} color={i < round ? colors.kidsSun : colors.border} />
        ))}
      </View>

      <View style={styles.stage}>
        {done ? (
          <Animated.View entering={FadeIn.duration(600)} style={{ alignItems: "center", gap: spacing.md }} testID="kids-breathing-done">
            <View style={[styles.doneOrb, { backgroundColor: colors[g.color] }]}>
              <Feather name="award" size={48} color={colors.onSurface} />
            </View>
            <Text style={styles.doneTitle}>Amazing job!</Text>
            <Text style={styles.doneSub}>
              {bedtime ? "Now let's snuggle in for a bedtime story…" : `You took ${ROUNDS} big calm breaths.`}
            </Text>
          </Animated.View>
        ) : (
          <>
            <View style={{ alignItems: "center" }}>
              <Animated.View style={[styles.balloon, { backgroundColor: colors[g.color] }, balloon]}>
                <View style={styles.shine} />
              </Animated.View>
              {game === "balloon" ? <View style={styles.string} /> : null}
            </View>
            <Text style={styles.prompt} testID="kids-breathing-prompt">
              {running ? (phase === "in" ? g.inText : g.outText) : "Ready? Sit like a mountain."}
            </Text>
          </>
        )}
      </View>

      <View style={{ paddingHorizontal: spacing.xl, paddingBottom: insets.bottom + spacing.xl }}>
        {done && bedtime ? (
          <View style={{ gap: spacing.sm }}>
            <Press testID="bedtime-new-story-button" style={styles.btn} onPress={toStory}>
              <Feather name="moon" size={18} color={colors.onBrandPrimary} />
              <Text style={styles.btnText}>Story time</Text>
            </Press>
            {lastFav ? (
              <Press testID="bedtime-favorite-story-button" style={styles.ghost} onPress={() => router.replace(storySessionHref(lastFav))}>
                <Text style={styles.ghostText} numberOfLines={1}>Play favourite: {lastFav.title}</Text>
              </Press>
            ) : null}
          </View>
        ) : done ? (
          <View style={{ gap: spacing.sm }}>
            <Press testID="kids-breathing-again-button" style={styles.btn} onPress={start}>
              <Text style={styles.btnText}>Play again</Text>
            </Press>
            <Press testID="kids-breathing-finish-button" style={styles.ghost} onPress={() => router.back()}>
              <Text style={styles.ghostText}>All done</Text>
            </Press>
          </View>
        ) : running ? (
          <Press testID="kids-breathing-stop-button" style={styles.ghost} onPress={() => setRunning(false)}>
            <Text style={styles.ghostText}>Pause</Text>
          </Press>
        ) : (
          <Press testID="kids-breathing-start-button" style={styles.btn} onPress={round > 0 ? () => setRunning(true) : start}>
            <Feather name="play" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.btnText}>{round > 0 ? "Keep going" : "Let's go!"}</Text>
          </Press>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.kidsCream },
  skyWrap: { position: "absolute", top: 60, left: 0, right: 0, height: 200, opacity: 0.9 },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.lg },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  topTitle: { flex: 1, textAlign: "center", fontSize: 18, fontFamily: fonts.kids, color: c.onSurface },
  stars: { flexDirection: "row", justifyContent: "center", gap: spacing.md, marginTop: spacing.xl },
  stage: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing["2xl"], paddingHorizontal: spacing.xl },
  balloon: { width: 220, height: 250, borderRadius: 125 },
  shine: { position: "absolute", top: 40, left: 46, width: 34, height: 52, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.45)" },
  string: { width: 2, height: 60, backgroundColor: c.borderStrong },
  prompt: { fontFamily: fonts.kids, fontSize: 26, lineHeight: 34, textAlign: "center", color: c.onSurface },
  doneOrb: { width: 140, height: 140, borderRadius: 70, alignItems: "center", justifyContent: "center" },
  doneTitle: { fontFamily: fonts.kids, fontSize: 36, color: c.onSurface },
  doneSub: { fontSize: 16, color: c.onSurfaceSecondary },
  btn: { height: 60, borderRadius: radius.pill, backgroundColor: c.brandPrimary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  btnText: { color: c.onBrandPrimary, fontSize: 19, fontFamily: fonts.kids },
  ghost: { height: 52, borderRadius: radius.pill, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  ghostText: { color: c.onSurface, fontSize: 17, fontFamily: fonts.kids },
}));
