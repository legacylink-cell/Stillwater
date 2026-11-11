import { Feather } from "@react-native-vector-icons/feather";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Platform, ScrollView, Text, View } from "react-native";
import Purchases, { type PurchasesPackage } from "react-native-purchases";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Press } from "@/src/components/press";
import { APPLE_EULA_URL, openLink, PRIVACY_URL, TERMS_URL } from "@/src/legal";
import { isTestStore, REVENUECAT_ENTITLEMENT_IDENTIFIER, useSubscription } from "@/src/revenuecat";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const BENEFITS: [string, string, string][] = [
  ["mic", "A calm voice reads every meditation", "Close your eyes and simply listen"],
  ["star", "Kids corner", "Bedtime stories & playful breathing for ages 4–10"],
  ["edit-3", "30 new AI meditations a month", "Written for your mood. Replay saved ones anytime"],
  ["activity", "Brainwave sounds & sleep music", "Delta for sleep, alpha for calm, gamma for focus"],
];

const period = (pkg: PurchasesPackage) => (pkg.packageType === "ANNUAL" ? "year" : "month");

function label(pkg: PurchasesPackage) {
  if (pkg.packageType === "ANNUAL") return "Yearly";
  if (pkg.packageType === "MONTHLY") return "Monthly";
  return pkg.product.title || pkg.identifier;
}

// Reads the free-trial length straight from the store product (never hardcoded).
// `eligible` comes from RevenueCat's intro-eligibility check; a trial is only shown when eligible.
function trialLabel(pkg: PurchasesPackage | null, eligible: Record<string, boolean>) {
  const ip = pkg?.product.introPrice;
  if (!pkg || !ip || ip.price !== 0 || !eligible[pkg.product.identifier]) return null;
  const n = ip.periodNumberOfUnits;
  if (ip.periodUnit === "WEEK") return `${n * 7}-day free trial`;
  if (ip.periodUnit === "DAY") return `${n}-day free trial`;
  if (ip.periodUnit === "MONTH") return `${n}-month free trial`;
  return "Free trial";
}

export default function Paywall() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const sub = useSubscription();
  const pkgs = sub.offerings?.current?.availablePackages ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    if (!selectedId && pkgs.length) {
      setSelectedId((pkgs.find((p) => p.packageType === "ANNUAL") ?? pkgs[0]).identifier);
    }
  }, [pkgs, selectedId]);

  // iOS: ask RevenueCat/StoreKit whether this user can still get the intro offer.
  // Other platforms (Android / preview test store) only return an intro offer the user can use, so its presence is enough.
  const [eligible, setEligible] = useState<Record<string, boolean>>({});
  const productIds = pkgs.map((p) => p.product.identifier).join(",");
  useEffect(() => {
    if (!productIds) return;
    const ids = productIds.split(",");
    if (Platform.OS !== "ios" || isTestStore) {
      setEligible(Object.fromEntries(ids.map((id) => [id, true])));
      return;
    }
    Purchases.checkTrialOrIntroductoryPriceEligibility(ids)
      .then((res) =>
        setEligible(Object.fromEntries(ids.map((id) => [id, res[id]?.status === Purchases.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE]))),
      )
      .catch(() => setEligible({}));
  }, [productIds]);

  const selected = pkgs.find((p) => p.identifier === selectedId) ?? null;
  const selectedTrial = trialLabel(selected, eligible);

  const doPurchase = async () => {
    if (!selected || sub.isPurchasing) return;
    setConfirm(false);
    setMessage(null);
    try {
      const info = await sub.purchase(selected);
      if (info.entitlements.active?.[REVENUECAT_ENTITLEMENT_IDENTIFIER]) {
        setMessage({ text: "Welcome to Premium. Enjoy every voice and story." });
        setTimeout(() => router.replace("/premium-welcome"), 700);
      } else {
        setMessage({
          text: "Your purchase went through, but Premium isn't active yet. Tap Restore purchases in a moment, or contact support.",
          error: true,
        });
      }
    } catch (e: any) {
      if (e?.userCancelled) {
        setMessage({ text: "Purchase cancelled. You haven't been charged." });
        return;
      }
      setMessage({
        text: `Purchase didn't go through${e?.message ? `: ${e.message}` : ""}. Please try again.`,
        error: true,
      });
    }
  };

  const onBuy = () => (isTestStore ? setConfirm(true) : doPurchase());

  const onRestore = async () => {
    setMessage(null);
    try {
      const info = await sub.restore();
      setMessage(
        info.entitlements.active?.[REVENUECAT_ENTITLEMENT_IDENTIFIER]
          ? { text: "Premium restored." }
          : { text: "No previous purchases found for this account.", error: true },
      );
    } catch (e: any) {
      console.warn("[Paywall] restore failed:", e);
      setMessage({ text: e?.message || "Restore failed.", error: true });
    }
  };


  return (
    <View style={styles.root} testID="paywall-screen">
      {/* iOS "modal" is a page sheet that already sits below the status bar, so no top safe-area padding there. */}
      <View style={[styles.top, { paddingTop: (Platform.OS === "ios" ? 0 : insets.top) + spacing.sm }]}>
        <View style={{ width: 44 }} />
        <Press testID="paywall-close-button" style={styles.iconBtn} onPress={() => router.back()} accessibilityLabel="Close">
          <Feather name="x" size={22} color={colors.onSurface} />
        </Press>
      </View>

      {/* Header sits outside the ScrollView so iOS sheet inset/scroll offset can never push it out of view. */}
      <View style={styles.header} testID="paywall-header">
        <View style={styles.badge}>
          <Feather name="feather" size={14} color={colors.onBrandTertiary} />
          <Text style={styles.badgeText}>STILLWATER PREMIUM</Text>
        </View>
        <Text style={styles.title}>Let a gentle voice guide you, and your little ones.</Text>
      </View>

      <ScrollView
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.xl }}
      >
        <View style={styles.benefits}>
          {BENEFITS.map(([icon, t, s]) => (
            <View key={t} style={styles.benefit}>
              <View style={styles.benefitIcon}>
                <Feather name={icon as any} size={18} color={colors.onBrandPrimary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.benefitTitle}>{t}</Text>
                <Text style={styles.benefitSub}>{s}</Text>
              </View>
            </View>
          ))}
        </View>

        {sub.isSubscribed ? (
          <View style={styles.activeBox} testID="paywall-active-state">
            <Feather name="check-circle" size={20} color={colors.brandPrimary} />
            <Text style={styles.activeText}>{"You're Premium. Everything is unlocked."}</Text>
          </View>
        ) : sub.offeringsLoading ? (
          <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.brandPrimary} />
        ) : pkgs.length === 0 ? (
          <Text style={styles.unavailable} testID="paywall-unavailable">
            Subscription options are unavailable right now. Please try again later.
          </Text>
        ) : (
          <View style={styles.pkgs}>
            {pkgs.map((p) => {
              const active = p.identifier === selectedId;
              const perMonth = p.packageType === "ANNUAL" ? p.product.pricePerMonthString : null;
              const trial = trialLabel(p, eligible);
              return (
                <Press
                  key={p.identifier}
                  testID={`paywall-package-${p.packageType.toLowerCase()}`}
                  style={[styles.pkg, active && styles.pkgActive]}
                  onPress={() => setSelectedId(p.identifier)}
                >
                  <Feather name={active ? "check-circle" : "circle"} size={20} color={active ? colors.brandPrimary : colors.muted} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pkgTitle}>{label(p)}</Text>
                    {trial ? (
                      <Text style={styles.trial} testID={`paywall-trial-${p.packageType.toLowerCase()}`}>
                        {trial}, then {p.product.priceString}/{period(p)}
                      </Text>
                    ) : null}
                    {perMonth ? <Text style={styles.pkgSub}>{perMonth} / month</Text> : null}
                  </View>
                  <Text style={styles.pkgPrice} testID={`paywall-price-${p.packageType.toLowerCase()}`}>{p.product.priceString} / {period(p)}</Text>
                </Press>
              );
            })}
          </View>
        )}

        {sub.identityError ? (
          <Text style={styles.err} testID="paywall-identity-error">Account link failed: {sub.identityError}</Text>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        {message ? (
          <Text style={[styles.msg, message.error && { color: colors.error }]} testID="paywall-message">{message.text}</Text>
        ) : null}
        {!sub.isSubscribed && pkgs.length > 0 ? (
          <Press testID="paywall-subscribe-button" style={styles.primary} disabled={!selected} onPress={onBuy}>
            {sub.isPurchasing ? <ActivityIndicator color={colors.onBrandPrimary} /> : (
              <Text style={styles.primaryText}>
                {selectedTrial ? `Start ${selectedTrial}` : `Continue${selected ? ` · ${selected.product.priceString}` : ""}`}
              </Text>
            )}
          </Press>
        ) : null}
        <Press testID="paywall-restore-button" style={styles.secondary} onPress={onRestore} disabled={sub.isRestoring}>
          {sub.isRestoring ? <ActivityIndicator color={colors.onSurfaceSecondary} /> : <Text style={styles.secondaryText}>Restore purchases</Text>}
        </Press>
        {!sub.isSubscribed ? (
          <Press testID="paywall-redeem-link" style={styles.secondary} onPress={() => router.push("/redeem")}>
            <Text style={styles.secondaryText}>Have a promo code?</Text>
          </Press>
        ) : null}
        <Text style={styles.legal}>
          {isTestStore ? "Test mode: purchases here are simulated and free. " : ""}
          {selected
            ? selectedTrial
              ? `${selectedTrial}, then ${selected.product.priceString}/${period(selected)}. `
              : `${selected.product.priceString} / ${period(selected)}. `
            : ""}
          Subscription renews automatically unless cancelled at least 24 hours before the end of the current period. Manage or cancel anytime in your App Store settings.
        </Text>
        <View style={styles.links}>
          <Press testID="paywall-eula-link" style={styles.link} onPress={() => openLink(APPLE_EULA_URL)}>
            <Text style={styles.linkText}>Terms of Use (EULA)</Text>
          </Press>
          <Text style={styles.legal}>·</Text>
          <Press testID="paywall-privacy-link" style={styles.link} onPress={() => openLink(PRIVACY_URL)}>
            <Text style={styles.linkText}>Privacy Policy</Text>
          </Press>
          <Text style={styles.legal}>·</Text>
          <Press testID="paywall-terms-link" style={styles.link} onPress={() => openLink(TERMS_URL)}>
            <Text style={styles.linkText}>Terms</Text>
          </Press>
        </View>
      </View>

      <Modal visible={confirm} transparent animationType="fade" onRequestClose={() => setConfirm(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet} testID="paywall-confirm-modal">
            <Text style={styles.sheetTitle}>Simulated purchase</Text>
            <Text style={styles.sheetBody}>
              This is a test purchase of {selected ? `${label(selected)} (${selected.product.priceString})` : "Premium"}. No real money will be charged.
            </Text>
            <Press testID="paywall-confirm-button" style={styles.primary} onPress={doPurchase}>
              <Text style={styles.primaryText}>Confirm test purchase</Text>
            </Press>
            <Press testID="paywall-cancel-button" style={styles.secondary} onPress={() => setConfirm(false)}>
              <Text style={styles.secondaryText}>Cancel</Text>
            </Press>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  top: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: spacing.md },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  badge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: c.brandTertiary,
    paddingHorizontal: spacing.md,
    height: 28,
    borderRadius: radius.pill,
  },
  badgeText: { fontSize: 11, letterSpacing: 1.4, fontWeight: "700", color: c.onBrandTertiary },
  title: { fontFamily: fonts.display, fontSize: 30, lineHeight: 38, color: c.onSurface, marginTop: spacing.lg },
  header: { paddingHorizontal: spacing.xl, paddingBottom: spacing.sm },
  benefits: { gap: spacing.lg, marginTop: spacing.lg },
  benefit: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  benefitIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  benefitTitle: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  benefitSub: { fontSize: 13, color: c.muted, marginTop: 2 },
  pkgs: { gap: spacing.md, marginTop: spacing["2xl"] },
  pkg: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 64,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
  },
  pkgActive: { borderColor: c.brandPrimary, backgroundColor: c.surfaceTertiary },
  pkgTitle: { fontSize: 16, fontWeight: "600", color: c.onSurface },
  pkgSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  trial: { fontSize: 12, fontWeight: "700", color: c.brandPrimary, marginTop: 2 },
  pkgPrice: { fontSize: 16, fontWeight: "600", color: c.onSurface },
  activeBox: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing["2xl"], padding: spacing.lg, borderRadius: radius.md, backgroundColor: c.surfaceSecondary },
  activeText: { flex: 1, fontSize: 15, color: c.onSurface },
  unavailable: { marginTop: spacing["2xl"], color: c.onSurfaceSecondary, textAlign: "center", lineHeight: 22 },
  err: { color: c.error, marginTop: spacing.lg, fontSize: 13 },
  msg: { color: c.brandPrimary, marginBottom: spacing.sm, fontSize: 14, textAlign: "center" },
  footer: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, gap: spacing.xs, borderTopWidth: 1, borderTopColor: c.divider },
  primary: { height: 56, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "600" },
  secondary: { height: 44, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: c.onSurfaceSecondary, fontSize: 14, fontWeight: "600" },
  legal: { fontSize: 11, color: c.muted, textAlign: "center", lineHeight: 16 },
  links: { flexDirection: "row", justifyContent: "center", alignItems: "center", flexWrap: "wrap" },
  link: { minHeight: 44, paddingHorizontal: spacing.sm, justifyContent: "center" },
  linkText: { fontSize: 12, fontWeight: "600", color: c.onSurfaceSecondary, textDecorationLine: "underline" },
  backdrop: { flex: 1, backgroundColor: "rgba(20,20,18,0.45)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.xl, paddingBottom: spacing["2xl"], gap: spacing.md },
  sheetTitle: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface },
  sheetBody: { fontSize: 15, color: c.onSurfaceSecondary, lineHeight: 22, marginBottom: spacing.sm },
}));
