import { Feather } from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { useRouter, type Href } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, type Script } from "@/src/api";
import { Press } from "@/src/components/press";
import { KIDS_FAVORITES_PATH, storySessionHref } from "@/src/kids";
import { usesNativeTabs } from "@/src/navigation";
import { useSubscription } from "@/src/revenuecat";
import { fonts, makeStyles, radius, spacing, useTheme, type ThemeColors } from "@/src/theme";

const GAMES: { id: string; name: string; sub: string; icon: string; bg: keyof ThemeColors; fg: keyof ThemeColors }[] = [
  { id: "balloon", name: "Balloon breaths", sub: "Fill up a big balloon, then let it float", icon: "circle", bg: "kidsBerry", fg: "onKidsBerry" },
  { id: "snake", name: "Snake breaths", sub: "Smell a flower, then hiss like a snake", icon: "wind", bg: "kidsSun", fg: "onKidsSun" },
  { id: "bee", name: "Bumblebee breaths", sub: "Breathe in, then hum like a sleepy bee", icon: "music", bg: "kidsSky", fg: "onKidsSky" },
];

export default function Kids() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isSubscribed } = useSubscription();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const go = (href: Href) => router.push(isSubscribed ? href : "/paywall");
  const favs = useQuery({ queryKey: ["favorites", "kids"], queryFn: () => api<Script[]>(KIDS_FAVORITES_PATH), enabled: isSubscribed });

  return (
    <View style={styles.root} testID="kids-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
        <Text style={styles.title}>Kids corner</Text>
        <Text style={styles.sub}>Calm stories and playful breathing for ages 4–10</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: bottomChrome + spacing.xl }} showsVerticalScrollIndicator={false}>
        {!isSubscribed ? (
          <Press testID="kids-unlock-banner" style={styles.lock} onPress={() => router.push("/paywall")}>
            <Feather name="lock" size={18} color={colors.onSurfaceInverse} />
            <Text style={styles.lockText}>Kids corner is part of Premium</Text>
            <Text style={styles.lockCta}>Unlock</Text>
          </Press>
        ) : null}

        <Animated.View entering={FadeInDown.duration(500)}>
          <Press
            testID="kids-bedtime-routine-card"
            style={styles.routine}
            onPress={() => go({ pathname: "/kids-breathing", params: { game: "balloon", routine: "bedtime" } })}
          >
            <View style={styles.routineIcon}>
              <Feather name="moon" size={22} color={colors.onSurfaceInverse} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.routineTitle}>Bedtime routine</Text>
              <Text style={styles.routineSub}>Balloon breathing, then a story with a soft lullaby</Text>
            </View>
            <View style={styles.routinePlay}>
              <Feather name={isSubscribed ? "play" : "lock"} size={18} color={colors.onSurface} />
            </View>
          </Press>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(500)}>
          <Press
            testID="kids-story-card"
            style={styles.story}
            onPress={() => go({ pathname: "/generate", params: { audience: "kids" } })}
          >
            <View style={styles.storyMoon}>
              <Feather name="moon" size={28} color={colors.onKidsSky} />
            </View>
            <Text style={styles.storyEyebrow}>STORY TIME</Text>
            <Text style={styles.storyTitle}>A calm story, read aloud just for them</Text>
            <View style={styles.storyCta}>
              <Feather name={isSubscribed ? "book-open" : "lock"} size={16} color={colors.onSurface} />
              <Text style={styles.storyCtaText}>Make a story</Text>
            </View>
          </Press>
        </Animated.View>

        {isSubscribed ? (
          <>
            <Text style={styles.section}>Favourite stories</Text>
            {favs.data && favs.data.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -spacing.xl }} contentContainerStyle={styles.favRow}>
                {favs.data.map((s) => (
                  <Press key={s.id} testID={`kids-favorite-${s.id}`} style={styles.fav} onPress={() => router.push(storySessionHref(s))}>
                    <Feather name="heart" size={16} color={colors.error} />
                    <Text style={styles.favTitle} numberOfLines={2}>{s.title}</Text>
                    <Text style={styles.favSub}>{s.duration_min} min · {s.mood}</Text>
                  </Press>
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
        {GAMES.map((g, i) => (
          <Animated.View key={g.id} entering={FadeInDown.delay(120 + i * 80).duration(500)}>
            <Press
              testID={`kids-game-${g.id}`}
              style={styles.game}
              onPress={() => go({ pathname: "/kids-breathing", params: { game: g.id } })}
            >
              <View style={[styles.gameIcon, { backgroundColor: colors[g.bg] }]}>
                <Feather name={g.icon as any} size={22} color={colors[g.fg]} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.gameTitle}>{g.name}</Text>
                <Text style={styles.gameSub}>{g.sub}</Text>
              </View>
              <Feather name={isSubscribed ? "chevron-right" : "lock"} size={18} color={colors.muted} />
            </Press>
          </Animated.View>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, backgroundColor: c.surface },
  title: { fontFamily: fonts.display, fontSize: 30, color: c.onSurface },
  sub: { fontSize: 14, color: c.muted, marginTop: spacing.xs },
  lock: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: c.surfaceInverse,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    minHeight: 48,
    marginBottom: spacing.lg,
  },
  lockText: { flex: 1, color: c.onSurfaceInverse, fontSize: 14 },
  lockCta: { color: c.kidsSun, fontWeight: "700", fontSize: 14 },
  routine: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: c.surfaceInverse,
    marginBottom: spacing.lg,
  },
  routineIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" },
  routineTitle: { fontFamily: fonts.display, fontSize: 20, color: c.onSurfaceInverse },
  routineSub: { fontSize: 13, color: c.onSurfaceInverse, opacity: 0.75, marginTop: 2 },
  routinePlay: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.kidsSun, alignItems: "center", justifyContent: "center" },
  favRow: { paddingHorizontal: spacing.xl, gap: spacing.md },
  fav: {
    flexShrink: 0,
    width: 160,
    minHeight: 120,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: c.surfaceSecondary,
    borderWidth: 1,
    borderColor: c.border,
    gap: spacing.sm,
  },
  favTitle: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  favSub: { fontSize: 12, color: c.muted, textTransform: "capitalize" },
  favEmpty: { fontSize: 14, color: c.muted, lineHeight: 20 },
  story: { borderRadius: radius.lg, backgroundColor: c.kidsSky, padding: spacing.xl, overflow: "hidden", gap: spacing.sm },
  storyMoon: {
    position: "absolute",
    right: -12,
    top: -12,
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: c.kidsSun,
    alignItems: "center",
    justifyContent: "center",
  },
  storyEyebrow: { fontSize: 11, letterSpacing: 1.6, fontWeight: "700", color: c.onKidsSky, opacity: 0.75 },
  storyTitle: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30, color: c.onKidsSky, maxWidth: 230 },
  storyCta: {
    marginTop: spacing.md,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: c.surface,
    paddingHorizontal: spacing.lg,
    height: 44,
    borderRadius: radius.pill,
  },
  storyCtaText: { color: c.onSurface, fontWeight: "600", fontSize: 15 },
  section: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface, marginTop: spacing["2xl"], marginBottom: spacing.md },
  game: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: c.surfaceSecondary,
    borderWidth: 1,
    borderColor: c.border,
    marginBottom: spacing.md,
  },
  gameIcon: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  gameTitle: { fontSize: 16, fontWeight: "600", color: c.onSurface },
  gameSub: { fontSize: 13, color: c.muted, marginTop: 2 },
}));
