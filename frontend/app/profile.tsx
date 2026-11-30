import { Feather } from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Linking, Modal, Platform, ScrollView, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAiConsent } from "@/src/ai-consent";
import { api, tzOffset, type Stats, type Usage } from "@/src/api";
import { useAuth } from "@/src/auth";
import { contactSupport, openLink, PRIVACY_URL, TERMS_URL, WEBSITE_URL } from "@/src/legal";
import { Press } from "@/src/components/press";
import { Reminders } from "@/src/components/reminders-settings";
import { FREE_FOR_ALL, previewUnlockAvailable, useSubscription } from "@/src/revenuecat";
import { usePrefs } from "@/src/prefs";
import { voiceName } from "@/src/voices";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

export default function Profile() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, signOut, deleteAccount, biometricLabel, faceIdEnabled, setFaceIdEnabled } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [delError, setDelError] = useState<string | null>(null);
  const [faceIdMsg, setFaceIdMsg] = useState<string | null>(null);
  const { hasEntitlement, previewUnlocked, setPreviewUnlock, isSubscribed, promoActive, promoUntil } = useSubscription();
  const usage = useQuery({ queryKey: ["usage"], queryFn: () => api<Usage>("/usage") });
  const prefs = usePrefs();
  const aiConsent = useAiConsent();
  const [busy, setBusy] = useState(false);
  const stats = useQuery({ queryKey: ["stats"], queryFn: () => api<Stats>(`/stats?tz_offset_min=${tzOffset()}`) });

  const rows: [string, string, string][] = [
    ["mail", "Email", user?.email ?? "Signed in with Apple"],
    ["award", "Longest streak", `${stats.data?.longest_streak ?? 0} ${stats.data?.longest_streak === 1 ? "day" : "days"}`],
    ["clock", "Time practiced", `${stats.data?.total_minutes ?? 0} min`],
  ];

  return (
    <View style={styles.root} testID="profile-screen">
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.xl, paddingBottom: spacing.xl }}>
        <Press testID="profile-back-button" style={styles.back} onPress={() => router.back()} accessibilityLabel="Back">
          <Feather name="arrow-left" size={22} color={colors.onSurface} />
        </Press>
        <Text style={styles.title}>Profile</Text>
        <View style={styles.idRow}>
          {user?.picture ? (
            <Image source={{ uri: user.picture }} style={styles.avatar} testID="profile-avatar" />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarLetter}>{user?.name?.[0]?.toUpperCase()}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.name} testID="profile-name">{user?.name}</Text>
            <Text style={styles.sub}>Practicing with Stillwater</Text>
          </View>
        </View>
        <View style={styles.list}>
          {rows.map(([icon, label, value], i) => (
            <View key={label} style={[styles.row, i > 0 && styles.rowBorder]}>
              <Feather name={icon as any} size={18} color={colors.brandPrimary} />
              <Text style={styles.rowLabel}>{label}</Text>
              <Text style={styles.rowValue} numberOfLines={1} testID={`profile-row-${icon}`}>{value}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.section}>Security</Text>
        <View style={[styles.list, { marginTop: 0 }]}>
          <View style={styles.row}>
            <Feather name="lock" size={18} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Unlock with {biometricLabel}</Text>
              {faceIdMsg ? <Text style={styles.devSub} testID="profile-faceid-message">{faceIdMsg}</Text> : null}
            </View>
            <Switch
              testID="profile-faceid-switch"
              value={faceIdEnabled}
              onValueChange={async (on) => {
                setFaceIdMsg(null);
                const ok = await setFaceIdEnabled(on);
                if (!ok && on) setFaceIdMsg(`${biometricLabel} isn't set up on this device.`);
              }}
              trackColor={{ true: colors.brandPrimary, false: colors.borderStrong }}
              thumbColor={colors.surface}
            />
          </View>
        </View>
        <Text style={styles.section}>You</Text>
        <View style={[styles.list, { marginTop: 0 }]}>
          <Press testID="profile-about-row" style={styles.row} onPress={() => router.push("/about-me")}>
            <Feather name="user" size={18} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>About me</Text>
              <Text style={styles.devSub}>Shapes every meditation to you</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </Press>
        </View>
        <Reminders />
        <Text style={styles.section}>Privacy</Text>
        <View style={[styles.list, { marginTop: 0 }]}>
          <View style={styles.row}>
            <Feather name="cpu" size={18} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>AI meditations & voice</Text>
              <Text style={styles.devSub}>Shares your mood and notes with Anthropic and ElevenLabs</Text>
            </View>
            <Switch
              testID="profile-ai-switch"
              value={aiConsent.granted}
              onValueChange={(on) => (on ? router.push("/ai-consent") : aiConsent.setConsent(false))}
              trackColor={{ true: colors.brandPrimary, false: colors.borderStrong }}
              thumbColor={colors.surface}
            />
          </View>
        </View>
        <Text style={styles.section}>Sound & voice</Text>
        <View style={[styles.list, { marginTop: 0 }]}>
          <Press testID="profile-voice-row" style={styles.row} onPress={() => router.push("/voices")}>
            <Feather name="mic" size={18} color={colors.brandPrimary} />
            <Text style={styles.rowLabel}>Guide voice</Text>
            <Text style={styles.rowValue} testID="profile-voice-value">{voiceName(prefs.voice)}</Text>
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </Press>
          <View style={[styles.row, styles.rowBorder]}>
            <Feather name="moon" size={18} color={colors.brandPrimary} />
            <Text style={[styles.rowLabel, { flex: 1 }]}>Lullaby sleep timer</Text>
            <View style={{ flexDirection: "row", gap: spacing.xs }}>
              {[5, 15, 30].map((m) => {
                const active = prefs.sleepMin === m;
                return (
                  <Press
                    key={m}
                    testID={`profile-sleep-${m}`}
                    style={[styles.miniChip, active && styles.miniChipActive]}
                    onPress={() => prefs.update({ sleepMin: m })}
                  >
                    <Text style={[styles.miniChipText, active && { color: colors.onSurfaceInverse }]}>{m}m</Text>
                  </Press>
                );
              })}
            </View>
          </View>
        </View>
        {FREE_FOR_ALL ? null : (
        <Press testID="profile-premium-row" style={styles.premium} onPress={() => router.push("/paywall")}>
          <Feather name="feather" size={18} color={colors.onBrandPrimary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.premiumTitle}>Stillwater Premium</Text>
            <Text style={styles.premiumSub} testID="profile-premium-status">
              {hasEntitlement
                ? "Active · voice & kids unlocked"
                : promoActive && promoUntil
                  ? `Promo Premium until ${new Date(promoUntil).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}`
                  : previewUnlocked
                    ? "Unlocked for testing (preview only)"
                    : "Unlock the voice guide and Kids corner"}
            </Text>
          </View>
          <Feather name="chevron-right" size={20} color={colors.onBrandPrimary} />
        </Press>
        )}
        {!hasEntitlement ? (
          <Press testID="profile-redeem-row" style={styles.manageLink} onPress={() => router.push("/redeem")}>
            <Text style={styles.manageText}>{promoActive ? "Add another promo code" : "Redeem a promo code"}</Text>
          </Press>
        ) : null}
        {user?.is_admin ? (
          <Press testID="profile-admin-promo-row" style={styles.manageLink} onPress={() => router.push("/admin-promo")}>
            <Text style={styles.manageText}>Owner dashboard: codes & voice usage</Text>
          </Press>
        ) : null}
        {isSubscribed && usage.data ? (
          <View style={styles.meter} testID="profile-usage-meter">
            <View style={styles.meterTop}>
              <Text style={styles.meterLabel}>New meditations this month</Text>
              <Text style={styles.meterValue} testID="profile-usage-value">
                {usage.data.month_used} of {usage.data.month_limit}
              </Text>
            </View>
            <View style={styles.meterTrack}>
              <View style={[styles.meterFill, { width: `${Math.min(100, (usage.data.month_used / usage.data.month_limit) * 100)}%` }]} />
            </View>
            <Text style={styles.meterSub}>
              Refreshes on {new Date(`${usage.data.resets_on}T00:00:00Z`).toLocaleDateString(undefined, { month: "long", day: "numeric", timeZone: "UTC" })}. Saved meditations replay anytime.
            </Text>
          </View>
        ) : null}
        {hasEntitlement && Platform.OS === "ios" ? (
          <Press testID="profile-manage-subscription" style={styles.manageLink} onPress={() => Linking.openURL("https://apps.apple.com/account/subscriptions")}>
            <Text style={styles.manageText}>Manage subscription</Text>
          </Press>
        ) : null}
        <Text style={styles.section}>Help & legal</Text>
        <View style={[styles.list, { marginTop: 0 }]}>
          {([
            ["globe", "Stillwater website", "profile-website-row", () => openLink(WEBSITE_URL)],
            ["help-circle", "Contact support", "profile-support-row", contactSupport],
            ["shield", "Privacy Policy", "profile-privacy-row", () => openLink(PRIVACY_URL)],
            ["file-text", "Terms of Use", "profile-terms-row", () => openLink(TERMS_URL)],
          ] as const).map(([icon, label, id, onPress], i) => (
            <Press key={id} testID={id} style={[styles.row, i > 0 && styles.rowBorder]} onPress={onPress}>
              <Feather name={icon} size={18} color={colors.brandPrimary} />
              <Text style={[styles.rowLabel, { flex: 1 }]}>{label}</Text>
              <Feather name="chevron-right" size={18} color={colors.muted} />
            </Press>
          ))}
        </View>
        {previewUnlockAvailable && !FREE_FOR_ALL ? (
          <View style={styles.devBox} testID="preview-unlock-box">
            <View style={{ flex: 1 }}>
              <Text style={styles.devTitle}>Preview testing</Text>
              <Text style={styles.devSub}>Unlock every feature. Only visible in preview / Expo Go, never in the App Store version.</Text>
            </View>
            <Switch
              testID="preview-unlock-switch"
              value={previewUnlocked}
              onValueChange={setPreviewUnlock}
              trackColor={{ true: colors.brandPrimary, false: colors.borderStrong }}
              thumbColor={colors.surface}
            />
          </View>
        ) : null}
      </ScrollView>
      <View style={{ paddingHorizontal: spacing.xl, paddingBottom: insets.bottom + spacing.lg }}>
        <Press
          testID="logout-button"
          style={styles.logout}
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            await signOut();
          }}
        >
          {busy ? <ActivityIndicator color={colors.error} /> : (
            <>
              <Feather name="log-out" size={18} color={colors.error} />
              <Text style={styles.logoutText}>Sign out</Text>
            </>
          )}
        </Press>
        <Press testID="delete-account-button" style={styles.deleteLink} onPress={() => { setDelError(null); setConfirmDelete(true); }}>
          <Text style={styles.deleteLinkText}>Delete account</Text>
        </Press>
      </View>
      <Modal visible={confirmDelete} transparent animationType="fade" onRequestClose={() => setConfirmDelete(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet} testID="delete-account-modal">
            <Text style={styles.sheetTitle}>Delete your account?</Text>
            <Text style={styles.sheetBody}>
              {"This permanently erases your account, meditations, stories, favorites and journey history. It can't be undone."}
              {user?.apple_linked ? " You'll confirm with Apple first." : ""}
              {"\n\n"}An active subscription is billed by Apple. Cancel it in your App Store settings.
            </Text>
            {delError ? <Text style={styles.delError} testID="delete-account-error">{delError}</Text> : null}
            <Press
              testID="delete-account-confirm"
              style={styles.deleteBtn}
              disabled={deleting}
              onPress={async () => {
                setDeleting(true);
                setDelError(null);
                try {
                  await deleteAccount();
                } catch (e: any) {
                  if (e?.code !== "ERR_REQUEST_CANCELED") setDelError(e?.message || "We couldn't delete your account. Please try again.");
                  setDeleting(false);
                }
              }}
            >
              {deleting ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.deleteBtnText}>Delete permanently</Text>}
            </Press>
            <Press testID="delete-account-cancel" style={styles.cancelBtn} disabled={deleting} onPress={() => setConfirmDelete(false)}>
              <Text style={styles.cancelText}>Keep my account</Text>
            </Press>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  meter: { marginTop: spacing.md, padding: spacing.lg, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, gap: spacing.sm },
  meterTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  meterLabel: { fontSize: 14, fontWeight: "600", color: c.onSurface },
  meterValue: { fontSize: 14, fontWeight: "600", color: c.brandPrimary },
  meterTrack: { height: 6, borderRadius: 3, backgroundColor: c.border, overflow: "hidden" },
  meterFill: { height: 6, borderRadius: 3, backgroundColor: c.brandPrimary },
  meterSub: { fontSize: 12, color: c.muted, lineHeight: 17 },
  manageLink: { height: 44, alignItems: "center", justifyContent: "center" },
  manageText: { fontSize: 13, fontWeight: "600", color: c.onSurfaceSecondary, textDecorationLine: "underline" },
  root: { flex: 1, backgroundColor: c.surface },
  section: { fontSize: 13, fontWeight: "600", color: c.muted, marginTop: spacing.xl, marginBottom: spacing.sm, letterSpacing: 0.4 },
  miniChip: { flexShrink: 0, height: 32, minWidth: 40, paddingHorizontal: spacing.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center" },
  miniChipActive: { backgroundColor: c.surfaceInverse, borderColor: c.surfaceInverse },
  miniChipText: { fontSize: 12, fontWeight: "600", color: c.onSurfaceSecondary },
  back: { width: 44, height: 44, justifyContent: "center", marginLeft: -spacing.sm, marginBottom: spacing.sm },
  premium: {
    marginTop: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: c.brandPrimary,
  },
  premiumTitle: { fontSize: 15, fontWeight: "600", color: c.onBrandPrimary },
  premiumSub: { fontSize: 13, color: c.onBrandPrimary, opacity: 0.85, marginTop: 2 },
  devBox: {
    marginTop: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: c.warning,
    backgroundColor: c.surfaceSecondary,
  },
  devTitle: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  devSub: { fontSize: 12, color: c.muted, marginTop: 2, lineHeight: 17 },
  title: { fontFamily: fonts.display, fontSize: 30, color: c.onSurface },
  idRow: { flexDirection: "row", alignItems: "center", gap: spacing.lg, marginTop: spacing.xl },
  avatar: { width: 64, height: 64, borderRadius: 32 },
  avatarFallback: { backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  avatarLetter: { fontFamily: fonts.display, fontSize: 26, color: c.onBrandTertiary },
  name: { fontSize: 18, fontWeight: "600", color: c.onSurface },
  sub: { fontSize: 13, color: c.muted, marginTop: 2 },
  list: { marginTop: spacing["2xl"], borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 56 },
  rowBorder: { borderTopWidth: 1, borderTopColor: c.divider },
  rowLabel: { fontSize: 15, color: c.onSurface },
  rowValue: { flex: 1, textAlign: "right", fontSize: 14, color: c.muted },
  logout: {
    height: 52,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  logoutText: { color: c.error, fontSize: 16, fontWeight: "600" },
  deleteLink: { height: 44, alignItems: "center", justifyContent: "center", marginTop: spacing.xs },
  deleteLinkText: { color: c.muted, fontSize: 13, fontWeight: "600", textDecorationLine: "underline" },
  backdrop: { flex: 1, backgroundColor: "rgba(20,20,18,0.45)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.xl, paddingBottom: spacing["2xl"], gap: spacing.md },
  sheetTitle: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface },
  sheetBody: { fontSize: 15, color: c.onSurfaceSecondary, lineHeight: 22, marginBottom: spacing.sm },
  delError: { color: c.error, fontSize: 14 },
  deleteBtn: { height: 56, borderRadius: radius.pill, backgroundColor: c.error, alignItems: "center", justifyContent: "center" },
  deleteBtnText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "600" },
  cancelBtn: { height: 48, alignItems: "center", justifyContent: "center" },
  cancelText: { color: c.onSurfaceSecondary, fontSize: 15, fontWeight: "600" },
}));
