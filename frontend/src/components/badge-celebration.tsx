import { Feather } from "@react-native-vector-icons/feather";
import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";

import type { Badge } from "@/src/components/journey-badges";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

/** Gentle "new milestone" card shown on the session-complete screen. */
export function BadgeCelebration({ badges }: { badges: Badge[] }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const glow = useSharedValue(1);

  useEffect(() => {
    glow.value = withDelay(300, withRepeat(withSequence(withTiming(1.12, { duration: 1400 }), withTiming(1, { duration: 1400 })), 3));
  }, [glow]);
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: glow.value }] }));

  if (!badges.length) return null;
  const main = badges[badges.length - 1];

  return (
    <View style={styles.card} testID="badge-celebration">
      <Text style={styles.kicker}>NEW MILESTONE</Text>
      <View style={styles.iconWrap}>
        <Animated.View style={[styles.ring, ring]} />
        <View style={styles.circle}>
          <Feather name={main.icon} size={30} color={colors.onBrandPrimary} />
        </View>
      </View>
      <Text style={styles.title} testID="badge-celebration-title">{main.title}</Text>
      <Text style={styles.sub}>
        {badges.length > 1
          ? `You also earned ${badges.slice(0, -1).map((b) => b.title).join(", ")}. Gentle steps add up.`
          : "Gentle steps add up. See all your milestones in Journey."}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    alignSelf: "stretch",
    alignItems: "center",
    backgroundColor: c.surfaceSecondary,
    borderRadius: radius.lg,
    padding: spacing.xl,
    marginBottom: spacing.xl,
  },
  kicker: { fontSize: 11, fontWeight: "700", letterSpacing: 1.5, color: c.brandPrimary, marginBottom: spacing.lg },
  iconWrap: { width: 88, height: 88, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  ring: { position: "absolute", width: 88, height: 88, borderRadius: radius.pill, backgroundColor: c.brandPrimary, opacity: 0.18 },
  circle: { width: 64, height: 64, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface, textAlign: "center" },
  sub: { fontSize: 14, color: c.onSurfaceSecondary, textAlign: "center", lineHeight: 20, marginTop: spacing.xs },
}));
