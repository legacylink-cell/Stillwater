import { Feather } from "@react-native-vector-icons/feather";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Modal, Platform, ScrollView, Text, View, type ScrollViewInstance } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Slider from "@react-native-community/slider";
import { api, tzOffset, type Script, type Stats } from "@/src/api";
import { BadgeCelebration } from "@/src/components/badge-celebration";
import { newlyEarned, type Badge } from "@/src/components/journey-badges";
import { maybeAskForReview } from "@/src/review";
import { ambientScene, kidsScene } from "@/src/scenes";
import {
  ambientLevelFor,
  AMBIENTS,
  type Ambient,
  setAmbientLevel,
  getNarrator,
  pauseAmbient,
  playAmbient,
  prepareNarration,
  setAmbient,
  stopAmbient,
  stopNarration,
  refreshLockScreen,
  showOnLockScreen,
  stopSoundsSession,
  getAmbientPlayer,
  getTonePlayer,
  pauseTone,
  playTone,
  setTone,
  setToneLevel,
  stopTone,
} from "@/src/audio";
import { WAVES, type WaveId } from "@/src/brainwaves";
import { useAiConsent } from "@/src/ai-consent";
import { useAuth } from "@/src/auth";
import { useSubscription } from "@/src/revenuecat";
import { usePrefs } from "@/src/prefs";
import { Press } from "@/src/components/press";
import { VoiceChip } from "@/src/components/voice-picker";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;
const mins = (secs: number) => {
  const m = Math.round(secs / 60) || 1;
  return `${m} mindful ${m === 1 ? "minute" : "minutes"}`;
};
const SLEEP_OPTIONS = [5, 15, 30];
const SLEEP_FADE_SEC = 45;

export default function Session() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{
    minutes: string;
    kind: string;
    title: string;
    scriptId?: string;
    mood?: string;
    audience?: string;
    ambient?: string;
  }>();
  const { isSubscribed, isLoading: subLoading } = useSubscription();
  const consent = useAiConsent();
  const { guest, exitGuest } = useAuth();
  const prefs = usePrefs();
  const [bg, setBg] = useState(prefs.bgVolume);
  useEffect(() => {
    if (prefs.loaded) setBg(prefs.bgVolume);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.loaded]);
  const kids = params.audience === "kids";
  const [sleep, setSleep] = useState<null | { endAt: number; min: number }>(null);
  const [sleepLeft, setSleepLeft] = useState(0);
  const [sleepEnded, setSleepEnded] = useState(false);
  const sleepRef = useRef(false);
  sleepRef.current = !!sleep;
  const baseTotal = Math.max(1, parseInt(params.minutes ?? "5", 10)) * 60;
  const [total, setTotal] = useState(baseTotal);

  const script = useQuery({
    queryKey: ["script", params.scriptId],
    queryFn: () => api<Script>(`/meditations/${params.scriptId}`),
    enabled: !!params.scriptId,
  });

  const [running, setRunning] = useState(false);
  // Report AI-generated content that feels inappropriate (Apple guideline 1.2 / 4.7 safety).
  const [report, setReport] = useState<null | "ask" | "sending" | "done" | "error">(null);
  const sendReport = async () => {
    setReport("sending");
    try {
      await api(`/meditations/${params.scriptId}/report`, { method: "POST", body: {} });
      setReport("done");
    } catch {
      setReport("error");
    }
  };
  const [spent, setSpent] = useState(0); // seconds elapsed
  const spentRef = useRef(0);
  spentRef.current = spent;
  const [done, setDone] = useState<null | { secs: number; ok: boolean; guest?: boolean; earned?: Badge[] }>(null);
  const [voice, setVoice] = useState<"off" | "loading" | "ready" | "error" | "locked" | "consent">(params.scriptId ? "loading" : "off");
  const [muted, setMuted] = useState(false);
  const anchor = useRef<{ at: number; base: number }>({ at: 0, base: 0 });
  const finished = useRef(false);
  const voiceReq = useRef(0);
  // Auto-scroll the script to follow the voice (or the timer when there's no voice).
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollBox = useRef({ view: 0, content: 0, userAt: 0 });
  const titleRef = useRef("Meditation");
  titleRef.current = script.data?.title ?? params.title ?? "Meditation";
  const [ambient, setAmbientState] = useState<Ambient>(
    (params.ambient as Ambient) || (params.audience === "kids" ? "lullaby" : "off"),
  );
  const runningRef = useRef(false);
  runningRef.current = running;
  const ambientRef = useRef<Ambient>(ambient);
  ambientRef.current = ambient;

  // Load the chosen soundscape; it starts with the timer.
  useEffect(() => {
    stopSoundsSession();
    setAmbient(ambient, false);
    return () => {
      stopAmbient();
      stopTone();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Optional brainwave tone layered beneath the meditation (Premium).
  const [tone, setToneState] = useState<WaveId | "off">("off");
  const chooseTone = (k: WaveId | "off") => {
    if (k !== "off" && !isSubscribed) {
      if (guest) exitGuest();
      else router.push("/paywall");
      return;
    }
    setToneState(k);
    setTone(k, runningRef.current);
  };

  // Keep the soundscape well beneath the narrator whenever she's speaking; the slider sets the level.
  const underVoice = voice !== "off" && voice !== "locked" && voice !== "consent" && voice !== "error" && !muted;
  useEffect(() => {
    if (sleepRef.current) return; // the sleep timer controls volume while fading
    setAmbientLevel(ambientLevelFor(bg, underVoice));
    setToneLevel(underVoice ? 0.22 : 0.5);
  }, [underVoice, bg]);

  const chooseAmbient = (k: Ambient) => {
    setAmbientState(k);
    setAmbient(k, runningRef.current);
  };

  const favorite = useMutation({
    mutationFn: (fav: boolean) =>
      api<Script>(`/meditations/${params.scriptId}/favorite`, { method: "PATCH", body: { favorite: fav } }),
    onSuccess: (s) => {
      qc.setQueryData(["script", params.scriptId], s);
      qc.invalidateQueries({ queryKey: ["favorites"] });
      qc.invalidateQueries({ queryKey: ["meditations"] });
    },
  });
  const isFav = favorite.isPending ? !!favorite.variables : !!script.data?.favorite;

  const [voiceMsg, setVoiceMsg] = useState<string | null>(null);
  const sceneRef = useRef<number>(0);
  sceneRef.current = kids ? kidsScene(params.mood) : ambientScene(ambient);

  const loadVoice = useCallback(async () => {
    if (!params.scriptId) return;
    const req = ++voiceReq.current;
    setVoice("loading");
    try {
      const { url } = await api<{ url: string }>(`/meditations/${params.scriptId}/audio?voice=${kids ? prefs.kidsVoice : prefs.voice}`, { method: "POST" });
      if (req !== voiceReq.current) return;
      await prepareNarration(`${process.env.EXPO_PUBLIC_BACKEND_URL}${url}`);
      // Lock-screen controls (with this meditation's nature scene) keep narration playing with the screen off.
      await showOnLockScreen(getNarrator(), titleRef.current, sceneRef.current);
      setVoice("ready");
    } catch (e) {
      console.warn("[narration] failed to prepare voice", e);
      const msg = e instanceof Error ? e.message : "";
      setVoiceMsg(/resting/i.test(msg) ? msg : null); // monthly voice reserve reached: retrying won't help
      if (req === voiceReq.current) setVoice("error");
    }
  }, [params.scriptId, prefs.voice, prefs.kidsVoice, kids]);

  const voiceAllowed = isSubscribed || !!script.data?.free_try;
  // Voice narration is a Premium feature (free tries include it) and sends the script to an AI voice service (needs consent).
  useEffect(() => {
    if (!params.scriptId || subLoading || !prefs.loaded || !consent.loaded || script.isLoading) return;
    if (!voiceAllowed) {
      setVoice((v) => (v === "off" ? v : "locked"));
      return;
    }
    if (!consent.granted) {
      setVoice((v) => (v === "off" ? v : "consent"));
      return;
    }
    loadVoice();
    return () => {
      voiceReq.current++;
      stopNarration();
    };
  }, [loadVoice, voiceAllowed, subLoading, params.scriptId, prefs.loaded, consent.loaded, consent.granted, script.isLoading]);

  // Stretch the session so the narrator always gets to finish.
  // Also follow the lock screen / Control Center: pausing or playing there pauses or resumes everything.
  useEffect(() => {
    if (voice !== "ready") return;
    const p = getNarrator();
    if (!p) return;
    const sub = p.addListener("playbackStatusUpdate", (s) => {
      if (s.isLoaded && s.duration > 0) setTotal(Math.max(baseTotal, Math.ceil(s.duration) + 5));
      if (s.didJustFinish) setNarrationDone(true);
      if (finished.current || s.isBuffering || s.didJustFinish) return;
      const ended = s.duration > 0 && s.currentTime >= s.duration - 1;
      if (!s.playing && runningRef.current && !ended) {
        pauseAmbient();
        pauseTone();
        runningRef.current = false;
        setRunning(false);
      } else if (s.playing && !runningRef.current) {
        anchor.current = { at: Date.now(), base: spentRef.current };
        playAmbient();
        playTone();
        runningRef.current = true;
        setRunning(true);
      }
    });
    return () => sub.remove();
  }, [voice, baseTotal]);

  // After the voice finishes, the sounds keep playing: hand the lock screen to them and keep mirroring pause/play.
  const [narrationDone, setNarrationDone] = useState(false);
  useEffect(() => {
    if (!narrationDone || finished.current) return;
    let sub: { remove: () => void } | null = null;
    // Wait a moment so a just-changed tone/sound has created its player.
    const t = setTimeout(() => {
      const p = getTonePlayer() ?? getAmbientPlayer();
      if (!p) return;
      showOnLockScreen(p, titleRef.current, sceneRef.current);
      sub = p.addListener("playbackStatusUpdate", (s) => {
      if (finished.current || s.isBuffering) return;
      if (!s.playing && runningRef.current) {
        pauseAmbient();
        pauseTone();
        runningRef.current = false;
        setRunning(false);
      } else if (s.playing && !runningRef.current) {
        anchor.current = { at: Date.now(), base: spentRef.current };
        playAmbient();
        playTone();
        runningRef.current = true;
        setRunning(true);
      }
      });
    }, 400);
    return () => {
      clearTimeout(t);
      sub?.remove();
    };
  }, [narrationDone, tone, ambient]);

  const skipVoice = () => {
    voiceReq.current++;
    stopNarration();
    setVoice("off");
  };

  // The session keeps going with the screen off or the app in the background (voice, sounds and timer).
  // The timer is time-based, so it catches up as soon as the app is visible again.

  // Android back button: stop the narration and leave.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      stopNarration();
      stopAmbient();
      stopTone();
      router.back();
      return true;
    });
    return () => sub.remove();
  }, [router]);

  // Sleep timer: after a kids story, the lullaby keeps playing, then fades out softly.
  const startSleep = (min: number) => {
    setSleepEnded(false);
    setSleep({ endAt: Date.now() + min * 60000, min });
    setSleepLeft(min * 60);
    setAmbientLevel(ambientLevelFor(bg, false));
    playAmbient();
  };

  const chooseSleep = (min: number) => {
    prefs.update({ sleepMin: min });
    if (ambientRef.current !== "off") {
      if (sleepEnded) setAmbient(ambientRef.current, true);
      startSleep(min);
    }
  };

  const stopSleep = () => {
    stopAmbient();
    setSleep(null);
    setSleepEnded(true);
  };

  useEffect(() => {
    if (!sleep) return;
    const base = ambientLevelFor(bg, false);
    const t = setInterval(() => {
      const left = Math.max(0, Math.round((sleep.endAt - Date.now()) / 1000));
      setSleepLeft(left);
      if (left <= SLEEP_FADE_SEC) setAmbientLevel(base * (left / SLEEP_FADE_SEC));
      if (left <= 0) stopSleep();
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sleep]);

  // Opened from a link/notification there may be nothing to go back to.
  const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const finish = async (secs: number) => {
    if (finished.current) return;
    finished.current = true;
    setRunning(false);
    stopNarration();
    stopTone();
    const keepLullaby = kids && ambientRef.current !== "off" && secs >= 30;
    if (!keepLullaby) stopAmbient();
    if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (secs < 30) {
      leave();
      return;
    }
    if (keepLullaby) startSleep(prefs.sleepMin);
    if (guest) {
      setDone({ secs, ok: false, guest: true });
      return;
    }
    try {
      const statsPath = `/stats?tz_offset_min=${tzOffset()}`;
      const before = await api<Stats>(statsPath).catch(() => undefined);
      await api("/sessions", {
        method: "POST",
        body: {
          kind: params.kind ?? "meditation",
          title: script.data?.title ?? params.title ?? "Meditation",
          duration_sec: secs,
          mood: params.mood || null,
          script_id: params.scriptId || null,
          audience: params.audience === "kids" ? "kids" : "adult",
        },
      });
      const after = await api<Stats>(statsPath).catch(() => undefined);
      if (after) qc.setQueryData(["stats"], after);
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["reflection"] });
      setDone({ secs, ok: true, earned: newlyEarned(before, after) });
      maybeAskForReview(after?.total_sessions);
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
      // Follow along: keep the line being read near the top third. Pauses for 6s after the person scrolls.
      const box = scrollBox.current;
      const room = box.content - box.view;
      if (room > 0 && Date.now() - box.userAt > 6000) {
        const n = voice === "ready" ? getNarrator() : null;
        const ratio = n && n.duration > 0 ? n.currentTime / n.duration : s / total;
        scrollRef.current?.scrollTo({ y: Math.max(0, Math.min(room, ratio * box.content - box.view * 0.3)), animated: true });
      }
    }, 250);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, total, voice]);

  const toggle = () => {
    if (!running) {
      anchor.current = { at: Date.now(), base: spent };
      if (Platform.OS !== "web" && spent === 0) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      if (voice === "ready" && !narrationDone) {
        getNarrator()?.play();
        refreshLockScreen();
      }
      playAmbient();
      playTone();
    } else {
      if (voice === "ready") getNarrator()?.pause();
      pauseAmbient();
      pauseTone();
    }
    setRunning((r) => !r);
  };

  // Switching voice mid-session: pause and start again from the top with the new guide.
  const restartForNewVoice = () => {
    setRunning(false);
    setNarrationDone(false);
    pauseAmbient();
    pauseTone();
    setSpent(0);
    setTotal(baseTotal);
  };

  const toggleMute = () => {
    const next = !muted;
    const p = getNarrator();
    if (p) p.muted = next;
    setMuted(next);
  };

  const voiceLoading = voice === "loading";

  const remaining = total - spent;
  const progress = spent / total;

  if (done && kids && (sleep || sleepEnded)) {
    return (
      <View style={[styles.root, styles.night, { paddingTop: insets.top, paddingBottom: insets.bottom + spacing.xl }]} testID="sleep-timer-screen">
        <Animated.View entering={FadeIn.duration(900)} style={styles.sleepBox}>
          <View style={styles.sleepMoon}>
            <Feather name="moon" size={36} color={colors.onKidsSun} />
          </View>
          <Text style={styles.sleepTitle}>Sweet dreams</Text>
          <Text style={styles.sleepSub} testID="sleep-timer-status">
            {sleep
              ? `The lullaby will gently fade out in ${fmt(sleepLeft)}`
              : "The lullaby has faded out. Goodnight."}
          </Text>
          <View style={styles.sleepChips}>
            {SLEEP_OPTIONS.map((m) => {
              const active = (sleep?.min ?? prefs.sleepMin) === m;
              return (
                <Press
                  key={m}
                  testID={`sleep-timer-${m}`}
                  style={[styles.sleepChip, active && styles.sleepChipActive]}
                  onPress={() => chooseSleep(m)}
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.sleepChipText, active && { color: colors.onKidsSun }]}>{m} min</Text>
                </Press>
              );
            })}
          </View>
          {sleep ? (
            <Press testID="sleep-timer-stop-button" style={styles.sleepGhost} onPress={stopSleep}>
              <Text style={styles.sleepGhostText}>Stop the lullaby now</Text>
            </Press>
          ) : null}
          {params.scriptId && script.data ? (
            <Press
              testID="session-next-chapter-button"
              style={[styles.secondaryBtn, { borderColor: "rgba(255,255,255,0.6)" }]}
              onPress={() => {
                stopAmbient();
                router.replace({ pathname: "/generate", params: { audience: "kids", mood: script.data!.mood, continue: script.data!.id, ctitle: script.data!.title, minutes: String(script.data!.duration_min) } });
              }}
            >
              <Feather name="book-open" size={16} color="#FFFFFF" />
              <Text style={[styles.secondaryBtnText, { color: "#FFFFFF" }]}>Write the next chapter</Text>
            </Press>
          ) : null}
          <Press testID="session-done-button" style={styles.sleepPrimary} onPress={leave}>
            <Text style={styles.sleepPrimaryText}>Done</Text>
          </Press>
          <Text style={styles.sleepNote}>Saved to your journey · {Math.round(done.secs / 60) || 1} min</Text>
        </Animated.View>
      </View>
    );
  }

  if (done) {
    return (
      <View style={[styles.root, styles.center, { paddingTop: insets.top, paddingBottom: insets.bottom + spacing.xl }]} testID="session-complete-screen">
        <Animated.View entering={FadeIn.duration(800)} style={styles.doneBox}>
          <View style={styles.doneIcon}><Feather name="check" size={28} color={colors.onBrandPrimary} /></View>
          <Text style={styles.doneTitle}>Well done.</Text>
          <Text style={styles.doneSub} testID="session-complete-message">
            {done.ok
              ? `${mins(done.secs)} added to your journey.`
              : done.guest
                ? `${mins(done.secs)}. Sign in to keep your streak and history.`
                : "Your session finished, but we couldn't save it. Check your connection."}
          </Text>
          <BadgeCelebration badges={done.earned ?? []} />
          {kids && params.scriptId && script.data ? (
            <Press
              testID="session-next-chapter-button"
              style={styles.secondaryBtn}
              onPress={() =>
                router.replace({ pathname: "/generate", params: { audience: "kids", mood: script.data!.mood, continue: script.data!.id, ctitle: script.data!.title, minutes: String(script.data!.duration_min) } })
              }
            >
              <Feather name="book-open" size={16} color={colors.brandPrimary} />
              <Text style={styles.secondaryBtnText}>Next chapter</Text>
            </Press>
          ) : null}
          <Press testID="session-done-button" style={styles.primary} onPress={leave}>
            <Text style={styles.primaryText}>Return</Text>
          </Press>
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={styles.root} testID="session-screen">
      <Image
        source={kids ? kidsScene(params.mood) : ambientScene(ambient)}
        style={styles.fill}
        contentFit="cover"
        transition={600}
        testID="session-scene"
      />
      {/* Photo shows strongly at the top, then melts into the page so the script stays easy to read. */}
      <LinearGradient
        colors={[`${colors.surface}B3`, `${colors.surface}40`, `${colors.surface}D9`, colors.surface]}
        locations={[0, 0.16, 0.4, 0.62]}
        style={styles.fill}
      />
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
        <View style={styles.topRight}>
          {params.scriptId && script.data ? (
            <Press testID="session-report-button" style={styles.iconBtn} onPress={() => setReport("ask")} accessibilityLabel="Report this content">
              <Feather name="flag" size={19} color={colors.muted} />
            </Press>
          ) : null}
          {params.scriptId && script.data ? (
            <Press
              testID="session-favorite-button"
              style={styles.iconBtn}
              onPress={() => favorite.mutate(!isFav)}
              accessibilityLabel={isFav ? "Remove from favourites" : "Save to favourites"}
            >
              <Feather name="heart" size={21} color={isFav ? colors.error : colors.onSurface} />
              {isFav ? <View style={styles.favDot} testID="session-favorite-active" /> : null}
            </Press>
          ) : null}
          {voice === "ready" ? (
            <Press testID="session-mute-button" style={styles.iconBtn} onPress={toggleMute} accessibilityLabel={muted ? "Unmute voice" : "Mute voice"}>
              <Feather name={muted ? "volume-x" : "volume-2"} size={22} color={colors.onSurface} />
            </Press>
          ) : null}
          {!(params.scriptId && script.data) && voice !== "ready" ? <View style={{ width: 44 }} /> : null}
        </View>
      </View>

      {voice !== "off" && voice !== "ready" ? (
        <View style={styles.voiceBar} testID="session-voice-status">
          {voice === "locked" ? (
            <>
              <Feather name="lock" size={16} color={colors.brandPrimary} />
              <Text style={styles.voiceText}>Hear it read aloud with Premium</Text>
              <Press testID="session-voice-unlock-button" onPress={() => router.push("/paywall")} style={styles.voiceAction}>
                <Text style={styles.voiceActionText}>Unlock</Text>
              </Press>
            </>
          ) : voice === "consent" ? (
            <>
              <Feather name="cpu" size={16} color={colors.brandPrimary} />
              <Text style={styles.voiceText}>The voice uses AI. Allow it to listen.</Text>
              <Press testID="session-voice-consent-button" onPress={() => router.push("/ai-consent")} style={styles.voiceAction}>
                <Text style={styles.voiceActionText}>Review</Text>
              </Press>
            </>
          ) : voiceLoading ? (
            <>
              <ActivityIndicator size="small" color={colors.brandPrimary} />
              <Text style={styles.voiceText}>{"Preparing your guide's voice…"}</Text>
              <Press testID="session-skip-voice-button" onPress={skipVoice} style={styles.voiceAction}>
                <Text style={styles.voiceActionText}>Skip</Text>
              </Press>
            </>
          ) : (
            <>
              <Feather name="alert-circle" size={16} color={colors.error} />
              <Text style={styles.voiceText} testID="session-voice-error-text">{voiceMsg ?? "Couldn't load the voice."}</Text>
              {!voiceMsg ? (
                <Press testID="session-voice-retry-button" onPress={loadVoice} style={styles.voiceAction}>
                  <Text style={styles.voiceActionText}>Retry</Text>
                </Press>
              ) : null}
              <Press testID="session-voice-continue-silent" onPress={skipVoice} style={styles.voiceAction}>
                <Text style={styles.voiceActionText}>Read silently</Text>
              </Press>
            </>
          )}
        </View>
      ) : null}

      <View style={styles.timerWrap}>
        <Text style={styles.timer} testID="session-timer">{fmt(remaining)}</Text>
        <View style={styles.track}>
          <View style={[styles.bar, { width: `${progress * 100}%` }]} />
        </View>
        {params.scriptId && isSubscribed ? (
          <View style={{ marginTop: spacing.lg }}>
            <VoiceChip testID="session-voice-chip" kids={kids} onChange={restartForNewVoice} />
          </View>
        ) : null}
      </View>

      {params.scriptId ? (
        <ScrollView
          ref={scrollRef}
          style={styles.script}
          contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.xl }}
          onLayout={(e) => (scrollBox.current.view = e.nativeEvent.layout.height)}
          onContentSizeChange={(_, h) => (scrollBox.current.content = h)}
          onScrollBeginDrag={() => (scrollBox.current.userAt = Date.now())}
          scrollEventThrottle={64}
          testID="session-script-scroll"
        >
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

      <View style={styles.ambientWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ambientRow}>
          {AMBIENTS.map((a) => {
            const active = a.id === ambient;
            return (
              <Press
                key={a.id}
                testID={`ambient-${a.id}`}
                style={[styles.ambChip, active && styles.ambChipActive]}
                onPress={() => chooseAmbient(a.id)}
                accessibilityState={{ selected: active }}
              >
                <Feather name={a.icon as any} size={15} color={active ? colors.onSurfaceInverse : colors.onSurfaceSecondary} />
                <Text style={[styles.ambText, active && { color: colors.onSurfaceInverse }]}>{a.label}</Text>
              </Press>
            );
          })}
        </ScrollView>
      </View>

      {!kids ? (
        <View style={styles.ambientWrap} testID="session-tone-row">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ambientRow}>
            <View style={styles.toneLabel}>
              <Feather name="activity" size={15} color={colors.brandPrimary} />
              <Text style={styles.toneLabelText}>Brainwaves</Text>
              {!isSubscribed ? <Feather name="lock" size={12} color={colors.muted} /> : null}
            </View>
            {(["off", ...WAVES.map((w) => w.id)] as (WaveId | "off")[]).map((id) => {
              const active = id === tone;
              const label = id === "off" ? "Off" : WAVES.find((w) => w.id === id)!.short;
              return (
                <Press
                  key={id}
                  testID={`session-tone-${id}`}
                  style={[styles.ambChip, active && styles.ambChipActive]}
                  onPress={() => chooseTone(id)}
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.ambText, active && { color: colors.onSurfaceInverse }]}>{label}</Text>
                </Press>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {ambient !== "off" ? (
        <View style={styles.volRow} testID="ambient-volume-row">
          <Feather name="volume" size={16} color={colors.muted} />
          <Slider
            testID="ambient-volume-slider"
            style={styles.slider}
            minimumValue={0}
            maximumValue={1}
            step={0.05}
            value={bg}
            onValueChange={setBg}
            onSlidingComplete={(v: number) => prefs.update({ bgVolume: v })}
            minimumTrackTintColor={colors.brandPrimary}
            maximumTrackTintColor={colors.borderStrong}
            thumbTintColor={colors.brandPrimary}
            accessibilityLabel="Background sound volume"
          />
          <Feather name="volume-2" size={16} color={colors.muted} />
        </View>
      ) : null}

      <View style={[styles.controls, { paddingBottom: insets.bottom + spacing.xl }]}>
        <Press
          testID="session-play-pause-button"
          style={[styles.play, voiceLoading && { opacity: 0.4 }]}
          onPress={toggle}
          disabled={voiceLoading}
        >
          <Feather name={running ? "pause" : "play"} size={30} color={colors.onBrandPrimary} />
        </Press>
        {spent >= 30 && !running ? (
          <Press testID="session-finish-early-button" onPress={() => finish(spent)} style={styles.finishEarly}>
            <Text style={styles.finishEarlyText}>Finish & save</Text>
          </Press>
        ) : null}
      </View>
      <Modal visible={report !== null} transparent animationType="fade" onRequestClose={() => setReport(null)}>
        <View style={styles.reportBackdrop}>
          <View style={styles.reportSheet} testID="session-report-modal">
            <Text style={styles.reportTitle}>{report === "done" ? "Thank you" : "Report this content?"}</Text>
            <Text style={styles.reportBody}>
              {report === "done"
                ? "We've received your report and will review this meditation. You can close it anytime."
                : report === "error"
                  ? "We couldn't send your report. Check your connection and try again, or email us from Profile → Contact support."
                  : "If anything in this AI-written meditation or story felt upsetting, inappropriate or wrong, let us know and we'll review it."}
            </Text>
            {report === "done" ? (
              <Press testID="session-report-close" style={styles.reportPrimary} onPress={() => setReport(null)}>
                <Text style={styles.reportPrimaryText}>Close</Text>
              </Press>
            ) : (
              <>
                <Press testID="session-report-confirm" style={styles.reportPrimary} disabled={report === "sending"} onPress={sendReport}>
                  {report === "sending" ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.reportPrimaryText}>Send report</Text>}
                </Press>
                <Press testID="session-report-cancel" style={styles.reportCancel} onPress={() => setReport(null)}>
                  <Text style={styles.reportCancelText}>Cancel</Text>
                </Press>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  reportBackdrop: { flex: 1, backgroundColor: "rgba(20,20,18,0.45)", justifyContent: "flex-end" },
  reportSheet: { backgroundColor: c.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.xl, paddingBottom: spacing["2xl"], gap: spacing.md },
  reportTitle: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface },
  reportBody: { fontSize: 15, lineHeight: 22, color: c.onSurfaceSecondary },
  reportPrimary: { height: 56, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  reportPrimaryText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "600" },
  reportCancel: { height: 44, alignItems: "center", justifyContent: "center" },
  reportCancelText: { color: c.onSurfaceSecondary, fontSize: 15, fontWeight: "600" },
  root: { flex: 1, backgroundColor: c.surface },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  center: { alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.lg, gap: spacing.sm },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  topRight: { flexDirection: "row", alignItems: "center" },
  favDot: { position: "absolute", top: 12, right: 11, width: 6, height: 6, borderRadius: 3, backgroundColor: c.error },
  ambientWrap: { height: 56, justifyContent: "center" },
  ambientRow: { paddingHorizontal: spacing.xl, gap: spacing.sm, alignItems: "center" },
  ambChip: {
    flexShrink: 0,
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
  },
  ambChipActive: { backgroundColor: c.surfaceInverse, borderColor: c.surfaceInverse },
  ambText: { fontSize: 13, fontWeight: "600", color: c.onSurfaceSecondary },
  secondaryBtn: { height: 48, paddingHorizontal: spacing.xl, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.md },
  secondaryBtnText: { fontSize: 15, fontWeight: "600", color: c.brandPrimary },
  toneLabel: { flexDirection: "row", alignItems: "center", gap: spacing.xs, paddingRight: spacing.xs },
  toneLabelText: { fontSize: 13, fontWeight: "700", color: c.brandPrimary },
  volRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.xl, height: 44 },
  slider: { flex: 1, height: 40 },
  night: { backgroundColor: c.kidsNight, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl },
  sleepBox: { alignItems: "center", gap: spacing.md, width: "100%" },
  sleepMoon: { width: 88, height: 88, borderRadius: 44, backgroundColor: c.kidsSun, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  sleepTitle: { fontFamily: fonts.kids, fontSize: 34, color: c.onKidsNight },
  sleepSub: { fontSize: 16, color: c.onKidsNight, opacity: 0.85, textAlign: "center", lineHeight: 24 },
  sleepChips: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.md },
  sleepChip: { flexShrink: 0, height: 40, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: c.onKidsNight, justifyContent: "center" },
  sleepChipActive: { backgroundColor: c.kidsSun, borderColor: c.kidsSun },
  sleepChipText: { fontSize: 14, fontWeight: "600", color: c.onKidsNight },
  sleepGhost: { height: 44, justifyContent: "center" },
  sleepGhostText: { color: c.onKidsNight, fontSize: 14, fontWeight: "600", opacity: 0.85 },
  sleepPrimary: { alignSelf: "stretch", height: 56, borderRadius: radius.pill, backgroundColor: c.onKidsNight, alignItems: "center", justifyContent: "center" },
  sleepPrimaryText: { color: c.kidsNight, fontSize: 16, fontWeight: "700" },
  sleepNote: { fontSize: 12, color: c.onKidsNight, opacity: 0.6 },
  voiceBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.xl,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: c.surfaceSecondary,
    borderWidth: 1,
    borderColor: c.border,
  },
  voiceText: { flex: 1, fontSize: 13, color: c.onSurfaceSecondary },
  voiceAction: { height: 44, justifyContent: "center", paddingHorizontal: spacing.xs },
  voiceActionText: { fontSize: 13, fontWeight: "600", color: c.brandPrimary },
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
