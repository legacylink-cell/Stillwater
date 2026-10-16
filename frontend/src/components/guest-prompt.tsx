import { Feather } from "@react-native-vector-icons/feather";
import { Text, View } from "react-native";

import { useAuth } from "@/src/auth";
import { Press } from "@/src/components/press";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

// Shown to guests where a feature needs an account.
export function GuestPrompt({ title, sub }: { title: string; sub: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { exitGuest } = useAuth();
  return (
    <View style={styles.box} testID="guest-prompt">
      <Feather name="user-plus" size={28} color={colors.brandPrimary} />
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.sub}>{sub}</Text>
      <Press testID="guest-signin-button" style={styles.btn} onPress={exitGuest}>
        <Text style={styles.btnText}>Sign in or create account</Text>
      </Press>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  box: { alignItems: "center", gap: spacing.md, padding: spacing.xl },
  title: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface, textAlign: "center" },
  sub: { fontSize: 15, color: c.onSurfaceSecondary, textAlign: "center", lineHeight: 22 },
  btn: { height: 52, paddingHorizontal: spacing.xl, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  btnText: { color: c.onBrandPrimary, fontWeight: "600", fontSize: 15 },
}));
