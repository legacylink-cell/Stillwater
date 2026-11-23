import { Feather } from "@react-native-vector-icons/feather";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Platform, RefreshControl, Switch, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, type PromoCode, type PromoRedemption } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Press } from "@/src/components/press";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const LENGTHS = [
  { days: 7, label: "1 week" },
  { days: 30, label: "1 month" },
  { days: 90, label: "3 months" },
  { days: 365, label: "1 year" },
  { days: 36500, label: "Lifetime" },
];
const lengthLabel = (d: number) => LENGTHS.find((l) => l.days === d)?.label ?? `${d} days`;
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function confirm(title: string, body: string, onYes: () => void) {
  if (Platform.OS === "web") {
    if (window.confirm(`${title}\n\n${body}`)) onYes();
    return;
  }
  Alert.alert(title, body, [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: onYes }]);
}

export default function AdminPromo() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuth();
  const list = useQuery({ queryKey: ["admin-promo"], queryFn: () => api<PromoCode[]>("/admin/promo"), enabled: !!user?.is_admin });
  const usage = useQuery({
    queryKey: ["admin-voice-usage"],
    queryFn: () => api<{ used: number; limit: number; tier: string; resets_at?: number; reserve_pct: number; narrations_this_cycle: number }>("/admin/voice-usage"),
    enabled: !!user?.is_admin,
  });

  const [code, setCode] = useState("");
  const [days, setDays] = useState(30);
  const [maxUses, setMaxUses] = useState("100");
  const [formError, setFormError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-promo"] });
  const create = useMutation({
    mutationFn: () => api("/admin/promo", { method: "POST", body: { code, days, max_uses: Number(maxUses) || 1 } }),
    onSuccess: () => {
      setCode("");
      setFormError(null);
      refresh();
    },
    onError: (e: any) => setFormError(e?.message ?? "Couldn't create the code."),
  });
  const toggle = useMutation({
    mutationFn: (c: PromoCode) => api(`/admin/promo/${encodeURIComponent(c.code)}`, { method: "PATCH", body: { active: !c.active } }),
    onSuccess: refresh,
  });
  const revoke = useMutation({
    mutationFn: (r: PromoRedemption) => api("/admin/promo/revoke", { method: "POST", body: { user_id: r.user_id } }),
    onSuccess: refresh,
  });

  if (!user?.is_admin) {
    return (
      <View style={[styles.root, styles.center]} testID="admin-promo-denied">
        <Text style={styles.sub}>This page is only for the Stillwater team.</Text>
        <Press testID="admin-promo-denied-back" style={styles.ghost} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}>
          <Text style={styles.ghostText}>Go back</Text>
        </Press>
      </View>
    );
  }

  const valid = code.trim().length >= 3 && Number(maxUses) >= 1;

  return (
    <View style={styles.root} testID="admin-promo-screen">
      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        <Press testID="admin-promo-back" style={styles.iconBtn} onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))} accessibilityLabel="Back">
          <Feather name="arrow-left" size={22} color={colors.onSurface} />
        </Press>
        <Text style={styles.title}>Owner dashboard</Text>
      </View>
      <KeyboardAwareScrollView
        bottomOffset={40}
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + spacing["2xl"] }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { list.refetch(); usage.refetch(); }} tintColor={colors.brandPrimary} />}
      >
        <Press testID="admin-users-link" style={[styles.card, styles.row]} onPress={() => router.push("/admin-users")}>
          <Feather name="users" size={20} color={colors.brandPrimary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Users</Text>
            <Text style={styles.meta}>How many people use Stillwater, and who they are</Text>
          </View>
          <Feather name="chevron-right" size={20} color={colors.muted} />
        </Press>
        <View style={styles.card} testID="admin-voice-usage">
          <Text style={styles.cardTitle}>Voice usage (ElevenLabs)</Text>
          {usage.data ? (
            (() => {
              const u = usage.data;
              const pct = u.limit ? Math.min(1, u.used / u.limit) : 0;
              const left = Math.max(0, u.limit - u.used);
              const low = left <= (u.limit * (u.reserve_pct + 10)) / 100;
              return (
                <>
                  <View style={styles.bar}>
                    <View style={[styles.barFill, { width: `${pct * 100}%`, backgroundColor: low ? colors.error : colors.brandPrimary }]} />
                  </View>
                  <Text style={styles.meta} testID="admin-voice-usage-text">
                    {u.used.toLocaleString()} of {u.limit.toLocaleString()} characters used ({Math.round(pct * 100)}%) · about {Math.floor(left / 2500)} more 5-min narrations
                  </Text>
                  <Text style={styles.meta}>
                    {u.narrations_this_cycle} new narrations this cycle{u.resets_at ? ` · resets ${fmtDate(new Date(u.resets_at * 1000).toISOString())}` : ""} · {u.tier} plan
                  </Text>
                  <Text style={styles.meta}>
                    New voiced sessions pause for users when {u.reserve_pct}% is left (saved replays keep working). Your account is never limited.
                  </Text>
                </>
              );
            })()
          ) : usage.isLoading ? (
            <ActivityIndicator color={colors.brandPrimary} />
          ) : (
            <Text style={styles.err}>{(usage.error as Error | null)?.message ?? "Couldn't load usage."}</Text>
          )}
        </View>

        <View style={styles.card} testID="admin-promo-form">
          <Text style={styles.cardTitle}>New code</Text>
          <TextInput
            testID="admin-promo-code-input"
            value={code}
            onChangeText={(t) => {
              setCode(t.toUpperCase().replace(/[^A-Z0-9_-]/g, ""));
              setFormError(null);
            }}
            placeholder="e.g. SUMMER2026"
            placeholderTextColor={colors.muted}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={40}
            style={styles.input}
          />
          <Text style={styles.label}>Free Premium for</Text>
          <View style={styles.chips}>
            {LENGTHS.map((l) => {
              const active = l.days === days;
              return (
                <Press key={l.days} testID={`admin-promo-length-${l.days}`} style={[styles.chip, active && styles.chipActive]} onPress={() => setDays(l.days)}>
                  <Text style={[styles.chipText, active && { color: colors.onSurfaceInverse }]}>{l.label}</Text>
                </Press>
              );
            })}
          </View>
          <Text style={styles.label}>How many people can use it</Text>
          <TextInput
            testID="admin-promo-max-input"
            value={maxUses}
            onChangeText={(t) => setMaxUses(t.replace(/[^0-9]/g, ""))}
            keyboardType="number-pad"
            returnKeyType="done"
            maxLength={7}
            style={[styles.input, { width: 140 }]}
          />
          {formError ? <Text style={styles.err} testID="admin-promo-form-error">{formError}</Text> : null}
          <Press testID="admin-promo-create-button" style={[styles.primary, (!valid || create.isPending) && { opacity: 0.45 }]} disabled={!valid || create.isPending} onPress={() => create.mutate()}>
            {create.isPending ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.primaryText}>Create code</Text>}
          </Press>
        </View>

        <Text style={styles.section}>Your codes</Text>
        {list.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : null}
        {list.error ? <Text style={styles.err}>{(list.error as Error).message}</Text> : null}
        {(list.data ?? []).map((c) => {
          const expanded = open === c.code;
          const activeCount = c.redemptions.filter((r) => r.active).length;
          return (
            <View key={c.code} style={styles.card} testID={`admin-promo-${c.code}`}>
              <View style={[styles.row, !c.active && { opacity: 0.55 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.code}>{c.code}</Text>
                  <Text style={styles.meta}>
                    {lengthLabel(c.days)} · used {c.uses} of {c.max_uses}
                  </Text>
                </View>
                <View style={{ alignItems: "center" }}>
                  <Switch
                    testID={`admin-promo-toggle-${c.code}`}
                    value={c.active}
                    onValueChange={() => toggle.mutate(c)}
                    trackColor={{ true: colors.brandPrimary, false: colors.surfaceTertiary }}
                    thumbColor={colors.surface}
                  />
                  <Text style={styles.meta}>{c.active ? "On" : "Paused"}</Text>
                </View>
              </View>
              <Press testID={`admin-promo-users-${c.code}`} style={styles.expand} onPress={() => setOpen(expanded ? null : c.code)} haptic={false}>
                <Text style={styles.expandText}>
                  {c.redemptions.length ? `${c.redemptions.length} ${c.redemptions.length === 1 ? "person" : "people"} · ${activeCount} active` : "No one has used it yet"}
                </Text>
                {c.redemptions.length ? <Feather name={expanded ? "chevron-up" : "chevron-down"} size={16} color={colors.brandPrimary} /> : null}
              </Press>
              {expanded
                ? c.redemptions.map((r) => (
                    <View key={r.user_id + r.redeemed_at} style={styles.person} testID={`admin-promo-person-${r.user_id}`}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.personName}>{r.name}</Text>
                        <Text style={styles.meta} numberOfLines={1}>{r.email ?? "No email"}</Text>
                        <Text style={styles.meta}>Redeemed {fmtDate(r.redeemed_at)}</Text>
                      </View>
                      {r.active ? (
                        <Press
                          testID={`admin-promo-revoke-${r.user_id}`}
                          style={styles.revoke}
                          onPress={() => confirm("Remove promo Premium?", `${r.name} will lose the free Premium from promo codes. App Store subscriptions aren't affected.`, () => revoke.mutate(r))}
                        >
                          <Text style={styles.revokeText}>Remove</Text>
                        </Press>
                      ) : (
                        <Text style={styles.meta}>{r.revoked ? "Removed" : "Ended"}</Text>
                      )}
                    </View>
                  ))
                : null}
            </View>
          );
        })}
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  center: { alignItems: "center", justifyContent: "center", gap: spacing.lg, padding: spacing.xl },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface },
  body: { paddingHorizontal: spacing.xl, gap: spacing.md },
  sub: { fontSize: 15, color: c.onSurfaceSecondary, textAlign: "center" },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.lg, gap: spacing.sm },
  bar: { height: 10, borderRadius: 5, backgroundColor: c.surfaceTertiary, overflow: "hidden", marginTop: spacing.xs },
  barFill: { height: 10, borderRadius: 5 },
  cardTitle: { fontSize: 16, fontWeight: "700", color: c.onSurface },
  label: { fontSize: 13, fontWeight: "600", color: c.onSurfaceSecondary, marginTop: spacing.sm },
  input: { height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceTertiary, paddingHorizontal: spacing.md, fontSize: 16, letterSpacing: 1, color: c.onSurfaceTertiary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { height: 44, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, justifyContent: "center" },
  chipActive: { backgroundColor: c.surfaceInverse, borderColor: c.surfaceInverse },
  chipText: { fontSize: 13, fontWeight: "600", color: c.onSurfaceSecondary },
  err: { color: c.error, fontSize: 14 },
  primary: { height: 52, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  primaryText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "600" },
  ghost: { height: 44, paddingHorizontal: spacing.lg, justifyContent: "center" },
  ghostText: { color: c.brandPrimary, fontSize: 15, fontWeight: "600" },
  section: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface, marginTop: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  code: { fontSize: 17, fontWeight: "700", letterSpacing: 1, color: c.onSurface },
  meta: { fontSize: 12, color: c.muted, marginTop: 2 },
  expand: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 40 },
  expandText: { fontSize: 13, fontWeight: "600", color: c.brandPrimary },
  person: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: c.divider },
  personName: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  revoke: { height: 44, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: c.error, justifyContent: "center" },
  revokeText: { fontSize: 13, fontWeight: "600", color: c.error },
}));
