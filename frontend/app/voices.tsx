import { Feather } from "@react-native-vector-icons/feather";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { API_URL } from "@/src/api";
import { playSample, stopSample } from "@/src/audio";
import { Press } from "@/src/components/press";
import { usePrefs } from "@/src/prefs";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { VOICES, type VoiceId } from "@/src/voices";

export default function Voices() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const prefs = usePrefs();
  const [playing, setPlaying] = useState<VoiceId | null>(null);
  const [loadingId, setLoadingId] = useState<VoiceId | null>(null);

  useEffect(() => () => stopSample(), []);

  const listen = async (id: VoiceId) => {
    if (playing === id || loadingId === id) {
      stopSample();
      setPlaying(null);
      setLoadingId(null);
      return;
    }
    setPlaying(null);
    setLoadingId(id);
    try {
      const p = await playSample(`${API_URL}/voices/${id}/sample.mp3`);
      const sub = p.addListener("playbackStatusUpdate", (s) => {
        if (s.playing) {
          setLoadingId((l) => (l === id ? null : l));
          setPlaying(id);
        }
        if (s.didJustFinish) {
          setPlaying((cur) => (cur === id ? null : cur));
          sub.remove();
        }
      });
    } catch (e) {
      console.warn("[voices] sample failed", e);
      setLoadingId(null);
    }
  };

  return (
    <View style={styles.root} testID="voices-screen">
      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        <Press testID="voices-back-button" style={styles.iconBtn} onPress={() => router.back()} accessibilityLabel="Back">
          <Feather name="arrow-left" size={22} color={colors.onSurface} />
        </Press>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: insets.bottom + spacing.xl }}>
        <Text style={styles.title}>Your guide</Text>
        <Text style={styles.sub}>Tap play to hear each voice. Your choice is used for every meditation and story.</Text>

        <View style={{ gap: spacing.md, marginTop: spacing.xl }}>
          {VOICES.map((v, i) => {
            const selected = prefs.voice === v.id;
            return (
              <Animated.View key={v.id} entering={FadeInDown.delay(i * 60).duration(400)}>
                <Press
                  testID={`voice-option-${v.id}`}
                  style={[styles.row, selected && styles.rowSelected]}
                  onPress={() => prefs.update({ voice: v.id })}
                  accessibilityState={{ selected }}
                >
                  <Feather name={selected ? "check-circle" : "circle"} size={22} color={selected ? colors.brandPrimary : colors.muted} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>
                      {v.name} <Text style={styles.gender}>· {v.gender}</Text>
                    </Text>
                    <Text style={styles.desc}>{v.desc}</Text>
                  </View>
                  <Press
                    testID={`voice-sample-${v.id}`}
                    style={[styles.play, playing === v.id && { backgroundColor: colors.brandPrimary }]}
                    onPress={() => listen(v.id)}
                    accessibilityLabel={`Hear ${v.name}`}
                  >
                    {loadingId === v.id ? (
                      <ActivityIndicator size="small" color={colors.brandPrimary} />
                    ) : (
                      <Feather name={playing === v.id ? "pause" : "play"} size={18} color={playing === v.id ? colors.onBrandPrimary : colors.onSurface} />
                    )}
                  </Press>
                </Press>
              </Animated.View>
            );
          })}
        </View>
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
  sub: { fontSize: 14, color: c.muted, marginTop: spacing.sm, lineHeight: 20 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 72,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
  },
  rowSelected: { borderColor: c.brandPrimary, backgroundColor: c.surfaceTertiary },
  name: { fontSize: 16, fontWeight: "600", color: c.onSurface },
  gender: { fontSize: 13, fontWeight: "400", color: c.muted },
  desc: { fontSize: 13, color: c.muted, marginTop: 2 },
  play: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center" },
  note: { fontSize: 12, color: c.muted, marginTop: spacing.xl, textAlign: "center" },
}));
