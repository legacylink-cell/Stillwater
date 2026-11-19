import { Feather } from "@react-native-vector-icons/feather";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { Press } from "@/src/components/press";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const MOODS: [string, string][] = [
  ["Calm", "sun"], ["Grateful", "heart"], ["Tired", "moon"], ["Anxious", "wind"],
  ["Sad", "cloud-drizzle"], ["Overwhelmed", "layers"], ["Restless", "activity"], ["Unfocused", "shuffle"],
];

export default function Checkin() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const [mood, setMood] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (m: string) => api("/checkins", { method: "POST", body: { mood: m } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reflection"] }),
  });

  const choose = (m: string) => {
    setMood(m);
    save.mutate(m);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg }]} testID="checkin-screen">
      <Press testID="checkin-close" style={styles.close} onPress={() => router.back()} accessibilityLabel="Close">
        <Feather name="x" size={22} color={colors.onSurface} />
      </Press>
      {!mood ? (
        // No fade-in here: when opened from a notification the app is still waking up and the fade can freeze half-way.
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>How are you, really?</Text>
          <Text style={styles.sub}>No right answer. Just notice, and tap the closest one.</Text>
          <View style={styles.grid}>
            {MOODS.map(([m, icon]) => (
              <Press key={m} testID={`checkin-mood-${m.toLowerCase()}`} style={styles.mood} onPress={() => choose(m)}>
                <Feather name={icon as any} size={22} color={colors.brandPrimary} />
                <Text style={styles.moodText}>{m}</Text>
              </Press>
            ))}
          </View>
        </View>
      ) : (
        <Animated.View entering={FadeIn.duration(400)} style={styles.after} testID="checkin-done">
          <Feather name="feather" size={32} color={colors.brandPrimary} />
          <Text style={styles.title}>Thank you for noticing.</Text>
          <Text style={styles.sub}>
            {`Feeling ${mood.toLowerCase()} is information, not a verdict. Your next meditations will take this into account.`}
          </Text>
          <Press testID="checkin-meditate" style={styles.primary} onPress={() => router.replace({ pathname: "/generate", params: { mood } })}>
            <Text style={styles.primaryText}>Make a meditation for this</Text>
          </Press>
          <Press testID="checkin-breathe" style={styles.secondary} onPress={() => router.replace("/breathe")}>
            <Text style={styles.secondaryText}>Just breathe for a minute</Text>
          </Press>
          <Press testID="checkin-finish" style={styles.ghost} onPress={() => router.back()}>
            <Text style={styles.ghostText}>Done for now</Text>
          </Press>
        </Animated.View>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface, paddingHorizontal: spacing.xl },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", alignSelf: "flex-end" },
  title: { fontFamily: fonts.display, fontSize: 30, lineHeight: 38, color: c.onSurface, marginTop: spacing.md, textAlign: "center" },
  sub: { fontSize: 15, lineHeight: 22, color: c.onSurfaceSecondary, textAlign: "center", marginTop: spacing.sm },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, marginTop: spacing.xl },
  mood: { flexGrow: 1, flexBasis: "45%", minHeight: 76, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center", gap: spacing.xs },
  moodText: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  after: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm },
  primary: { alignSelf: "stretch", height: 56, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: spacing.xl },
  primaryText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "600" },
  secondary: { alignSelf: "stretch", height: 52, borderRadius: radius.pill, borderWidth: 1, borderColor: c.borderStrong, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: c.onSurface, fontSize: 15, fontWeight: "600" },
  ghost: { height: 44, alignItems: "center", justifyContent: "center" },
  ghostText: { color: c.muted, fontSize: 14, fontWeight: "600" },
}));
