import { Feather } from "@react-native-vector-icons/feather";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Press } from "@/src/components/press";
import { todayScene } from "@/src/scenes";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const PERKS: { icon: "mic" | "moon" | "heart" | "feather" | "activity"; title: string; sub: string; href: string; cta: string }[] = [
  { icon: "activity", title: "Brainwave sounds", sub: "Delta for deep sleep, alpha for calm, gamma for focus, with sleep music beneath.", href: "/sounds", cta: "Start listening" },
  { icon: "mic", title: "Five calm voices", sub: "Every meditation read aloud, slowly, by the voice you like best.", href: "/voices", cta: "Choose a voice" },
  { icon: "feather", title: "Meditations made for you", sub: "Up to 30 new ones a month, shaped by how you feel today.", href: "/generate", cta: "Create one now" },
  { icon: "moon", title: "Bedtime stories for kids", sub: "Gentle, voiced stories and a bedtime routine for little ones.", href: "/kids", cta: "Open Kids" },
  { icon: "heart", title: "Favourites to keep", sub: "Tap the heart to save any meditation and replay it free, anytime.", href: "/journey", cta: "See your library" },
];

export default function PremiumWelcome() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root} testID="premium-welcome-screen">
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing["2xl"] }}>
        <View style={styles.hero}>
          <Image source={todayScene()} style={StyleSheet.absoluteFill} contentFit="cover" />
          <LinearGradient colors={["transparent", colors.surface]} locations={[0.35, 1]} style={StyleSheet.absoluteFill} />
          <View style={styles.badge}>
            <Feather name="feather" size={14} color={colors.onBrandTertiary} />
            <Text style={styles.badgeText}>STILLWATER PREMIUM</Text>
          </View>
        </View>
        <View style={styles.body}>
          <Text style={styles.title} testID="premium-welcome-title">Welcome. Everything is open to you now.</Text>
          <Text style={styles.lead}>{"Take a breath. Here's what's waiting for you:"}</Text>
          {PERKS.map((p) => (
            <Press key={p.title} testID={`premium-welcome-${p.icon}`} style={styles.perk} onPress={() => router.replace(p.href as never)}>
              <View style={styles.perkIcon}>
                <Feather name={p.icon} size={18} color={colors.onBrandPrimary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.perkTitle}>{p.title}</Text>
                <Text style={styles.perkSub}>{p.sub}</Text>
                <Text style={styles.perkCta}>{p.cta} →</Text>
              </View>
            </Press>
          ))}
          <Press testID="premium-welcome-done" style={styles.primary} onPress={() => router.replace("/")}>
            <Text style={styles.primaryText}>Begin</Text>
          </Press>
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  hero: { height: 240, justifyContent: "flex-end", padding: spacing.xl },
  badge: { flexDirection: "row", alignItems: "center", gap: spacing.xs, alignSelf: "flex-start", backgroundColor: c.brandTertiary, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6 },
  badgeText: { fontSize: 11, fontWeight: "700", letterSpacing: 1.2, color: c.onBrandTertiary },
  body: { paddingHorizontal: spacing.xl },
  title: { fontFamily: fonts.display, fontSize: 30, lineHeight: 38, color: c.onSurface, marginTop: spacing.sm },
  lead: { fontSize: 15, color: c.onSurfaceSecondary, marginTop: spacing.sm, marginBottom: spacing.lg },
  perk: { flexDirection: "row", gap: spacing.md, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.md },
  perkIcon: { width: 40, height: 40, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  perkTitle: { fontSize: 16, fontWeight: "600", color: c.onSurface },
  perkSub: { fontSize: 14, color: c.onSurfaceSecondary, lineHeight: 20, marginTop: 2 },
  perkCta: { fontSize: 13, fontWeight: "600", color: c.brandPrimary, marginTop: spacing.xs },
  primary: { minHeight: 56, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: spacing.lg },
  primaryText: { fontSize: 17, fontWeight: "600", color: c.onBrandPrimary },
}));
