import { Feather } from "@react-native-vector-icons/feather";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/src/auth";
import { Press } from "@/src/components/press";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

// Shown when Face ID / Touch ID quick unlock is on and the app needs unlocking.
export function LockScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { unlock, signOut, biometricLabel } = useAuth();
  const [failed, setFailed] = useState(false);

  const tryUnlock = async () => {
    setFailed(false);
    if (!(await unlock())) setFailed(true);
  };

  useEffect(() => {
    tryUnlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing["3xl"], paddingBottom: insets.bottom + spacing.xl }]} testID="lock-screen">
      <View style={styles.center}>
        <Image source={require("../../assets/images/icon.png")} style={styles.icon} />
        <Text style={styles.title}>Stillwater is locked</Text>
        <Text style={styles.sub}>Use {biometricLabel} to continue your practice.</Text>
        {failed ? <Text style={styles.err} testID="lock-error">{"Didn't work. Try again."}</Text> : null}
      </View>
      <Press testID="lock-unlock-button" style={styles.btn} onPress={tryUnlock}>
        <Feather name="unlock" size={18} color={colors.onBrandPrimary} />
        <Text style={styles.btnText}>Unlock with {biometricLabel}</Text>
      </Press>
      <Press testID="lock-signout-button" style={styles.ghost} onPress={signOut}>
        <Text style={styles.ghostText}>Sign out</Text>
      </Press>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface, paddingHorizontal: spacing.xl },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md },
  icon: { width: 96, height: 96, borderRadius: 22, marginBottom: spacing.lg },
  title: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface },
  sub: { fontSize: 15, color: c.muted, textAlign: "center" },
  err: { color: c.error, fontSize: 14 },
  btn: { height: 56, borderRadius: radius.pill, backgroundColor: c.brandPrimary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  btnText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "600" },
  ghost: { height: 48, alignItems: "center", justifyContent: "center", marginTop: spacing.xs },
  ghostText: { color: c.onSurfaceSecondary, fontSize: 14, fontWeight: "600" },
}));
