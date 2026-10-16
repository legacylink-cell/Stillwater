import * as AppleAuthentication from "expo-apple-authentication";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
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
  const { signInEmail, register, signInApple, continueAsGuest } = useAuth();
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    if (Platform.OS === "ios") AppleAuthentication.isAvailableAsync().then(setAppleAvailable).catch(() => {});
  }, []);

  const submit = async () => {
    setError(null);
    if (!email.trim() || !password || (mode === "register" && !name.trim())) {
      setError("Please fill in every field.");
      return;
    }
    if (mode === "register" && password.length < 8) {
      setError("Use at least 8 characters for your password.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "register") await register(name.trim(), email.trim(), password);
      else await signInEmail(email.trim(), password);
    } catch (e: any) {
      setError(e?.message || "We couldn't sign you in. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const apple = async () => {
    setError(null);
    try {
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      if (!cred.identityToken) throw new Error("No identity token");
      const full = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(" ");
      setBusy(true);
      await signInApple(cred.identityToken, full || null, cred.email);
    } catch (e: any) {
      if (e?.code !== "ERR_REQUEST_CANCELED") setError(e?.message || "Apple sign-in failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root} testID="login-screen">
      <Image source={{ uri: BG }} style={styles.bg} contentFit="cover" transition={400} />
      <LinearGradient colors={["transparent", colors.surface]} locations={[0, 0.65]} style={styles.bg} />
      <KeyboardAwareScrollView
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing["2xl"], paddingBottom: insets.bottom + spacing.xl }]}
      >
        <Animated.View entering={FadeInDown.duration(700)}>
          <Image source={require("../assets/images/icon.png")} style={styles.logo} />
          <Text style={styles.title} testID="login-title">Stillwater</Text>
          <Text style={styles.subtitle}>A quiet place to breathe, sit, and return to yourself.</Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(250).duration(700)} style={styles.bottom}>
          {appleAvailable ? (
            <>
              <AppleAuthentication.AppleAuthenticationButton
                testID="apple-login-button"
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={28}
                style={styles.appleBtn}
                onPress={apple}
              />
              <View style={styles.orRow}>
                <View style={styles.orLine} />
                <Text style={styles.orText}>or with email</Text>
                <View style={styles.orLine} />
              </View>
            </>
          ) : null}

          {mode === "register" ? (
            <TextInput
              testID="login-name-input"
              style={styles.input}
              placeholder="Your first name"
              placeholderTextColor={colors.muted}
              value={name}
              onChangeText={setName}
              autoComplete="given-name"
              returnKeyType="next"
            />
          ) : null}
          <TextInput
            testID="login-email-input"
            style={styles.input}
            placeholder="Email"
            placeholderTextColor={colors.muted}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            returnKeyType="next"
          />
          <TextInput
            testID="login-password-input"
            style={styles.input}
            placeholder={mode === "register" ? "Password (8+ characters)" : "Password"}
            placeholderTextColor={colors.muted}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            returnKeyType="go"
            onSubmitEditing={submit}
          />
          {error ? (
            <Text style={styles.error} testID="login-error">{error}</Text>
          ) : null}
          <Press testID="login-submit-button" style={styles.btn} onPress={submit} disabled={busy}>
            {busy ? (
              <ActivityIndicator color={colors.onSurfaceInverse} />
            ) : (
              <Text style={styles.btnText}>{mode === "register" ? "Create account" : "Sign in"}</Text>
            )}
          </Press>
          <Press
            testID="login-mode-toggle"
            style={styles.toggle}
            onPress={() => {
              setError(null);
              setMode(mode === "register" ? "signin" : "register");
            }}
          >
            <Text style={styles.toggleText}>
              {mode === "register" ? "Already have an account? Sign in" : "New here? Create an account"}
            </Text>
          </Press>
          <Press testID="login-guest-button" style={styles.toggle} onPress={continueAsGuest}>
            <Text style={styles.guestText}>Try without an account</Text>
          </Press>
          <Text style={styles.legal}>Your practice stays private to your account.</Text>
        </Animated.View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  bg: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  content: { flexGrow: 1, paddingHorizontal: spacing.xl, justifyContent: "space-between", gap: spacing["2xl"] },
  logo: { width: 64, height: 64, borderRadius: 15, marginBottom: spacing.xl },
  title: { fontFamily: fonts.display, fontSize: 44, color: c.onSurface, letterSpacing: -0.5 },
  subtitle: { fontSize: 17, lineHeight: 26, color: c.onSurfaceSecondary, marginTop: spacing.md, maxWidth: 300 },
  bottom: { gap: spacing.md },
  appleBtn: { height: 56, width: "100%" },
  orRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginVertical: spacing.xs },
  orLine: { flex: 1, height: 1, backgroundColor: c.border },
  orText: { fontSize: 12, color: c.muted },
  input: {
    height: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
    paddingHorizontal: spacing.lg,
    fontSize: 16,
    color: c.onSurfaceSecondary,
  },
  toggle: { height: 44, alignItems: "center", justifyContent: "center" },
  toggleText: { fontSize: 14, fontWeight: "600", color: c.brandPrimary },
  guestText: { fontSize: 14, fontWeight: "600", color: c.onSurfaceSecondary, textDecorationLine: "underline" },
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
