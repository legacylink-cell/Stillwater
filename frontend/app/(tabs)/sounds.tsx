import { Feather } from "@react-native-vector-icons/feather";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import {
  ambientLevelFor,
  pauseAmbient,
  pauseTone,
  playAmbient,
  playTone,
  registerSoundsStop,
  setAmbient,
  setAmbientLevel,
  setTone,
  setToneLevel,
  setToneListener,
  stopAmbient,
  stopTone,
  type Ambient,
} from "@/src/audio";
import { useAuth } from "@/src/auth";
import { BRAINWAVE_DISCLAIMER, WAVES, waveById, type Wave } from "@/src/brainwaves";
import { Press } from "@/src/components/press";
import { usesNativeTabs } from "@/src/navigation";
import { useSubscription } from "@/src/revenuecat";
import { useScrollTopOnFocus } from "@/src/use-scroll-top";
import { storage } from "@/src/utils/storage";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const PREVIEW_SEC = 60;
const FADE_SEC = 45;
const TIMERS = [15, 30, 60, 0]; // 0 = until I stop
const BEDS: { id: Ambient; label: string; icon: string }[] = [
  { id: "off", label: "Tone only", icon: "activity" },
  { id: "pads", label: "Soft pads", icon: "moon" },
  { id: "piano", label: "Piano", icon: "star" },
  { id: "rain", label: "Rain", icon: "cloud-rain" },
  { id: "ocean", label: "Ocean", icon: "droplet" },
];
const PULSE_MS: Record<string, number> = { delta: 4000, theta: 3200, alpha: 2400, beta: 1600, gamma: 1100 };
const BASE_TONE = 0.6;
const BASE_BED = 0.5;
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

export default function Brainwaves() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ wave?: string; t?: string; sleep?: string }>();
  const { height: screenH } = useWindowDimensions();
  const { user, guest, exitGuest } = useAuth();
  const { isSubscribed } = useSubscription();
  const scrollRef = useScrollTopOnFocus();

  const [wave, setWave] = useState<Wave>(waveById(params.wave) ?? WAVES[0]);
  const [bed, setBed] = useState<Ambient>(wave.defaultBed);
  const [timer, setTimer] = useState(30);
  const [open, setOpen] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [pastHero, setPastHero] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const pausedMs = useRef(0);
  const pauseAt = useRef(0);
  const listened = () => Math.floor((Date.now() - startedAt.current - pausedMs.current - (pausedRef.current ? Date.now() - pauseAt.current : 0)) / 1000);
  const startedAt = useRef(0);
  const pulse = useSharedValue(1);

  useEffect(() => () => {
    stopTone();
    stopAmbient();
  }, []);

  // The orb breathes at a pace that matches the chosen rhythm.
  useEffect(() => {
    cancelAnimation(pulse);
    if (!playing) {
      pulse.value = withTiming(1, { duration: 600 });
      return;
    }
    const ms = PULSE_MS[wave.id] ?? 3600;
    pulse.value = withRepeat(withTiming(1.18, { duration: ms / 2, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [playing, wave.id, pulse]);
  const orb = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }], opacity: 0.5 + (pulse.value - 1) * 2 }));

  const limit = isSubscribed ? (timer > 0 ? timer * 60 : Infinity) : PREVIEW_SEC;

  const stop = async (reason: "user" | "timer" | "preview") => {
    const secs = listened();
    setPlaying(false);
    setPaused(false);
    stopTone();
    stopAmbient();
    if (reason === "preview") {
      setNotice("That was your 60-second preview. Premium unlocks full sessions and sleep music.");
      return;
    }
    if (user && !guest && isSubscribed && secs >= 60) {
      try {
        await api("/sessions", { method: "POST", body: { kind: "brainwave", title: `${wave.name} brainwaves`, duration_sec: secs } });
        qc.invalidateQueries({ queryKey: ["stats"] });
        qc.invalidateQueries({ queryKey: ["sessions"] });
        setNotice(`Saved ${Math.round(secs / 60)} min of ${wave.name} to your journey.`);
      } catch {
        setNotice("Couldn't save this session. Check your connection.");
      }
    } else if (reason === "timer") {
      setNotice("Your session has gently faded out.");
    } else {
      setNotice(null);
    }
  };
  const stopRef = useRef(stop);
  stopRef.current = stop;
  const playingRef = useRef(false);
  playingRef.current = playing;

  // A meditation opening on top ends this session cleanly (and saves it).
  useEffect(() => {
    registerSoundsStop(() => {
      if (playingRef.current) stopRef.current("user");
    });
    return () => registerSoundsStop(null);
  }, []);

  // Pause / play from the lock screen or Control Center: keep the sleep music and timer in step with the tone.
  useEffect(() => {
    setToneListener((isPlaying) => {
      if (!playingRef.current) return;
      if (!isPlaying && !pausedRef.current) {
        pauseAmbient();
        pauseAt.current = Date.now();
        pausedRef.current = true;
        setPaused(true);
      } else if (isPlaying && pausedRef.current) {
        playAmbient();
        pausedMs.current += Date.now() - pauseAt.current;
        pausedRef.current = false;
        setPaused(false);
      }
    });
    return () => setToneListener(null);
  }, []);

  // Opened from Breathe or the welcome screen with a suggested frequency.
  useEffect(() => {
    const w = waveById(params.wave);
    if (w && !playingRef.current) {
      setWave(w);
      setBed(w.defaultBed);
    }
  }, [params.wave, params.t]);

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      if (pausedRef.current) return;
      const s = listened();
      setElapsed(s);
      const left = limit - s;
      if (left <= FADE_SEC && Number.isFinite(limit)) {
        const k = Math.max(0, left / Math.min(FADE_SEC, limit));
        setToneLevel(BASE_TONE * k);
        setAmbientLevel(ambientLevelFor(BASE_BED, false) * k);
      }
      if (left <= 0) stopRef.current(isSubscribed ? "timer" : "preview");
    }, 1000);
    return () => clearInterval(t);
  }, [playing, limit, isSubscribed]);

  const start = async (w: Wave = wave, b: Ambient = bed) => {
    setNotice(null);
    setElapsed(0);
    storage.setItem("last_wave", w.id);
    startedAt.current = Date.now();
    pausedMs.current = 0;
    setPaused(false);
    setToneLevel(BASE_TONE);
    await setTone(w.id, true, `${w.name} · ${w.state}`, w.scene);
    await setAmbient(b, true);
    setAmbientLevel(ambientLevelFor(BASE_BED, false));
    setPlaying(true);
    if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  // One tap for bedtime: Delta + soft pads, fading out after 30 minutes.
  const sleepNow = async () => {
    const delta = waveById("delta")!;
    if (playingRef.current) await stop("user");
    setWave(delta);
    setBed("pads");
    setTimer(30);
    await start(delta, "pads");
  };
  const sleepRef = useRef(sleepNow);
  sleepRef.current = sleepNow;
  useEffect(() => {
    if (params.sleep) sleepRef.current();
  }, [params.sleep, params.t]);

  const pickWave = (w: Wave) => {
    setWave(w);
    if (!playing) setBed(w.defaultBed);
    if (playing) setTone(w.id, true, `${w.name} · ${w.state}`, w.scene);
  };

  const pickBed = (b: Ambient) => {
    setBed(b);
    if (playing) setAmbient(b, !paused).then(() => setAmbientLevel(ambientLevelFor(BASE_BED, false)));
  };

  const left = Number.isFinite(limit) ? Math.max(0, limit - elapsed) : elapsed;
  const research = WAVES.filter((w) => w.group === "research");
  const traditional = WAVES.filter((w) => w.group === "traditional");

  const renderWave = (w: Wave) => {
    const active = w.id === wave.id;
    const expanded = open === w.id;
    return (
      <View key={w.id} style={[styles.card, active && styles.cardActive]}>
        <Press testID={`wave-${w.id}`} style={styles.cardMain} onPress={() => pickWave(w)} accessibilityState={{ selected: active }}>
          <View style={[styles.waveIcon, active && { backgroundColor: colors.brandPrimary }]}>
            <Feather name={w.icon} size={18} color={active ? colors.onBrandPrimary : colors.onBrandTertiary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.waveName}>
              {w.name} <Text style={styles.waveHz}>{w.name === w.hz ? w.state : `${w.hz} · ${w.state}`}</Text>
            </Text>
            <Text style={styles.waveTag}>{w.tagline}</Text>
          </View>
          {active ? <Feather name="check-circle" size={20} color={colors.brandPrimary} /> : null}
        </Press>
        <Press testID={`wave-info-${w.id}`} style={styles.infoBtn} onPress={() => setOpen(expanded ? null : w.id)} haptic={false}>
          <Text style={styles.infoBtnText}>{expanded ? "Less" : "How it helps"}</Text>
          <Feather name={expanded ? "chevron-up" : "chevron-down"} size={16} color={colors.brandPrimary} />
        </Press>
        {expanded ? (
          <View style={styles.info} testID={`wave-about-${w.id}`}>
            <Text style={styles.infoText}>{w.about}</Text>
            <View style={styles.infoRow}>
              <View style={[styles.evidence, w.group === "traditional" && styles.evidenceTrad]}>
                <Text style={styles.evidenceText}>{w.evidence}</Text>
              </View>
              <Text style={styles.bestFor}>{w.bestFor}</Text>
            </View>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.root} testID="brainwaves-screen">
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => setPastHero(e.nativeEvent.contentOffset.y > 160)}
      >
        <View style={[styles.hero, { paddingTop: insets.top + spacing.sm, height: (screenH < 760 ? 280 : 340) + insets.top }]}>
          <Image source={wave.scene} style={StyleSheet.absoluteFill} contentFit="cover" transition={600} />
          <LinearGradient colors={["rgba(20,20,18,0.35)", "rgba(20,20,18,0.15)", colors.surface]} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
          <View style={styles.heroTop}>
            <Text style={styles.tabTitle}>Sounds</Text>
            <View style={styles.phones}>
              <Feather name="headphones" size={14} color={colors.onSurfaceInverse} />
              <Text style={styles.phonesText}>Best with headphones</Text>
            </View>
          </View>
          <Press testID="sounds-sleep-now" style={styles.sleepNow} onPress={sleepNow} accessibilityLabel="Sleep now: Delta with soft pads for 30 minutes">
            <Feather name="moon" size={18} color={colors.onBrandPrimary} />
            <View>
              <Text style={styles.sleepNowText}>Sleep now</Text>
              <Text style={styles.sleepNowSub}>{isSubscribed ? "Delta + soft pads · fades out in 30 min" : "Delta + soft pads · 60-sec preview"}</Text>
            </View>
          </Press>
          <View style={styles.heroBody}>
            <View style={styles.orbWrap}>
              <Animated.View style={[styles.orb, orb]} />
              <View style={styles.orbCore}>
                <Text style={styles.orbHz}>{wave.hz}</Text>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>BRAINWAVES</Text>
              <Text style={styles.heroTitle} testID="brainwaves-current">{wave.name === wave.hz ? wave.state : `${wave.name} · ${wave.state}`}</Text>
              <Text style={styles.heroSub}>{wave.tagline}</Text>
            </View>
          </View>
        </View>

        <Text style={[styles.mixLabel, styles.padX]}>Sleep music underneath</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {BEDS.map((b) => {
            const active = b.id === bed;
            return (
              <Press key={b.id} testID={`bed-${b.id}`} style={[styles.chip, active && styles.chipActive]} onPress={() => pickBed(b.id)} accessibilityState={{ selected: active }}>
                <Feather name={b.icon as any} size={14} color={active ? colors.onSurfaceInverse : colors.onSurfaceSecondary} />
                <Text style={[styles.chipText, active && { color: colors.onSurfaceInverse }]}>{b.label}</Text>
              </Press>
            );
          })}
        </ScrollView>
        {isSubscribed ? (
          <>
            <Text style={[styles.mixLabel, styles.padX]}>Timer</Text>
            <View style={styles.timerRow}>
              {TIMERS.map((m) => {
                const active = m === timer;
                return (
                  <Press key={m} testID={`bw-timer-${m}`} disabled={playing} style={[styles.tChip, active && styles.tChipActive, playing && !active && { opacity: 0.4 }]} onPress={() => setTimer(m)}>
                    <Text style={[styles.tText, active && { color: colors.onBrandPrimary }]}>{m ? `${m} min` : "Until I stop"}</Text>
                  </Press>
                );
              })}
            </View>
          </>
        ) : null}

        <View style={styles.list}>
          <Text style={styles.lead}>
            Each sound gently guides your brain toward a rhythm: deep sleep, calm, or clear focus. Pick one, add sleep music if you like, and press Play.
          </Text>
          <Text style={styles.section}>Backed by research</Text>
          {research.map(renderWave)}
          <Text style={styles.section}>Traditional healing tones</Text>
          <Text style={styles.sectionSub}>Loved in sound healing; less scientific evidence.</Text>
          {traditional.map(renderWave)}
          <Text style={styles.disclaimer} testID="brainwaves-disclaimer">{BRAINWAVE_DISCLAIMER}</Text>
        </View>
      </ScrollView>

      {pastHero ? <View pointerEvents="none" style={[styles.statusCover, { height: insets.top }]} /> : null}

      <View style={[styles.panel, { paddingBottom: (usesNativeTabs ? insets.bottom : 0) + spacing.md }]} testID="brainwaves-player">
        {notice ? <Text style={styles.notice} testID="brainwaves-notice">{notice}</Text> : null}
        <View style={styles.actions}>
          {playing ? (
            <>
              <Press testID={paused ? "brainwaves-resume" : "brainwaves-pause"} style={styles.play} onPress={() => (paused ? playTone() : pauseTone())}>
                <Feather name={paused ? "play" : "pause"} size={18} color={colors.onBrandPrimary} />
                <View style={{ alignItems: "center", flexShrink: 1 }}>
                  <Text style={styles.playText}>{paused ? `Resume ${wave.name}` : "Pause"}</Text>
                  <Text style={styles.playSub} testID="brainwaves-status" numberOfLines={1}>
                    {`${wave.name} · ${paused ? "paused" : Number.isFinite(limit) ? `${fmt(left)} left` : fmt(elapsed)}`}
                  </Text>
                </View>
              </Press>
              <Press testID="brainwaves-stop" style={styles.stopBtn} onPress={() => stop("user")}>
                <Feather name="square" size={16} color={colors.onSurface} />
                <Text style={styles.stopText}>Stop</Text>
              </Press>
            </>
          ) : (
            <Press testID="brainwaves-play" style={styles.play} onPress={() => start()}>
              <Feather name="play" size={18} color={colors.onBrandPrimary} />
              <View style={{ alignItems: "center", flexShrink: 1 }}>
                <Text style={styles.playText}>{isSubscribed ? `Play ${wave.name}` : "Play 60-sec preview"}</Text>
                <Text style={styles.playSub} testID="brainwaves-status" numberOfLines={1}>
                  {`${BEDS.find((x) => x.id === bed)?.label}${isSubscribed ? ` · ${timer ? `${timer} min` : "until I stop"}` : ""}`}
                </Text>
              </View>
            </Press>
          )}
          {!isSubscribed && !playing ? (
            <Press testID="brainwaves-unlock" style={styles.unlock} onPress={() => (guest ? exitGuest() : router.push("/paywall"))}>
              <Feather name="unlock" size={16} color={colors.onBrandTertiary} />
              <Text style={styles.unlockText}>Unlock</Text>
            </Press>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  hero: { height: 280, paddingHorizontal: spacing.lg, justifyContent: "space-between", paddingBottom: spacing.lg },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sleepNow: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 52, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.pill, backgroundColor: c.brandPrimary },
  sleepNowText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "700" },
  sleepNowSub: { color: c.onBrandPrimary, fontSize: 12, opacity: 0.9 },
  tabTitle: { fontFamily: fonts.display, fontSize: 30, color: c.onSurfaceInverse },
  phones: { flexDirection: "row", alignItems: "center", gap: spacing.xs, backgroundColor: "rgba(20,20,18,0.35)", borderRadius: radius.pill, paddingHorizontal: spacing.md, height: 32 },
  phonesText: { color: c.onSurfaceInverse, fontSize: 12, fontWeight: "600" },
  heroBody: { flexDirection: "row", alignItems: "center", gap: spacing.lg, paddingHorizontal: spacing.sm },
  orbWrap: { width: 92, height: 92, alignItems: "center", justifyContent: "center" },
  orb: { position: "absolute", width: 92, height: 92, borderRadius: 46, backgroundColor: c.brandTertiary },
  orbCore: { width: 68, height: 68, borderRadius: 34, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
  orbHz: { fontFamily: fonts.display, fontSize: 15, color: c.onSurface },
  eyebrow: { fontSize: 11, letterSpacing: 1.6, fontWeight: "700", color: c.onSurfaceSecondary },
  heroTitle: { fontFamily: fonts.display, fontSize: 26, lineHeight: 32, color: c.onSurface },
  heroSub: { fontSize: 14, color: c.onSurfaceSecondary, marginTop: 2, fontVariant: ["tabular-nums"] },
  scroll: { paddingBottom: spacing.xl },
  statusCover: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: c.surface },
  padX: { paddingHorizontal: spacing.xl },
  mixLabel: { fontSize: 13, fontWeight: "700", color: c.onSurfaceSecondary, marginTop: spacing.md, marginBottom: spacing.sm },
  playSub: { color: c.onBrandPrimary, fontSize: 12, opacity: 0.85 },
  list: { paddingHorizontal: spacing.xl },
  lead: { fontSize: 15, lineHeight: 22, color: c.onSurfaceSecondary, marginTop: spacing.xl },
  section: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface, marginTop: spacing.xl, marginBottom: spacing.sm },
  sectionSub: { fontSize: 13, color: c.muted, marginTop: -spacing.xs, marginBottom: spacing.sm },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, marginBottom: spacing.md, overflow: "hidden" },
  cardActive: { borderColor: c.brandPrimary },
  cardMain: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, paddingBottom: spacing.sm },
  waveIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  waveName: { fontSize: 16, fontWeight: "600", color: c.onSurface },
  waveHz: { fontSize: 13, fontWeight: "400", color: c.muted },
  waveTag: { fontSize: 14, color: c.onSurfaceSecondary, marginTop: 2 },
  infoBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.lg, minHeight: 40, marginLeft: 52 },
  infoBtnText: { fontSize: 13, fontWeight: "600", color: c.brandPrimary },
  info: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.md },
  infoText: { fontSize: 14, lineHeight: 22, color: c.onSurfaceSecondary },
  infoRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  evidence: { backgroundColor: c.brandTertiary, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 4 },
  evidenceTrad: { backgroundColor: c.surfaceTertiary },
  evidenceText: { fontSize: 12, fontWeight: "700", color: c.onBrandTertiary },
  bestFor: { fontSize: 12, color: c.muted, flexShrink: 1 },
  disclaimer: { fontSize: 12, lineHeight: 18, color: c.muted, marginTop: spacing.lg },
  panel: { borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface, paddingTop: spacing.md, gap: spacing.sm },
  chips: { paddingHorizontal: spacing.xl, gap: spacing.sm },
  chip: { flexShrink: 0, height: 44, flexDirection: "row", alignItems: "center", gap: spacing.xs, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  chipActive: { backgroundColor: c.surfaceInverse, borderColor: c.surfaceInverse },
  chipText: { fontSize: 13, fontWeight: "600", color: c.onSurfaceSecondary },
  timerRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.xl, flexWrap: "wrap" },
  tChip: { height: 44, minWidth: 56, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  tChipActive: { backgroundColor: c.brandPrimary },
  tText: { fontSize: 13, fontWeight: "600", color: c.onSurfaceSecondary },
  notice: { fontSize: 13, color: c.onSurfaceSecondary, textAlign: "center", paddingHorizontal: spacing.xl },
  actions: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.xl },
  play: { flex: 1, height: 56, borderRadius: radius.pill, backgroundColor: c.brandPrimary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  playGhost: { backgroundColor: c.surfaceTertiary },
  stopBtn: { flexGrow: 0, flexShrink: 0, minWidth: 96, height: 56, borderRadius: radius.pill, backgroundColor: c.surfaceTertiary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs, paddingHorizontal: spacing.lg },
  stopText: { color: c.onSurface, fontSize: 15, fontWeight: "600" },
  playText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "600" },
  unlock: { height: 56, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: c.brandTertiary, flexDirection: "row", alignItems: "center", gap: spacing.xs },
  unlockText: { color: c.onBrandTertiary, fontSize: 15, fontWeight: "600" },
}));
