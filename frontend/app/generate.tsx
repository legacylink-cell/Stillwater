import { Feather } from "@react-native-vector-icons/feather";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, ScrollView, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardStickyView, type KeyboardAwareScrollViewRef } from "react-native-keyboard-controller";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAiConsent } from "@/src/ai-consent";
import { api, LimitError, streamMeditation, type Script, type Usage } from "@/src/api";
import { Press } from "@/src/components/press";
import { VoiceChip } from "@/src/components/voice-picker";
import { useSubscription } from "@/src/revenuecat";
import { usePrefs } from "@/src/prefs";
import { storage } from "@/src/utils/storage";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const MOODS = ["Anxious", "Tired", "Restless", "Sad", "Overwhelmed", "Unfocused", "Grateful", "Calm"];
const DURATIONS = [3, 5, 10, 15];
const KIDS_MOODS = ["Bedtime", "Worried", "Wiggly", "Big feelings", "Grumpy", "Happy"];
const KIDS_DURATIONS = [3, 5, 8];
const STORY_STYLES = [
  { id: "surprise", label: "Surprise me" },
  { id: "mystery", label: "Mystery" },
  { id: "funny", label: "Funny" },
  { id: "magical", label: "Magical" },
  { id: "adventure", label: "Adventure" },
  { id: "cozy", label: "Cozy" },
] as const;
type StoryStyle = (typeof STORY_STYLES)[number]["id"];

export default function Generate() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isSubscribed, isLoading: subLoading } = useSubscription();
  const qc = useQueryClient();
  const usage = useQuery({ queryKey: ["usage"], queryFn: () => api<Usage>("/usage") });
  const freeLeft = usage.data ? Math.max(0, usage.data.free_tries_limit - usage.data.free_tries_used) : null;
  const [limit, setLimit] = useState<{ text: string; status: 402 | 429 } | null>(null);
  const prefs = usePrefs();
  const { audience, preset, mood: moodParam, continue: continueFrom, ctitle, minutes: minutesParam } = useLocalSearchParams<{
    minutes?: string;
    audience?: string;
    preset?: string;
    mood?: string;
    continue?: string;
    ctitle?: string;
  }>();
  const consent = useAiConsent();
  const kids = audience === "kids";
  const bedtime = kids && preset === "bedtime";
  const freeTry = !isSubscribed && !kids;
  // Free users get a few AI meditations to try; kids stories are Premium.
  const needsPremium = !subLoading && !isSubscribed && (kids || freeLeft === 0);

  // Nothing is sent to the AI services until the person has allowed it.
  useEffect(() => {
    if (consent.loaded && !consent.granted) {
      const base = bedtime ? "/generate?audience=kids&preset=bedtime" : kids ? "/generate?audience=kids" : "/generate";
      // Keep a "next chapter" request through the consent screen.
      const next = continueFrom
        ? `${base}&continue=${encodeURIComponent(continueFrom)}&ctitle=${encodeURIComponent(ctitle ?? "")}&mood=${encodeURIComponent(moodParam ?? "")}&minutes=${minutesParam ?? ""}`
        : base;
      router.replace({ pathname: "/ai-consent", params: { next } });
    }
  }, [consent.loaded, consent.granted, bedtime, kids, router, continueFrom, ctitle, moodParam, minutesParam]);
  const moods = kids ? KIDS_MOODS : MOODS;
  const durations = kids ? KIDS_DURATIONS : DURATIONS;
  const [mood, setMood] = useState<string | null>(moods.find((m) => m.toLowerCase() === (moodParam ?? "").toLowerCase()) ?? null);
  const [minutes, setMinutes] = useState(() => {
    const m = Number(minutesParam);
    return durations.includes(m) ? m : 5;
  });
  const [note, setNote] = useState("");
  // Kids: tonight's story style, remembered for next time.
  const [storyStyle, setStoryStyleState] = useState<StoryStyle>("surprise");
  useEffect(() => {
    storage.getItem<string>("kids_story_style", "surprise").then((s) => {
      const id = s === "cosy" ? "cozy" : s;
      if (STORY_STYLES.some((x) => x.id === id)) setStoryStyleState(id as StoryStyle);
    });
  }, []);
  const setStoryStyle = (s: StoryStyle) => {
    setStoryStyleState(s);
    storage.setItem("kids_story_style", s);
  };
  const [moodHint, setMoodHint] = useState(false);
  const formRef = useRef<KeyboardAwareScrollViewRef>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [script, setScript] = useState<Script | null>(null);
  // The last meditation, kept when "Change mood" is tapped so the person can go back to it.
  const [prev, setPrev] = useState<{ text: string; script: Script; mood: string | null; minutes: number } | null>(null);
  const restorePrev = () => {
    if (!prev) return;
    setText(prev.text);
    setScript(prev.script);
    setMood(prev.mood);
    setMinutes(prev.minutes);
    setError(null);
    setPrev(null);
  };

  const generate = async (over?: { mood: string; minutes: number; note: string }) => {
    const m = over?.mood ?? mood;
    const mins = over?.minutes ?? minutes;
    const n = over?.note ?? note;
    if (!m || !consent.granted || needsPremium) return;
    setError(null);
    setLimit(null);
    setText("");
    setScript(null);
    setBusy(true);
    try {
      const s = await streamMeditation(
        { mood: m.toLowerCase(), duration_min: mins, note: n.trim() || undefined, audience: kids ? "kids" : "adult", free_try: freeTry, continue_from: continueFrom || undefined, story_style: kids && !continueFrom ? storyStyle : undefined },
        (d) => setText((t) => t + d),
      );
      setScript(s);
      qc.invalidateQueries({ queryKey: ["usage"] });
      qc.invalidateQueries({ queryKey: ["meditations"] });
      // Start recording the narrator's voice right away so it's ready by the time the session opens.
      if (isSubscribed || s.free_try) api(`/meditations/${s.id}/audio?voice=${kids ? prefs.kidsVoice : prefs.voice}`, { method: "POST" }).catch(() => {});
      if (kids && n.trim()) storage.setItem("kids_note", n.trim());
      if (bedtime) setTimeout(() => begin(s, m), 1200);
    } catch (e: any) {
      if (e instanceof LimitError) setLimit({ text: e.message, status: e.status });
      else setError(e?.message ?? "Something went wrong.");
      qc.invalidateQueries({ queryKey: ["usage"] });
    } finally {
      setBusy(false);
    }
  };

  const begin = (s: Script | null = script, m: string | null = mood) => {
    if (!s) return;
    router.replace({
      pathname: "/session",
      params: {
        minutes: String(s.duration_min),
        kind: "ai",
        title: s.title,
        scriptId: s.id,
        mood: m ?? "",
        audience: kids ? "kids" : "adult",
        ambient: kids ? "lullaby" : "off",
      },
    });
  };

  // Bedtime routine: write tonight's story straight away (uses the child's saved name).
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!bedtime || autoStarted.current || !consent.granted || subLoading || needsPremium) return;
    autoStarted.current = true;
    (async () => {
      const saved = (await storage.getItem<string>("kids_note", "")) ?? "";
      setMood("Bedtime");
      setMinutes(5);
      setNote(saved);
      generate({ mood: "Bedtime", minutes: 5, note: saved });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bedtime, consent.granted, subLoading, needsPremium]);

  const showResult = busy || !!text;
  const premiumGate = needsPremium || limit?.status === 402;
  if (!consent.granted) return <View style={styles.root} testID="generate-screen" />;

  return (
    <View style={styles.root} testID="generate-screen">
      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        <Text style={styles.title}>{bedtime ? "Bedtime story" : kids ? "Make a calm story" : "Write my meditation"}</Text>
        <Press testID="generate-close-button" style={styles.iconBtn} onPress={() => router.back()} accessibilityLabel="Close">
          <Feather name="x" size={22} color={colors.onSurface} />
        </Press>
      </View>

      {showResult ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.xl }}>
          <Text style={styles.label}>{mood} · {minutes} min</Text>
          {busy && !text ? (
            <View style={styles.writing} testID="generate-loading">
              <ActivityIndicator color={colors.brandPrimary} />
              <Text style={styles.muted}>{kids ? "Your storyteller is writing…" : "Your guide is writing…"}</Text>
            </View>
          ) : null}
          <Animated.Text entering={FadeIn} style={styles.stream} testID="generate-stream-text">{text}</Animated.Text>
          {error ? <Text style={styles.err} testID="generate-error">{error}</Text> : null}
        </ScrollView>
      ) : (
        <KeyboardAwareScrollView ref={formRef} bottomOffset={120} contentContainerStyle={{ paddingBottom: spacing.xl }} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
          {premiumGate ? (
            <View style={[styles.pad, styles.notice]} testID="generate-premium-gate">
              <Feather name="feather" size={18} color={colors.brandPrimary} />
              <Text style={styles.noticeText}>
                {kids
                  ? "Kids stories are part of Premium. Start a 7-day free trial to make one tonight."
                  : "You've used your 3 free meditations. Start a 7-day free trial to keep creating, with every voice and the Kids corner."}
              </Text>
            </View>
          ) : limit ? (
            <View style={[styles.pad, styles.notice]} testID="generate-monthly-limit">
              <Feather name="moon" size={18} color={colors.brandPrimary} />
              <Text style={styles.noticeText}>{limit.text}</Text>
            </View>
          ) : freeTry && freeLeft !== null ? (
            <View style={[styles.pad, styles.notice]} testID="generate-free-tries">
              <Feather name="gift" size={18} color={colors.brandPrimary} />
              <Text style={styles.noticeText}>
                {`${freeLeft} of ${usage.data?.free_tries_limit ?? 3} free meditations left, with the calm voice included.`}
              </Text>
            </View>
          ) : null}
          {continueFrom ? (
            <View style={[styles.pad, styles.chapterBanner]} testID="generate-next-chapter-banner">
              <Text style={styles.chapterText}>Next chapter of “{ctitle}”. Same friends, a brand-new adventure tonight.</Text>
            </View>
          ) : null}
          <Text style={[styles.label, styles.pad]}>{kids ? "How is your little one feeling?" : "How are you feeling?"}</Text>
          {moodHint && !mood ? (
            <Text style={[styles.hint, styles.pad]} testID="generate-mood-hint">Pick a feeling first, then tap Create.</Text>
          ) : null}
          <View style={styles.moodGrid}>
            {moods.map((m) => {
              const active = m === mood;
              return (
                <Press key={m} testID={`mood-${m.toLowerCase().replace(/\s+/g, "-")}`} style={[styles.chip, active && styles.chipActive, moodHint && !mood && styles.chipHint]} onPress={() => setMood(m)}>
                  <Text style={[styles.chipText, active && { color: colors.onSurfaceInverse }]}>{m}</Text>
                </Press>
              );
            })}
          </View>

          <Text style={[styles.label, styles.pad, { marginTop: spacing["2xl"] }]}>How long?</Text>
          <View style={styles.chipRowWrap}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {durations.map((d) => {
                const active = d === minutes;
                return (
                  <Press key={d} testID={`duration-${d}`} style={[styles.chip, active && styles.chipActive]} onPress={() => setMinutes(d)}>
                    <Text style={[styles.chipText, active && { color: colors.onSurfaceInverse }]}>{d} min</Text>
                  </Press>
                );
              })}
            </ScrollView>
          </View>

          {kids && !continueFrom ? (
            <>
              <Text style={[styles.label, styles.pad, { marginTop: spacing.xl }]}>Tonight’s story style</Text>
              <View style={styles.chipRowWrap}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                  {STORY_STYLES.map((s) => {
                    const active = s.id === storyStyle;
                    return (
                      <Press key={s.id} testID={`story-style-${s.id}`} style={[styles.chip, active && styles.chipActive]} onPress={() => setStoryStyle(s.id)}>
                        <Text style={[styles.chipText, active && { color: colors.onSurfaceInverse }]}>{s.label}</Text>
                      </Press>
                    );
                  })}
                </ScrollView>
              </View>
            </>
          ) : null}

          <Text style={[styles.label, styles.pad, { marginTop: spacing.xl }]}>
            {kids ? "Child's name or favorite thing (optional)" : "Anything on your mind? (optional)"}
          </Text>
          <View style={styles.pad}>
            <TextInput
              testID="generate-note-input"
              value={note}
              onChangeText={setNote}
              placeholder={kids ? "Maya, loves dolphins and the moon…" : "A big meeting tomorrow, trouble sleeping…"}
              placeholderTextColor={colors.muted}
              style={styles.input}
              multiline
              maxLength={300}
              returnKeyType="done"
              submitBehavior="blurAndSubmit"
            />
          </View>
          {isSubscribed ? (
            <View style={[styles.pad, { marginTop: spacing.xl, alignItems: "flex-start" }]}>
              <Text style={[styles.label, { marginTop: 0 }]}>{kids ? "Who reads the story?" : "Who guides you?"}</Text>
              <VoiceChip testID="generate-voice-chip" kids={kids} />
            </View>
          ) : null}
          {error ? <Text style={[styles.err, styles.pad]} testID="generate-error">{error}</Text> : null}
        </KeyboardAwareScrollView>
      )}

      <KeyboardStickyView offset={{ opened: insets.bottom }}>
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}>
        {script ? (
          <View style={{ gap: spacing.sm }}>
            <Press testID="generate-begin-session-button" style={styles.primary} onPress={() => begin()}>
              <Feather name="play" size={18} color={colors.onBrandPrimary} />
              <Text style={styles.primaryText}>Begin session</Text>
            </Press>
            <Press testID="generate-again-button" style={styles.secondary} onPress={() => { if (script) setPrev({ text, script, mood, minutes }); setText(""); setScript(null); }}>
              <Text style={styles.secondaryText}>Change mood</Text>
            </Press>
          </View>
        ) : error && showResult ? (
          <Press testID="generate-retry-button" style={styles.primary} onPress={() => generate()}>
            <Text style={styles.primaryText}>Try again</Text>
          </Press>
        ) : premiumGate ? (
          <Press testID="generate-start-trial-button" style={styles.primary} onPress={() => router.push("/paywall")}>
            <Feather name="feather" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.primaryText}>Start free trial</Text>
          </Press>
        ) : (
          <View style={{ gap: spacing.sm }}>
          <Press
            testID="generate-submit-button"
            style={[styles.primary, (busy || !!limit) && { opacity: 0.45 }]}
            disabled={busy || !!limit}
            onPress={() => {
              Keyboard.dismiss();
              if (!mood) {
                setMoodHint(true);
                formRef.current?.scrollTo({ y: 0, animated: true });
                return;
              }
              generate();
            }}
          >
            {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : (
              <>
                <Feather name="edit-3" size={18} color={colors.onBrandPrimary} />
                <Text style={styles.primaryText}>{kids ? "Create story" : "Create meditation"}</Text>
              </>
            )}
          </Press>
          {prev && !busy ? (
            <Press testID="generate-back-to-previous-button" style={styles.secondary} onPress={restorePrev}>
              <Text style={styles.secondaryText} numberOfLines={1}>← Back to “{prev.script.title}”</Text>
            </Press>
          ) : null}
          </View>
        )}
      </View>
      </KeyboardStickyView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  notice: {
    flexDirection: "row",
    gap: spacing.md,
    alignItems: "flex-start",
    marginHorizontal: spacing.xl,
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: c.surfaceSecondary,
    borderWidth: 1,
    borderColor: c.border,
  },
  noticeText: { flex: 1, fontSize: 14, lineHeight: 20, color: c.onSurfaceSecondary },
  root: { flex: 1, backgroundColor: c.surface },
  pad: { paddingHorizontal: spacing.xl },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: spacing.xl, paddingRight: spacing.md, paddingBottom: spacing.md },
  title: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 14, fontWeight: "600", color: c.onSurfaceSecondary, marginTop: spacing.md, marginBottom: spacing.md },
  moodGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, paddingHorizontal: spacing.xl },
  chipRowWrap: { height: 56, justifyContent: "center" },
  chipRow: { paddingHorizontal: spacing.xl, gap: spacing.sm, alignItems: "center" },
  chip: {
    flexShrink: 0,
    height: 40,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
    justifyContent: "center",
  },
  chipActive: { backgroundColor: c.surfaceInverse, borderColor: c.surfaceInverse },
  chapterBanner: { marginBottom: spacing.md },
  chapterText: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: c.onSurface, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, padding: spacing.md, overflow: "hidden" },
  chipHint: { borderColor: c.brandPrimary, borderWidth: 2 },
  hint: { fontSize: 13, fontWeight: "700", color: c.onSurface, marginTop: -spacing.sm, marginBottom: spacing.sm },
  chipText: { fontSize: 14, fontWeight: "600", color: c.onSurfaceSecondary },
  input: {
    minHeight: 96,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceTertiary,
    padding: spacing.lg,
    fontSize: 15,
    color: c.onSurfaceTertiary,
    textAlignVertical: "top",
  },
  writing: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.lg },
  muted: { color: c.muted },
  stream: { fontFamily: fonts.display, fontSize: 18, lineHeight: 30, color: c.onSurfaceSecondary, marginTop: spacing.sm },
  err: { color: c.error, marginTop: spacing.lg, fontSize: 14 },
  footer: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
  primary: {
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: c.brandPrimary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  primaryText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "600" },
  secondary: { height: 44, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: c.onSurfaceSecondary, fontSize: 14, fontWeight: "600" },
}));
