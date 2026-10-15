import { Feather } from "@react-native-vector-icons/feather";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/src/auth";
import { Press } from "@/src/components/press";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const BG =
  "https://images.unsplash.com/photo-1672578830708-e9cbc4490d3c?crop=entropy&cs=srgb&fm=jpg&ixlib=rb-4.1.0&q=85&w=1200";

export default function Login() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onPress = async () => {
    setError(null);
    setBusy(true);
    try {
      await signIn();
    } catch {
      setError("We couldn't sign you in. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root} testID="login-screen">
      <Image source={{ uri: BG }} style={styles.bg} contentFit="cover" transition={400} />
      <LinearGradient colors={["transparent", colors.surface]} locations={[0, 0.65]} style={styles.bg} />
      <View style={[styles.content, { paddingTop: insets.top + spacing["3xl"], paddingBottom: insets.bottom + spacing.xl }]}>
        <Animated.View entering={FadeInDown.duration(700)}>
          <View style={styles.mark}>
            <Feather name="feather" size={22} color={colors.onBrandPrimary} />
          </View>
          <Text style={styles.title} testID="login-title">Stillwater</Text>
          <Text style={styles.subtitle}>A quiet place to breathe, sit, and return to yourself.</Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(250).duration(700)} style={styles.bottom}>
          <View style={styles.points}>
            {[
              ["clock", "Guided timers for any moment"],
              ["wind", "Paced breathing to settle the mind"],
              ["edit-3", "Meditations written for your mood"],
            ].map(([icon, label]) => (
              <View key={label} style={styles.point}>
                <Feather name={icon as any} size={16} color={colors.brandPrimary} />
                <Text style={styles.pointText}>{label}</Text>
              </View>
            ))}
          </View>
          {error ? (
            <Text style={styles.error} testID="login-error">{error}</Text>
          ) : null}
          <Press testID="google-login-button" style={styles.btn} onPress={onPress} disabled={busy}>
            {busy ? (
              <ActivityIndicator color={colors.onSurfaceInverse} />
            ) : (
              <>
                <Feather name="log-in" size={18} color={colors.onSurfaceInverse} />
                <Text style={styles.btnText}>Continue with Google</Text>
              </>
            )}
          </Press>
          <Text style={styles.legal}>Your practice stays private to your account.</Text>
        </Animated.View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  bg: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  content: { flex: 1, paddingHorizontal: spacing.xl, justifyContent: "space-between" },
  mark: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: c.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xl,
  },
  title: { fontFamily: fonts.display, fontSize: 44, color: c.onSurface, letterSpacing: -0.5 },
  subtitle: { fontSize: 17, lineHeight: 26, color: c.onSurfaceSecondary, marginTop: spacing.md, maxWidth: 300 },
  bottom: { gap: spacing.lg },
  points: { gap: spacing.md, marginBottom: spacing.sm },
  point: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  pointText: { fontSize: 15, color: c.onSurfaceSecondary },
  btn: {
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: c.surfaceInverse,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  btnText: { color: c.onSurfaceInverse, fontSize: 16, fontWeight: "600" },
  legal: { textAlign: "center", fontSize: 12, color: c.muted },
  error: { color: c.error, fontSize: 14, textAlign: "center" },
}));
