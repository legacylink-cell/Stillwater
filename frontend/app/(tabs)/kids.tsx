import { Feather } from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, type Href } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, type Script } from "@/src/api";
import { useAuth } from "@/src/auth";
import { KidsSky } from "@/src/components/kids-sky";
import { Press } from "@/src/components/press";
import { KIDS_FAVORITES_PATH, storySessionHref } from "@/src/kids";
import { usesNativeTabs } from "@/src/navigation";
import { useSubscription } from "@/src/revenuecat";
import { kidsScene } from "@/src/scenes";
import { useScrollTopOnFocus } from "@/src/use-scroll-top";
import { fonts, makeStyles, radius, spacing, useTheme, type ThemeColors } from "@/src/theme";

const GAMES: { id: string; name: string; sub: string; icon: string; bg: keyof ThemeColors; fg: keyof ThemeColors }[] = [
  { id: "balloon", name: "Balloon breaths", sub: "Fill up a big balloon, then let it float", icon: "circle", bg: "kidsBerry", fg: "onKidsBerry" },
  { id: "snake", name: "Snake breaths", sub: "Smell a flower, then hiss like a snake", icon: "wind", bg: "kidsMint", fg: "onKidsMint" },
  { id: "bee", name: "Bumblebee breaths", sub: "Breathe in, then hum like a sleepy bee", icon: "music", bg: "kidsLilac", fg: "onKidsLilac" },
];

export default function Kids() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const scrollRef = useScrollTopOnFocus();
  const { isSubscribed } = useSubscription();
  const { guest, exitGuest } = useAuth();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const go = (href: Href) => (guest ? exitGuest() : router.push(isSubscribed ? href : "/paywall"));
  const favs = useQuery({ queryKey: ["favorites", "kids"], queryFn: () => api<Script[]>(KIDS_FAVORITES_PATH), enabled: isSubscribed });

  return (
    <View style={styles.root} testID="kids-screen">
      <LinearGradient colors={[colors.kidsSky, colors.kidsCream]} locations={[0, 0.45]} style={styles.sky} />
      <View style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
        <KidsSky />
        <Text style={styles.title}>Kids corner</Text>
        <Text style={styles.sub}>Calm stories and playful breathing for ages 4–10</Text>
      </View>

      <ScrollView ref={scrollRef} contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: bottomChrome + spacing.xl }} showsVerticalScrollIndicator={false}>
        <Press testID="kids-calm-now-button" style={styles.calmNow} onPress={() => router.push("/calm-now")}>
          <View style={styles.calmIcon}>
            <Feather name="wind" size={24} color={colors.kidsNight} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.calmTitle}>Meltdown? Calm now</Text>
            <Text style={styles.calmSub}>90 seconds: what to say, breathe together, steady yourself</Text>
          </View>
          <Feather name="chevron-right" size={22} color={colors.onKidsNight} />
        </Press>
        {!isSubscribed ? (
          <Press testID="kids-unlock-banner" style={styles.lock} onPress={() => (guest ? exitGuest() : router.push("/paywall"))}>
            <Feather name="lock" size={18} color={colors.onKidsNight} />
            <Text style={styles.lockText}>{guest ? "Sign in to open the Kids corner" : "Kids corner is part of Premium"}</Text>
            <Text style={styles.lockCta}>{guest ? "Sign in" : "Unlock"}</Text>
          </Press>
        ) : null}

        <Animated.View entering={ZoomIn.springify().damping(14)}>
          <Press
            testID="kids-bedtime-routine-card"
            style={styles.routine}
            onPress={() => go({ pathname: "/kids-breathing", params: { game: "balloon", routine: "bedtime" } })}
          >
            {[[18, 14, 12], [70, 40, 9], [210, 18, 10], [250, 70, 13]].map(([l, t, s], i) => (
              <Feather key={i} name="star" size={s} color={colors.kidsSun} style={{ position: "absolute", left: l, top: t, opacity: 0.8 }} />
            ))}
            <View style={styles.routineMoon}>
              <Feather name="moon" size={30} color={colors.onKidsSun} />
            </View>
            <Text style={styles.routineTitle}>Bedtime routine</Text>
            <Text style={styles.routineSub}>Balloon breathing, then a story with a soft lullaby</Text>
            <View style={styles.routinePlay}>
              <Feather name={isSubscribed ? "play" : "lock"} size={18} color={colors.onKidsSun} />
              <Text style={styles.routinePlayText}>{"Let's get cozy"}</Text>
            </View>
          </Press>
        </Animated.View>

        <Animated.View entering={ZoomIn.delay(100).springify().damping(14)}>
          <Press
            testID="kids-story-card"
            style={styles.story}
            onPress={() => go({ pathname: "/generate", params: { audience: "kids" } })}
          >
            <View style={styles.storyIcon}>
              <Feather name="book-open" size={30} color={colors.onKidsSun} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.storyTitle}>Story time</Text>
              <Text style={styles.storySub}>A calm story, read aloud just for them</Text>
            </View>
            <Feather name={isSubscribed ? "chevron-right" : "lock"} size={22} color={colors.onKidsSun} />
          </Press>
        </Animated.View>

        {isSubscribed ? (
          <>
            <Text style={styles.section}>Favourite stories</Text>
            {favs.data && favs.data.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -spacing.xl }} contentContainerStyle={styles.favRow}>
                {favs.data.map((s) => (
                  <View key={s.id} style={{ gap: spacing.xs }}>
                  <Press testID={`kids-favorite-${s.id}`} style={styles.fav} onPress={() => router.push(storySessionHref(s))}>
                    <Image source={kidsScene(s.mood)} style={StyleSheet.absoluteFill} contentFit="cover" />
                    <LinearGradient colors={["transparent", "rgba(20,24,60,0.78)"]} locations={[0.25, 1]} style={StyleSheet.absoluteFill} />
                    <View style={styles.favHeart}>
                      <Feather name="heart" size={16} color={colors.error} />
                    </View>
                    <View style={{ flex: 1 }} />
                    <Text style={styles.favTitle} numberOfLines={2}>{s.title}</Text>
                    <Text style={styles.favSub}>{s.chapter ? `Chapter ${s.chapter} · ` : ""}{s.duration_min} min</Text>
                  </Press>
                  <Press
                    testID={`kids-next-chapter-${s.id}`}
                    style={styles.nextChapter}
                    onPress={() => router.push({ pathname: "/generate", params: { audience: "kids", mood: s.mood, continue: s.id, ctitle: s.title, minutes: String(s.duration_min) } })}
                  >
                    <Feather name="book-open" size={14} color={colors.brandPrimary} />
                    <Text style={styles.nextChapterText}>Next chapter</Text>
                  </Press>
                  </View>
                ))}
              </ScrollView>
            ) : (
              <Text style={styles.favEmpty} testID="kids-favorites-empty">
                Tap the heart during a story to save it here for bedtime replays.
              </Text>
            )}
          </>
        ) : null}

        <Text style={styles.section}>Breathing games</Text>
        <View style={styles.gameGrid}>
          {GAMES.map((g, i) => (
            <Animated.View key={g.id} entering={ZoomIn.delay(180 + i * 90).springify().damping(14)} style={i === 0 ? styles.gameWide : styles.gameHalf}>
              <Press
                testID={`kids-game-${g.id}`}
                style={[styles.game, { backgroundColor: colors[g.bg] }]}
                onPress={() => go({ pathname: "/kids-breathing", params: { game: g.id } })}
              >
                <View style={styles.gameIcon}>
                  <Feather name={g.icon as any} size={26} color={colors[g.fg]} />
                </View>
                <Text style={[styles.gameTitle, { color: colors[g.fg] }]} numberOfLines={2}>{g.name}</Text>
                <Text style={[styles.gameSub, { color: colors[g.fg] }]} numberOfLines={3}>{g.sub}</Text>
                {!isSubscribed ? (
                  <View style={styles.gameLock}>
                    <Feather name="lock" size={14} color={colors[g.fg]} />
                  </View>
                ) : null}
              </Press>
            </Animated.View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.kidsCream },
  sky: { position: "absolute", top: 0, left: 0, right: 0, height: 420 },
  header: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, minHeight: 170, justifyContent: "flex-end", overflow: "hidden" },
  title: { fontFamily: fonts.kids, fontSize: 38, color: c.onKidsSky },
  calmNow: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderRadius: 28, backgroundColor: c.kidsNight, marginBottom: spacing.lg, minHeight: 88 },
  calmIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.kidsSun, alignItems: "center", justifyContent: "center" },
  calmTitle: { fontFamily: fonts.kids, fontSize: 20, color: c.onKidsNight },
  calmSub: { fontSize: 13, lineHeight: 18, color: c.onKidsNight, opacity: 0.8, marginTop: 2 },
  sub: { fontFamily: fonts.kids, fontSize: 15, color: c.onKidsSky, opacity: 0.75, marginTop: spacing.xs },
  lock: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: c.kidsNight,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    minHeight: 52,
    marginBottom: spacing.lg,
  },
  lockText: { flex: 1, color: c.onKidsNight, fontSize: 14, fontFamily: fonts.kids },
  lockCta: { color: c.kidsSun, fontSize: 15, fontFamily: fonts.kids },
  routine: { borderRadius: 28, backgroundColor: c.kidsNight, padding: spacing.xl, overflow: "hidden", gap: spacing.xs, marginBottom: spacing.lg },
  routineMoon: { width: 60, height: 60, borderRadius: 30, backgroundColor: c.kidsSun, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  routineTitle: { fontFamily: fonts.kids, fontSize: 28, color: c.onKidsNight },
  routineSub: { fontFamily: fonts.kids, fontSize: 15, color: c.onKidsNight, opacity: 0.8, lineHeight: 21 },
  routinePlay: {
    marginTop: spacing.lg,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: c.kidsSun,
    paddingHorizontal: spacing.xl,
    height: 52,
    borderRadius: radius.pill,
  },
  routinePlayText: { fontFamily: fonts.kids, fontSize: 17, color: c.onKidsSun },
  story: { flexDirection: "row", alignItems: "center", gap: spacing.lg, borderRadius: 28, backgroundColor: c.kidsSun, padding: spacing.xl },
  storyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: "rgba(255,255,255,0.6)", alignItems: "center", justifyContent: "center" },
  storyTitle: { fontFamily: fonts.kids, fontSize: 26, color: c.onKidsSun },
  storySub: { fontFamily: fonts.kids, fontSize: 14, color: c.onKidsSun, opacity: 0.8, marginTop: 2 },
  section: { fontFamily: fonts.kids, fontSize: 24, color: c.onSurface, marginTop: spacing["2xl"], marginBottom: spacing.md },
  favRow: { paddingHorizontal: spacing.xl, gap: spacing.md },
  fav: { flexShrink: 0, width: 168, minHeight: 168, padding: spacing.lg, borderRadius: 24, backgroundColor: c.kidsLilac, gap: spacing.xs, overflow: "hidden" },
  favHeart: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.85)", alignItems: "center", justifyContent: "center" },
  favTitle: { fontFamily: fonts.kids, fontSize: 17, color: "#FFFFFF" },
  favSub: { fontSize: 12, color: "#FFFFFF", opacity: 0.85, textTransform: "capitalize" },
  nextChapter: { height: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs },
  nextChapterText: { fontSize: 13, fontWeight: "600", color: c.brandPrimary },
  favEmpty: { fontFamily: fonts.kids, fontSize: 15, color: c.muted, lineHeight: 21 },
  gameGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  gameWide: { width: "100%" },
  gameHalf: { flexGrow: 1, flexBasis: "45%" },
  game: { flexGrow: 1, borderRadius: 28, padding: spacing.lg, minHeight: 150, gap: spacing.xs, overflow: "hidden" },
  gameIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: "rgba(255,255,255,0.65)", alignItems: "center", justifyContent: "center", marginBottom: spacing.sm },
  gameTitle: { fontFamily: fonts.kids, fontSize: 20 },
  gameSub: { fontSize: 13, opacity: 0.8, lineHeight: 18 },
  gameLock: { position: "absolute", top: spacing.lg, right: spacing.lg },
}));
