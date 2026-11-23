import { Feather } from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, type AdminUser, type AdminUsers } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Press } from "@/src/components/press";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const PLAN: Record<AdminUser["plan"], string> = { subscription: "Subscriber", promo: "Promo code", free: "Free", unknown: "Not sure" };
const FILTERS = [
  { id: "all", label: "Everyone" },
  { id: "premium", label: "Premium" },
  { id: "active", label: "Active this week" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
function ago(iso: string | null) {
  if (!iso) return "Never";
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return "Just now";
  if (mins < 60 * 24) return `${Math.floor(mins / 60)}h ago`;
  const days = Math.floor(mins / 1440);
  return days === 1 ? "Yesterday" : days < 30 ? `${days} days ago` : fmtDate(iso);
}

// Owner-only: how many people use Stillwater and who they are. Private notes and kids' details are never shown.
export default function AdminUsersScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["admin-users"], queryFn: () => api<AdminUsers>("/admin/users"), enabled: !!user?.is_admin });
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (q.data?.users ?? []).filter(
      (u) =>
        (filter === "all" || (filter === "premium" ? u.plan === "subscription" || u.plan === "promo" : u.active_7d)) &&
        (!s || u.name.toLowerCase().includes(s) || (u.email ?? "").toLowerCase().includes(s)),
    );
  }, [q.data, search, filter]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/admin-promo"));

  if (!user?.is_admin) {
    return (
      <View style={[styles.root, styles.center]} testID="admin-users-denied">
        <Text style={styles.sub}>This page is only for the Stillwater team.</Text>
        <Press testID="admin-users-denied-back" style={styles.ghost} onPress={back}>
          <Text style={styles.ghostText}>Go back</Text>
        </Press>
      </View>
    );
  }

  const d = q.data;
  const header = (
    <View style={styles.headWrap}>
      {d ? (
        <View style={styles.stats} testID="admin-users-stats">
          {[
            ["Total users", d.total, "total"],
            ["New this week", d.new_7d, "new"],
            ["Active this week", d.active_7d, "active7"],
            ["Active this month", d.active_30d, "active30"],
            ["Subscribers", d.subscribers, "subs"],
            ["Promo Premium", d.promo, "promo"],
          ].map(([label, n, id]) => (
            <View key={id as string} style={styles.stat} testID={`admin-users-stat-${id}`}>
              <Text style={styles.statNum}>{n as number}</Text>
              <Text style={styles.statLabel}>{label as string}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.searchBox}>
        <Feather name="search" size={18} color={colors.muted} />
        <TextInput
          testID="admin-users-search"
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Search name or email"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>
      <View style={styles.chips}>
        {FILTERS.map((f) => (
          <Press key={f.id} testID={`admin-users-filter-${f.id}`} style={[styles.chip, filter === f.id && styles.chipActive]} onPress={() => setFilter(f.id)}>
            <Text style={[styles.chipText, filter === f.id && { color: colors.onSurfaceInverse }]}>{f.label}</Text>
          </Press>
        ))}
      </View>
      <Text style={styles.meta}>Showing {rows.length} · private notes and kids’ details are never shown</Text>
    </View>
  );

  return (
    <View style={styles.root} testID="admin-users-screen">
      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        <Press testID="admin-users-back" style={styles.iconBtn} onPress={back} accessibilityLabel="Back">
          <Feather name="arrow-left" size={22} color={colors.onSurface} />
        </Press>
        <Text style={styles.title}>Users</Text>
      </View>
      {q.isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.brandPrimary} />
      ) : q.error ? (
        <Text style={[styles.err, { padding: spacing.xl }]}>{(q.error as Error).message || "Couldn't load users."}</Text>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(u) => u.user_id}
          ListHeaderComponent={header}
          contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: insets.bottom + spacing["2xl"] }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => q.refetch()} tintColor={colors.brandPrimary} />}
          ListEmptyComponent={<Text style={[styles.sub, { marginTop: spacing.lg }]}>No one matches.</Text>}
          renderItem={({ item: u }) => (
            <View style={styles.person} testID={`admin-user-${u.user_id}`}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.name} numberOfLines={1}>{u.name || "No name"}</Text>
                <Text style={styles.email} numberOfLines={1}>{u.email || "Hidden email"}</Text>
                <Text style={styles.meta}>
                  Joined {u.created_at ? fmtDate(u.created_at) : "—"} · Last active {ago(u.last_active)} · {u.signed_in_with}
                </Text>
              </View>
              <View style={[styles.badge, (u.plan === "subscription" || u.plan === "promo") && styles.badgePremium]}>
                <Text style={[styles.badgeText, (u.plan === "subscription" || u.plan === "promo") && { color: colors.onBrandPrimary }]}>{PLAN[u.plan]}</Text>
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  center: { alignItems: "center", justifyContent: "center", gap: spacing.lg, padding: spacing.xl },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface },
  sub: { fontSize: 15, color: c.onSurfaceSecondary, textAlign: "center" },
  ghost: { height: 44, paddingHorizontal: spacing.lg, justifyContent: "center" },
  ghostText: { color: c.brandPrimary, fontSize: 15, fontWeight: "600" },
  err: { color: c.errorText, fontSize: 15, fontWeight: "600" },
  headWrap: { gap: spacing.md, paddingBottom: spacing.sm },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  stat: { width: "31.5%", flexGrow: 1, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.md },
  statNum: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface },
  statLabel: { fontSize: 12, fontWeight: "600", color: c.onSurfaceSecondary },
  searchBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceTertiary, paddingHorizontal: spacing.md },
  searchInput: { flex: 1, fontSize: 16, color: c.onSurfaceTertiary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { height: 40, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, justifyContent: "center" },
  chipActive: { backgroundColor: c.surfaceInverse, borderColor: c.surfaceInverse },
  chipText: { fontSize: 13, fontWeight: "600", color: c.onSurfaceSecondary },
  meta: { fontSize: 12, color: c.muted },
  person: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  name: { fontSize: 16, fontWeight: "600", color: c.onSurface },
  email: { fontSize: 14, color: c.onSurfaceSecondary },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: c.surfaceTertiary },
  badgePremium: { backgroundColor: c.brandPrimary },
  badgeText: { fontSize: 12, fontWeight: "700", color: c.onSurfaceSecondary },
}));
