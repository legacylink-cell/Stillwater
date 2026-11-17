import { Feather } from "@react-native-vector-icons/feather";
import { useRouter } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Press } from "@/src/components/press";
import { VoiceList } from "@/src/components/voice-picker";
import { fonts, makeStyles, spacing, useTheme } from "@/src/theme";

export default function Voices() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  return (
    <View style={styles.root} testID="voices-screen">
      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        <Press testID="voices-back-button" style={styles.iconBtn} onPress={() => router.back()} accessibilityLabel="Back">
          <Feather name="arrow-left" size={22} color={colors.onSurface} />
        </Press>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: insets.bottom + spacing.xl }}>
        <Text style={styles.title}>Your voices</Text>
        <Text style={styles.sub}>Tap play to hear each voice. Pick one guide for your meditations and one storyteller for Kids stories.</Text>

        <Text style={styles.section}>Meditation guide</Text>
        <VoiceList />
        <Text style={styles.section}>Kids storyteller</Text>
        <VoiceList kids />
        <Text style={styles.note}>The first listen of each voice takes a few seconds to prepare.</Text>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  top: { paddingHorizontal: spacing.md },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.display, fontSize: 30, color: c.onSurface },
  section: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface, marginTop: spacing.xl, marginBottom: spacing.md },
  sub: { fontSize: 14, color: c.muted, marginTop: spacing.sm, lineHeight: 20 },
  note: { fontSize: 12, color: c.muted, marginTop: spacing.xl, textAlign: "center" },
}));
