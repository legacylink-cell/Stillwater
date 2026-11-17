import { Feather } from "@react-native-vector-icons/feather";
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { API_URL } from "@/src/api";
import { playSample, stopSample } from "@/src/audio";
import { Press } from "@/src/components/press";
import { usePrefs } from "@/src/prefs";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { voiceName, voicesFor, type VoiceId } from "@/src/voices";

// Only one sample plays at a time across every list on screen.
const resetters = new Set<() => void>();

// Guide voices (meditations) or storyteller voices (Kids), each with a short sample. Choosing one saves it.
export function VoiceList({ onSelect, kids = false }: { onSelect?: (id: VoiceId) => void; kids?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const prefs = usePrefs();
  const [playing, setPlaying] = useState<VoiceId | null>(null);
  const [loadingId, setLoadingId] = useState<VoiceId | null>(null);

  useEffect(() => {
    const reset = () => {
      setPlaying(null);
      setLoadingId(null);
    };
    resetters.add(reset);
    return () => {
      resetters.delete(reset);
      stopSample();
    };
  }, []);

  const listen = async (id: VoiceId) => {
    if (playing === id || loadingId === id) {
      stopSample();
      setPlaying(null);
      setLoadingId(null);
      return;
    }
    resetters.forEach((r) => r());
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
    <View style={{ gap: spacing.md }}>
      {voicesFor(kids).map((v, i) => {
        const selected = (kids ? prefs.kidsVoice : prefs.voice) === v.id;
        return (
          <Animated.View key={v.id} entering={FadeInDown.delay(i * 60).duration(400)}>
            <Press
              testID={`voice-option-${v.id}`}
              style={[styles.row, selected && styles.rowSelected]}
              onPress={() => {
                stopSample();
                setPlaying(null);
                if (onSelect) onSelect(v.id);
                else prefs.update(kids ? { kidsVoice: v.id } : { voice: v.id });
              }}
              accessibilityState={{ selected }}
            >
              <Feather name={selected ? "check-circle" : "circle"} size={22} color={selected ? colors.brandPrimary : colors.muted} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>
                  {v.name}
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
  );
}

// Small "Voice: Shimmer" chip that opens the picker in a bottom sheet.
export function VoiceChip({ onChange, testID = "voice-chip", kids = false }: { onChange?: (id: VoiceId) => void; testID?: string; kids?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const prefs = usePrefs();
  const [open, setOpen] = useState(false);

  const close = () => {
    stopSample();
    setOpen(false);
  };
  const choose = (id: VoiceId) => {
    close();
    if (id === (kids ? prefs.kidsVoice : prefs.voice)) return;
    prefs.update(kids ? { kidsVoice: id } : { voice: id });
    onChange?.(id);
  };

  return (
    <>
      <Press testID={testID} style={styles.chip} onPress={() => setOpen(true)} accessibilityLabel="Choose guide voice">
        <Feather name="mic" size={14} color={colors.brandPrimary} />
        <Text style={styles.chipText} testID={`${testID}-value`}>{kids ? "Storyteller" : "Voice"}: {voiceName(kids ? prefs.kidsVoice : prefs.voice)}</Text>
        <Feather name="chevron-down" size={14} color={colors.muted} />
      </Press>
      <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
        <View style={styles.backdrop}>
          <Press style={{ flex: 1 }} onPress={close} accessibilityLabel="Close voice picker" haptic={false}>
            <View />
          </Press>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]} testID="voice-sheet">
            <View style={styles.sheetTop}>
              <Text style={styles.sheetTitle}>{kids ? "Choose your storyteller" : "Choose your guide"}</Text>
              <Press testID="voice-sheet-close" style={styles.close} onPress={close} accessibilityLabel="Close">
                <Feather name="x" size={20} color={colors.onSurface} />
              </Press>
            </View>
            <Text style={styles.sheetSub}>Tap play to hear a voice, then tap it to choose.</Text>
            <ScrollView contentContainerStyle={{ paddingTop: spacing.md }}>
              <VoiceList onSelect={choose} kids={kids} />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const useStyles = makeStyles((c) => ({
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
  desc: { fontSize: 13, color: c.muted, marginTop: 2 },
  play: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center" },
  chip: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    height: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
  },
  chipText: { fontSize: 14, fontWeight: "600", color: c.onSurfaceSecondary },
  backdrop: { flex: 1, backgroundColor: "rgba(20,20,18,0.45)" },
  sheet: { maxHeight: "80%", backgroundColor: c.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingHorizontal: spacing.xl, paddingTop: spacing.lg },
  sheetTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sheetTitle: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface },
  sheetSub: { fontSize: 13, color: c.muted, marginTop: spacing.xs },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
}));
