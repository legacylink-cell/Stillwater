import { Feather } from "@react-native-vector-icons/feather";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Keyboard, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Press } from "@/src/components/press";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

export default function Redeem() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, refreshUser, exitGuest } = useAuth();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const submit = async () => {
    Keyboard.dismiss();
    if (!user) {
      exitGuest();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ premium_until: string; days: number }>("/promo/redeem", { method: "POST", body: { code } });
      await refreshUser();
      setDone(new Date(r.premium_until).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }));
    } catch (e: any) {
      setError(e?.message ?? "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root} testID="redeem-screen">
      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        <Text style={styles.title}>Promo code</Text>
        <Press testID="redeem-close-button" style={styles.iconBtn} onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))} accessibilityLabel="Close">
          <Feather name="x" size={22} color={colors.onSurface} />
        </Press>
      </View>
      <KeyboardAwareScrollView bottomOffset={40} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {done ? (
          <View style={styles.success} testID="redeem-success">
            <View style={styles.badge}>
              <Feather name="gift" size={28} color={colors.onBrandPrimary} />
            </View>
            <Text style={styles.successTitle}>Premium is yours</Text>
            <Text style={styles.sub}>Everything in Stillwater is unlocked until {done}: every voice, Sounds, sleep music and the Kids corner.</Text>
            <Press testID="redeem-welcome-button" style={styles.primary} onPress={() => router.replace("/premium-welcome")}>
              <Text style={styles.primaryText}>Start exploring</Text>
            </Press>
          </View>
        ) : (
          <>
            <Text style={styles.sub}>Got a code from Stillwater or a friend? Enter it below for free Premium.</Text>
            <TextInput
              testID="redeem-code-input"
              value={code}
              onChangeText={(t) => {
                setCode(t.toUpperCase());
                setError(null);
              }}
              placeholder="e.g. STILLWATER30"
              placeholderTextColor={colors.muted}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => code.trim().length >= 3 && submit()}
              style={styles.input}
              maxLength={40}
            />
            {error ? <Text style={styles.err} testID="redeem-error">{error}</Text> : null}
            <Press
              testID="redeem-submit-button"
              style={[styles.primary, (busy || code.trim().length < 3) && { opacity: 0.45 }]}
              disabled={busy || code.trim().length < 3}
              onPress={submit}
            >
              {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.primaryText}>{user ? "Redeem" : "Sign in to redeem"}</Text>}
            </Press>
          </>
        )}
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: spacing.xl, paddingRight: spacing.md, paddingBottom: spacing.md },
  title: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  body: { padding: spacing.xl, gap: spacing.lg },
  sub: { fontSize: 15, lineHeight: 22, color: c.onSurfaceSecondary },
  input: {
    height: 56,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceTertiary,
    paddingHorizontal: spacing.lg,
    fontSize: 18,
    letterSpacing: 2,
    color: c.onSurfaceTertiary,
  },
  err: { color: c.errorText, fontSize: 15, fontWeight: "600", lineHeight: 21 },
  primary: { alignSelf: "stretch", height: 56, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "600" },
  success: { alignItems: "center", gap: spacing.lg, paddingTop: spacing.xl },
  badge: { width: 72, height: 72, borderRadius: 36, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  successTitle: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface },
}));
