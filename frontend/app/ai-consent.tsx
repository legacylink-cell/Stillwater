import { Feather } from "@react-native-vector-icons/feather";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAiConsent } from "@/src/ai-consent";
import { Press } from "@/src/components/press";
import { openLink, PRIVACY_URL } from "@/src/legal";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const POINTS: [string, string, string][] = [
  ["send", "What is sent", "The mood you pick, the length, anything you type in the optional note, your About me answers and recent check-in moods, and the text of each meditation or story to be read aloud."],
  ["server", "Who receives it", "Anthropic (Claude) writes your meditations and stories. ElevenLabs turns the text into the narrator's voice."],
  ["shield", "What they don't get", "Your name, email or account details. Your data isn't used for ads or tracking."],
];

export default function AiConsent() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { setConsent } = useAiConsent();
  const { next } = useLocalSearchParams<{ next?: string }>();

  const allow = () => {
    setConsent(true);
    if (next) router.replace(next as Href);
    else router.back();
  };
  const decline = () => {
    setConsent(false);
    router.back();
  };

  return (
    <View style={styles.root} testID="ai-consent-screen">
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.xl, paddingHorizontal: spacing.xl, paddingBottom: spacing.xl }}>
        <View style={styles.badge}>
          <Feather name="cpu" size={22} color={colors.onBrandPrimary} />
        </View>
        <Text style={styles.title}>Personal meditations use AI</Text>
        <Text style={styles.lead}>
          To write meditations and kids stories just for you, and to read them aloud, Stillwater sends some information to outside AI services.
        </Text>
        {POINTS.map(([icon, t, s]) => (
          <View key={t} style={styles.point}>
            <Feather name={icon as any} size={18} color={colors.brandPrimary} style={{ marginTop: 2 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.pointTitle}>{t}</Text>
              <Text style={styles.pointSub}>{s}</Text>
            </View>
          </View>
        ))}
        <Text style={styles.note}>
          Breathing and timers work without AI. You can change this anytime in Profile.
        </Text>
        <Press testID="ai-consent-privacy-link" style={styles.link} onPress={() => openLink(PRIVACY_URL)}>
          <Text style={styles.linkText}>Read the Privacy Policy</Text>
        </Press>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}>
        <Press testID="ai-consent-allow" style={styles.primary} onPress={allow}>
          <Text style={styles.primaryText}>Allow</Text>
        </Press>
        <Press testID="ai-consent-decline" style={styles.secondary} onPress={decline}>
          <Text style={styles.secondaryText}>Not now</Text>
        </Press>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  badge: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 36, color: c.onSurface, marginTop: spacing.lg },
  lead: { fontSize: 15, lineHeight: 23, color: c.onSurfaceSecondary, marginTop: spacing.md, marginBottom: spacing.lg },
  point: { flexDirection: "row", gap: spacing.md, padding: spacing.lg, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, marginBottom: spacing.md },
  pointTitle: { fontSize: 15, fontWeight: "600", color: c.onSurface },
  pointSub: { fontSize: 14, lineHeight: 20, color: c.onSurfaceSecondary, marginTop: 2 },
  note: { fontSize: 13, color: c.muted, lineHeight: 19, marginTop: spacing.sm },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: { fontSize: 14, fontWeight: "600", color: c.brandPrimary, textDecorationLine: "underline" },
  footer: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, gap: spacing.xs, borderTopWidth: 1, borderTopColor: c.divider },
  primary: { height: 56, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "600" },
  secondary: { height: 48, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: c.onSurfaceSecondary, fontSize: 15, fontWeight: "600" },
}));
