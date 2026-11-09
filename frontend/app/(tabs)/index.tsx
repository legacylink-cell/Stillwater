import { Feather } from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, tzOffset, type Script, type Stats, type Usage } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Press } from "@/src/components/press";
import { usesNativeTabs } from "@/src/navigation";
import { useSubscription } from "@/src/revenuecat";
import { storage } from "@/src/utils/storage";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const HERO =
  "https://images.unsplash.com/photo-1483794344563-d27a8d18014e?crop=entropy&cs=srgb&fm=jpg&ixlib=rb-4.1.0&q=85&w=1200";
const QUICK = [3, 5, 10, 15, 20];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function Home() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, guest, exitGuest } = useAuth();
  const { isSubscribed } = useSubscription();
  const usage = useQuery({ queryKey: ["usage"], queryFn: () => api<Usage>("/usage"), enabled: !!user });

  // Gently offer "About me" once after sign-up so meditations can feel personal.
  useEffect(() => {
    if (!user || user.has_about) return;
    storage.getItem<boolean>("about_me_prompted", false).then((seen) => {
      if (seen) return;
      storage.setItem("about_me_prompted", true);
      router.push("/about-me");
    });
  }, [user, router]);
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const stats = useQuery({ queryKey: ["stats"], queryFn: () => api<Stats>(`/stats?tz_offset_min=${tzOffset()}`), enabled: !!user });
  const first = user?.name?.split(" ")[0] ?? "friend";
  const favs = useQuery({
    queryKey: ["favorites", "adult"],
    queryFn: () => api<Script[]>("/meditations?audience=adult&favorite=true"),
    enabled: !!user,
  });

  return (
    <View style={styles.root} testID="home-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.greet}>{greeting()},</Text>
          <Text style={styles.name} numberOfLines={1} testID="home-user-name">{first}</Text>
        </View>
        {guest ? (
          <Press testID="home-guest-signin-button" style={styles.signinChip} onPress={exitGuest}>
            <Feather name="log-in" size={16} color={colors.onBrandTertiary} />
            <Text style={styles.streakText}>Sign in</Text>
          </Press>
        ) : (
          <>
            <View style={styles.streak} testID="home-streak-badge">
              <Feather name="sunrise" size={16} color={colors.onBrandTertiary} />
              <Text style={styles.streakText}>{stats.data?.current_streak ?? 0} day streak</Text>
            </View>
            <Press testID="home-profile-button" style={styles.avatarBtn} onPress={() => router.push("/profile")} accessibilityLabel="Profile">
              {user?.picture ? (
                <Image source={{ uri: user.picture }} style={styles.avatar} />
              ) : (
                <Feather name="user" size={20} color={colors.onSurface} />
              )}
            </Press>
          </>
        )}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: bottomChrome + spacing.xl }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={stats.isRefetching} onRefresh={() => { stats.refetch(); }} tintColor={colors.brandPrimary} />}
      >
        <Animated.View entering={FadeInDown.duration(500)} style={styles.pad}>
          <Press testID="ai-meditation-card" style={styles.hero} onPress={() => (guest ? exitGuest() : router.push("/generate"))}>
            <Image source={{ uri: HERO }} style={styles.fill} contentFit="cover" transition={300} />
            <LinearGradient colors={["transparent", "rgba(20,20,18,0.78)"]} locations={[0.3, 1]} style={styles.fill} />
            <View style={styles.heroBody}>
              <Text style={styles.heroEyebrow}>WRITTEN FOR YOU</Text>
              <Text style={styles.heroTitle}>How are you feeling right now?</Text>
              <View style={styles.heroCta}>
                <Feather name="edit-3" size={16} color={colors.onSurface} />
                <Text style={styles.heroCtaText}>{guest ? "Sign in to create" : "Create my meditation"}</Text>
              </View>
              {!guest && !isSubscribed && usage.data ? (
                <Text style={styles.heroFree} testID="home-free-tries">
                  {usage.data.free_tries_used < usage.data.free_tries_limit
                    ? `${usage.data.free_tries_limit - usage.data.free_tries_used} free meditations to try`
                    : "Free tries used · Start your 7-day free trial"}
                </Text>
              ) : null}
            </View>
          </Press>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(120).duration(500)}>
          <Text style={[styles.section, styles.pad]}>Quick sit</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickRow}>
            {QUICK.map((m) => (
              <Press
                key={m}
                testID={`quick-start-${m}`}
                style={styles.quick}
                onPress={() => router.push({ pathname: "/session", params: { minutes: String(m), kind: "meditation", title: `${m} minute sit` } })}
              >
                <Text style={styles.quickNum}>{m}</Text>
                <Text style={styles.quickUnit}>min</Text>
              </Press>
            ))}
          </ScrollView>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(220).duration(500)} style={styles.pad}>
          <Press testID="home-breathe-card" style={styles.card} onPress={() => router.push("/breathe")}>
            <View style={[styles.cardIcon, { backgroundColor: colors.brandSecondary }]}>
              <Feather name="wind" size={20} color={colors.onBrandSecondary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Breathe</Text>
              <Text style={styles.cardSub}>Box, 4-7-8, or a simple slow rhythm</Text>
            </View>
            <Feather name="chevron-right" size={20} color={colors.muted} />
          </Press>

          <View style={styles.quickActions}>
            <Press testID="home-calm-now-button" style={styles.qa} onPress={() => router.push("/calm-now")}>
              <Feather name="wind" size={18} color={colors.brandPrimary} />
              <Text style={styles.qaText}>Meltdown? Calm now</Text>
            </Press>
            {!guest ? (
              <Press testID="home-checkin-button" style={styles.qa} onPress={() => router.push("/checkin")}>
                <Feather name="message-circle" size={18} color={colors.brandPrimary} />
                <Text style={styles.qaText}>How are you, really?</Text>
              </Press>
            ) : null}
          </View>

          {user ? (
            <View testID="home-favorites">
              <Text style={styles.section}>Your favourites</Text>
              {favs.data && favs.data.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -spacing.xl }} contentContainerStyle={styles.favRow}>
                  {favs.data.map((s) => (
                    <Press
                      key={s.id}
                      testID={`home-favorite-${s.id}`}
                      style={styles.fav}
                      onPress={() =>
                        router.push({ pathname: "/session", params: { minutes: String(s.duration_min), kind: "ai", title: s.title, scriptId: s.id, mood: s.mood } })
                      }
                    >
                      <Feather name="heart" size={16} color={colors.error} />
                      <Text style={styles.favTitle} numberOfLines={2}>{s.title}</Text>
                      <Text style={styles.favSub}>{s.duration_min} min · replay free</Text>
                    </Press>
                  ))}
                </ScrollView>
              ) : (
                <Text style={styles.favEmpty} testID="home-favorites-empty">
                  Tap the heart during a meditation to keep it here. Replays never use a monthly meditation.
                </Text>
              )}
            </View>
          ) : null}

          <View style={styles.today} testID="home-today-status">
            <Feather name={stats.data?.today_done ? "check-circle" : "circle"} size={18} color={colors.brandPrimary} />
            <Text style={styles.todayText}>
              {guest
                ? "Sign in to keep a streak and save your history."
                : stats.data?.today_done
                ? "You've practiced today. Beautiful."
                : "A few quiet minutes today keeps your streak alive."}
            </Text>
          </View>
          {stats.isError ? (
            <Text style={styles.err} testID="home-stats-error">{"Couldn't load your progress. Pull to refresh."}</Text>
          ) : null}
        </Animated.View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  pad: { paddingHorizontal: spacing.xl },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
    gap: spacing.md,
    backgroundColor: c.surface,
  },
  greet: { fontSize: 15, color: c.muted },
  name: { fontFamily: fonts.display, fontSize: 30, color: c.onSurface },
  streak: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: c.brandTertiary,
    paddingHorizontal: spacing.md,
    height: 36,
    borderRadius: radius.pill,
  },
  streakText: { fontSize: 13, fontWeight: "600", color: c.onBrandTertiary },
  signinChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: c.brandTertiary,
    paddingHorizontal: spacing.lg,
    height: 44,
    borderRadius: radius.pill,
  },
  avatarBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.surfaceTertiary,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatar: { width: 44, height: 44 },
  hero: { height: 300, borderRadius: radius.lg, overflow: "hidden", backgroundColor: c.surfaceTertiary },
  heroBody: { position: "absolute", left: spacing.xl, right: spacing.xl, bottom: spacing.xl, gap: spacing.sm },
  heroEyebrow: { color: "#F9F6F0", fontSize: 11, letterSpacing: 1.6, fontWeight: "600", opacity: 0.85 },
  heroTitle: { color: "#F9F6F0", fontFamily: fonts.display, fontSize: 26, lineHeight: 32 },
  heroCta: {
    marginTop: spacing.sm,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: c.surface,
    paddingHorizontal: spacing.lg,
    height: 44,
    borderRadius: radius.pill,
  },
  heroCtaText: { color: c.onSurface, fontWeight: "600", fontSize: 15 },
  heroFree: { color: c.onSurfaceInverse, fontSize: 13, fontWeight: "600", marginTop: spacing.sm, opacity: 0.9 },
  quickActions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg },
  qa: { flex: 1, minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border },
  qaText: { flex: 1, fontSize: 14, fontWeight: "600", color: c.onSurface },
  section: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface, marginTop: spacing["2xl"], marginBottom: spacing.md },
  quickRow: { paddingHorizontal: spacing.xl, gap: spacing.md },
  quick: {
    flexShrink: 0,
    width: 76,
    height: 88,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  quickNum: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface },
  quickUnit: { fontSize: 12, color: c.muted },
  card: {
    marginTop: spacing["2xl"],
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
  },
  cardIcon: { width: 44, height: 44, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 16, fontWeight: "600", color: c.onSurface },
  cardSub: { fontSize: 13, color: c.muted, marginTop: 2 },
  today: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.xl },
  todayText: { flex: 1, fontSize: 14, color: c.onSurfaceSecondary, lineHeight: 20 },
  err: { color: c.error, marginTop: spacing.md, fontSize: 13 },
  favRow: { paddingHorizontal: spacing.xl, gap: spacing.md },
  fav: { width: 168, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
  favTitle: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  favSub: { fontSize: 12, color: c.muted },
  favEmpty: { fontSize: 14, color: c.onSurfaceSecondary, lineHeight: 20 },
}));
