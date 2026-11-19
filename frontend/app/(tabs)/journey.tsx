import { Feather } from "@react-native-vector-icons/feather";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, tzOffset, type MedSession, type Script, type Stats } from "@/src/api";
import { replayHref } from "@/src/kids";
import { kidsScene, todayScene } from "@/src/scenes";
import { useScrollTopOnFocus } from "@/src/use-scroll-top";
import { useAuth } from "@/src/auth";
import { GuestPrompt } from "@/src/components/guest-prompt";
import { JourneyBadges } from "@/src/components/journey-badges";
import { Press } from "@/src/components/press";
import { MoodTrend } from "@/src/components/mood-trend";
import { WeeklyReflection } from "@/src/components/weekly-reflection";
import { usesNativeTabs } from "@/src/navigation";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const STONES =
  "https://images.unsplash.com/photo-1770357012938-aacdb0b7e85f?crop=entropy&cs=srgb&fm=jpg&ixlib=rb-4.1.0&q=85&w=800";
const ICON = { meditation: "clock", breathing: "wind", ai: "edit-3", brainwave: "activity" } as const;

export default function Journey() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const scrollRef = useScrollTopOnFocus();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const { user } = useAuth();
  const stats = useQuery({ queryKey: ["stats"], queryFn: () => api<Stats>(`/stats?tz_offset_min=${tzOffset()}`), enabled: !!user });
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: () => api<MedSession[]>("/sessions"), enabled: !!user });
  const library = useQuery({ queryKey: ["meditations", "all"], queryFn: () => api<Script[]>("/meditations"), enabled: !!user });
  const qc = useQueryClient();
  const refresh = () => {
    stats.refetch();
    sessions.refetch();
    library.refetch();
    qc.invalidateQueries({ queryKey: ["reflection"] });
  };
  const [query, setQuery] = useState("");
  const [moodFilter, setMoodFilter] = useState<string | null>(null);
  const moods = useMemo(() => Array.from(new Set((library.data ?? []).map((s) => s.mood).filter(Boolean))).sort(), [library.data]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (library.data ?? []).filter(
      (s) =>
        (moodFilter === null || (moodFilter === "__fav" ? s.favorite : s.mood === moodFilter)) &&
        (!q || s.title.toLowerCase().includes(q) || (s.mood ?? "").toLowerCase().includes(q)),
    );
  }, [library.data, query, moodFilter]);

  const replaySession = (item: MedSession) => {
    if (!item.script_id) return;
    const s = library.data?.find((x) => x.id === item.script_id);
    router.push(
      s
        ? replayHref(s)
        : {
            pathname: "/session",
            params: {
              minutes: String(Math.max(1, Math.round(item.duration_sec / 60))),
              kind: "ai",
              title: item.title,
              scriptId: item.script_id,
              mood: item.mood ?? undefined,
              ...(item.audience === "kids" ? { audience: "kids", ambient: "lullaby" } : {}),
            },
          },
    );
  };

  const Header = (
    <View>
      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={styles.statNum} testID="journey-current-streak">{stats.data?.current_streak ?? 0}</Text>
          <Text style={styles.statLabel}>day streak</Text>
        </View>
        <View style={styles.vline} />
        <View style={styles.stat}>
          <Text style={styles.statNum} testID="journey-total-minutes">{stats.data?.total_minutes ?? 0}</Text>
          <Text style={styles.statLabel}>minutes</Text>
        </View>
        <View style={styles.vline} />
        <View style={styles.stat}>
          <Text style={styles.statNum} testID="journey-total-sessions">{stats.data?.total_sessions ?? 0}</Text>
          <Text style={styles.statLabel}>sessions</Text>
        </View>
      </View>
      <Text style={styles.best} testID="journey-longest-streak">Longest streak · {stats.data?.longest_streak ?? 0} {stats.data?.longest_streak === 1 ? "day" : "days"}</Text>
      <JourneyBadges stats={stats.data} />
      <WeeklyReflection />
      <MoodTrend />
      {library.data && library.data.length > 0 ? (
        <View testID="journey-library">
          <Text style={styles.section}>Your meditations</Text>
          <Text style={styles.libHint}>Tap any one to listen again. Replays are always free.</Text>
          <View style={styles.search}>
            <Feather name="search" size={16} color={colors.muted} />
            <TextInput
              testID="journey-library-search"
              value={query}
              onChangeText={setQuery}
              placeholder="Search by title or mood"
              placeholderTextColor={colors.muted}
              style={styles.searchInput}
              returnKeyType="search"
              autoCorrect={false}
            />
            {query ? (
              <Press testID="journey-library-search-clear" onPress={() => setQuery("")} accessibilityLabel="Clear search" style={styles.clearBtn}>
                <Feather name="x" size={16} color={colors.muted} />
              </Press>
            ) : null}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -spacing.xl }} contentContainerStyle={styles.chipRow}>
            {[{ id: null, label: "All" }, { id: "__fav", label: "♥ Favourites" }, ...moods.map((m) => ({ id: m, label: m }))].map((c) => (
              <Press
                key={c.id ?? "all"}
                testID={`journey-filter-${c.id ?? "all"}`}
                style={[styles.chip, moodFilter === c.id && styles.chipOn]}
                onPress={() => setMoodFilter(c.id)}
              >
                <Text style={[styles.chipText, moodFilter === c.id && styles.chipTextOn]}>{c.label}</Text>
              </Press>
            ))}
          </ScrollView>
          {shown.length === 0 ? (
            <Text style={[styles.libHint, { marginTop: spacing.xs }]} testID="journey-library-empty">Nothing matches yet. Try another mood or word.</Text>
          ) : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -spacing.xl }} contentContainerStyle={styles.libRow}>
            {shown.map((s) => (
              <Press key={s.id} testID={`journey-replay-${s.id}`} style={styles.libCard} onPress={() => router.push(replayHref(s))}>
                <Image source={s.audience === "kids" ? kidsScene(s.mood) : todayScene()} style={StyleSheet.absoluteFill} contentFit="cover" />
                <LinearGradient colors={["transparent", "rgba(30,32,28,0.75)"]} locations={[0.2, 1]} style={StyleSheet.absoluteFill} />
                <View style={styles.libPlay}>
                  <Feather name="play" size={14} color={colors.onSurface} />
                </View>
                <View style={{ flex: 1 }} />
                <Text style={styles.libTitle} numberOfLines={2}>{s.title}</Text>
                <Text style={styles.libSub}>
                  {s.duration_min} min{s.audience === "kids" ? " · Kids" : ""}{s.favorite ? " · ♥" : ""}
                </Text>
              </Press>
            ))}
          </ScrollView>
        </View>
      ) : null}
      <Text style={styles.section}>Past sessions</Text>
    </View>
  );

  return (
    <View style={styles.root} testID="journey-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
        <Text style={styles.title}>Your journey</Text>
      </View>
      {!user ? (
        <View style={styles.center}>
          <GuestPrompt title="Keep your journey" sub="Create a free account to track your streak, minutes and every session." />
        </View>
      ) : sessions.isLoading ? (
        <View style={styles.center}><ActivityIndicator color={colors.brandPrimary} /></View>
      ) : sessions.isError ? (
        <View style={styles.center}>
          <Text style={styles.empty}>{"Couldn't load your history."}</Text>
          <Press testID="journey-retry-button" style={styles.btn} onPress={refresh}>
            <Text style={styles.btnText}>Try again</Text>
          </Press>
        </View>
      ) : (
        <FlatList
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          data={sessions.data}
          keyExtractor={(s) => s.id}
          ListHeaderComponent={Header}
          contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: bottomChrome + spacing.xl, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={sessions.isRefetching} onRefresh={refresh} tintColor={colors.brandPrimary} />}
          ItemSeparatorComponent={() => <View style={styles.divider} />}
          ListEmptyComponent={
            <View style={styles.emptyWrap} testID="journey-empty-state">
              <Image source={{ uri: STONES }} style={styles.stones} contentFit="cover" />
              <Text style={styles.emptyTitle}>Your journey begins here</Text>
              <Press testID="journey-start-session-button" style={styles.btn} onPress={() => router.push("/")}>
                <Text style={styles.btnText}>Start a session</Text>
              </Press>
            </View>
          }
          renderItem={({ item }) => (
            <Press
              style={styles.row}
              testID={`session-row-${item.id}`}
              disabled={!item.script_id}
              onPress={() => replaySession(item)}
              accessibilityLabel={item.script_id ? `Replay ${item.title}` : item.title}
            >
              <View style={styles.rowIcon}>
                <Feather name={ICON[item.kind]} size={16} color={colors.onBrandTertiary} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.rowTitleLine}>
                  <Text style={[styles.rowTitle, { flexShrink: 1 }]} numberOfLines={1}>{item.title}</Text>
                  {item.audience === "kids" ? (
                    <View style={styles.kidsPill} testID={`session-kids-label-${item.id}`}>
                      <Text style={styles.kidsPillText}>Kids</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.rowSub}>
                  {format(new Date(item.completed_at), "EEE, MMM d · h:mm a")}
                  {item.mood ? ` · ${item.mood}` : ""}
                </Text>
              </View>
              <Text style={styles.rowMin}>{Math.max(1, Math.round(item.duration_sec / 60))} min</Text>
              {item.script_id ? <Feather name="play-circle" size={20} color={colors.brandPrimary} testID={`session-replay-${item.id}`} /> : null}
            </Press>
          )}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md, backgroundColor: c.surface },
  title: { fontFamily: fonts.display, fontSize: 30, color: c.onSurface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.lg },
  statsRow: {
    flexDirection: "row",
    paddingVertical: spacing.xl,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: c.divider,
    marginTop: spacing.sm,
  },
  stat: { flex: 1, alignItems: "center" },
  vline: { width: 1, backgroundColor: c.divider },
  statNum: { fontFamily: fonts.display, fontSize: 36, color: c.onSurface },
  statLabel: { fontSize: 13, color: c.muted, marginTop: spacing.xs },
  best: { fontSize: 13, color: c.muted, marginTop: spacing.md, textAlign: "center" },
  section: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface, marginTop: spacing["2xl"], marginBottom: spacing.sm },
  divider: { height: 1, backgroundColor: c.divider },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.lg },
  rowIcon: { width: 36, height: 36, borderRadius: radius.pill, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  rowTitleLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  kidsPill: { flexShrink: 0, paddingHorizontal: spacing.sm, height: 20, borderRadius: radius.pill, backgroundColor: c.kidsSun, justifyContent: "center" },
  kidsPillText: { fontSize: 11, fontWeight: "700", color: c.onKidsSun },
  rowSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  rowMin: { fontSize: 14, color: c.onSurfaceSecondary, fontVariant: ["tabular-nums"] },
  search: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: c.surfaceSecondary, borderRadius: radius.pill, paddingHorizontal: spacing.lg, minHeight: 44, marginBottom: spacing.sm },
  searchInput: { flex: 1, fontSize: 15, color: c.onSurface, paddingVertical: spacing.sm, ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) } as any,
  clearBtn: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  chipRow: { paddingHorizontal: spacing.xl, gap: spacing.sm, paddingBottom: spacing.md },
  chip: { paddingHorizontal: spacing.lg, minHeight: 44, justifyContent: "center", borderRadius: radius.pill, backgroundColor: c.surfaceSecondary },
  chipOn: { backgroundColor: c.brandPrimary },
  chipText: { fontSize: 13, color: c.onSurface, textTransform: "capitalize" },
  chipTextOn: { color: c.onBrandPrimary, fontWeight: "600" },
  libHint: { fontSize: 13, color: c.onSurfaceSecondary, marginTop: -spacing.sm, marginBottom: spacing.md },
  libRow: { paddingHorizontal: spacing.xl, gap: spacing.md },
  libCard: { width: 150, height: 150, borderRadius: radius.lg, overflow: "hidden", padding: spacing.md, backgroundColor: c.surfaceSecondary },
  libPlay: { width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(255,255,255,0.88)", alignItems: "center", justifyContent: "center" },
  libTitle: { fontSize: 14, fontWeight: "600", color: "#FFFFFF" },
  libSub: { fontSize: 11, color: "#FFFFFF", opacity: 0.85, marginTop: 2 },
  emptyWrap: { alignItems: "center", paddingVertical: spacing.xl, gap: spacing.lg },
  stones: { width: 180, height: 180, borderRadius: radius.lg },
  emptyTitle: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  empty: { color: c.onSurfaceSecondary },
  btn: { height: 48, paddingHorizontal: spacing.xl, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  btnText: { color: c.onBrandPrimary, fontWeight: "600", fontSize: 15 },
}));
