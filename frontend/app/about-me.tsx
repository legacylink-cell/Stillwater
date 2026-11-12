import { Feather } from "@react-native-vector-icons/feather";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, type AboutMe } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Press } from "@/src/components/press";
import { loadReminders, scheduleReminders } from "@/src/reminders";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const REASONS: [AboutMe["reasons"][number], string][] = [
  ["stress", "Less stress"], ["sleep", "Better sleep"], ["parenting", "Calmer parenting"],
  ["focus", "Focus"], ["connection", "Feeling connected"], ["grief", "Moving through grief"],
];
const ROLES = ["Parent", "Partner", "Caregiver", "Student", "Working professional", "Just me"];
const STYLES: [NonNullable<AboutMe["style"]>, string, string][] = [
  ["gentle", "Gentle", "Soft and nurturing"], ["direct", "Direct", "Clear and simple"],
  ["spiritual", "Spiritual", "Soulful and expansive"], ["practical", "Practical", "Grounded, real-life tools"],
];
const EMPTY: AboutMe = { reasons: [], role: null, weighs: null, whole: null, style: null, kids: [] };
const STEPS = 6;
// Roles are stored as one comma-separated string ("Parent, Student"), custom words last.
const splitRoles = (r: string | null) => (r ?? "").split(",").map((x) => x.trim()).filter(Boolean);

export default function AboutMeScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useAuth();
  const current = useQuery({ queryKey: ["about"], queryFn: () => api<AboutMe>("/me/about") });
  const [a, setA] = useState<AboutMe>(EMPTY);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [customRole, setCustomRole] = useState("");
  useEffect(() => {
    if (!current.data) return;
    const all = splitRoles(current.data.role);
    setA({ ...EMPTY, ...current.data, role: all.filter((x) => ROLES.includes(x)).join(", ") || null });
    setCustomRole(all.filter((x) => !ROLES.includes(x)).join(", "));
  }, [current.data]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const kids = a.kids.filter((k) => k.name.trim()).map((k) => ({ name: k.name.trim(), age: Math.min(18, Math.max(0, k.age || 0)) }));
      const role = [...splitRoles(a.role).filter((x) => ROLES.includes(x)), customRole.trim()].filter(Boolean).join(", ") || null;
      const body = { ...a, kids, role, weighs: a.weighs?.trim() || null, whole: a.whole?.trim() || null };
      await api("/me/about", { method: "PUT", body });
      qc.setQueryData(["about"], body);
      loadReminders().then((r) => scheduleReminders(r, { ...body, name: user?.name })).catch(() => {});
      if (router.canGoBack()) router.back();
      else router.replace("/profile");
    } catch (e: any) {
      setError(e?.message ?? "Couldn't save. Please try again.");
      setSaving(false);
    }
  };

  const next = () => (step < STEPS - 1 ? setStep(step + 1) : save());
  const toggleReason = (r: AboutMe["reasons"][number]) =>
    setA((x) => ({ ...x, reasons: x.reasons.includes(r) ? x.reasons.filter((y) => y !== r) : [...x.reasons, r] }));

  const Chip = ({ on, label, onPress, id }: { on: boolean; label: string; onPress: () => void; id: string }) => (
    <Press testID={id} style={[styles.chip, on && styles.chipOn]} onPress={onPress} accessibilityState={{ selected: on }}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Press>
  );

  const body = (() => {
    switch (step) {
      case 0:
        return (
          <>
            <Text style={styles.q}>What brings you to Stillwater?</Text>
            <Text style={styles.hint}>Choose any that fit.</Text>
            <View style={styles.chips}>
              {REASONS.map(([id, label]) => <Chip key={id} id={`about-reason-${id}`} on={a.reasons.includes(id)} label={label} onPress={() => toggleReason(id)} />)}
            </View>
          </>
        );
      case 1:
        return (
          <>
            <Text style={styles.q}>Who are you in your days?</Text>
            <Text style={styles.hint}>Choose all that fit, or add your own.</Text>
            <View style={styles.chips}>
              {ROLES.map((r) => {
                const picked = splitRoles(a.role);
                const on = picked.includes(r);
                return (
                  <Chip
                    key={r}
                    id={`about-role-${r.toLowerCase().replace(/\s/g, "-")}`}
                    on={on}
                    label={r}
                    onPress={() => setA({ ...a, role: (on ? picked.filter((x) => x !== r) : [...picked, r]).join(", ") || null })}
                  />
                );
              })}
            </View>
            <TextInput
              testID="about-role-input"
              style={styles.input}
              placeholder="Or in your words…"
              placeholderTextColor={colors.muted}
              value={customRole}
              onChangeText={setCustomRole}
              maxLength={80}
            />
          </>
        );
      case 2:
        return (
          <>
            <Text style={styles.q}>{"What's been weighing on you lately?"}</Text>
            <Text style={styles.hint}>{"Only what you're comfortable sharing."}</Text>
            <TextInput testID="about-weighs-input" style={[styles.input, styles.multi]} multiline placeholder="Work pressure, a hard season at home…" placeholderTextColor={colors.muted} value={a.weighs ?? ""} onChangeText={(t) => setA({ ...a, weighs: t })} maxLength={300} />
          </>
        );
      case 3:
        return (
          <>
            <Text style={styles.q}>What helps you feel whole?</Text>
            <Text style={styles.hint}>A place, a person, a feeling.</Text>
            <TextInput testID="about-whole-input" style={[styles.input, styles.multi]} multiline placeholder="The sea, my morning coffee, my kids laughing…" placeholderTextColor={colors.muted} value={a.whole ?? ""} onChangeText={(t) => setA({ ...a, whole: t })} maxLength={300} />
          </>
        );
      case 4:
        return (
          <>
            <Text style={styles.q}>How should your guide speak to you?</Text>
            <View style={{ gap: spacing.sm, marginTop: spacing.lg }}>
              {STYLES.map(([id, label, sub]) => (
                <Press key={id} testID={`about-style-${id}`} style={[styles.styleRow, a.style === id && styles.chipOn]} onPress={() => setA({ ...a, style: id })}>
                  <Text style={[styles.styleLabel, a.style === id && styles.chipTextOn]}>{label}</Text>
                  <Text style={[styles.styleSub, a.style === id && styles.chipTextOn]}>{sub}</Text>
                </Press>
              ))}
            </View>
          </>
        );
      default:
        return (
          <>
            <Text style={styles.q}>Any little ones at home?</Text>
            <Text style={styles.hint}>First names and ages help shape bedtime stories. Skip if not.</Text>
            {a.kids.map((k, i) => (
              <View key={i} style={styles.kidRow}>
                <TextInput testID={`about-kid-name-${i}`} style={[styles.input, { flex: 1, marginTop: 0 }]} placeholder="Name" placeholderTextColor={colors.muted} value={k.name} maxLength={30}
                  onChangeText={(t) => setA({ ...a, kids: a.kids.map((x, j) => (j === i ? { ...x, name: t } : x)) })} />
                <TextInput testID={`about-kid-age-${i}`} style={[styles.input, { width: 72, marginTop: 0 }]} placeholder="Age" placeholderTextColor={colors.muted} keyboardType="number-pad" maxLength={2} value={k.age ? String(k.age) : ""}
                  onChangeText={(t) => setA({ ...a, kids: a.kids.map((x, j) => (j === i ? { ...x, age: parseInt(t, 10) || 0 } : x)) })} />
                <Press testID={`about-kid-remove-${i}`} style={styles.iconBtn} onPress={() => setA({ ...a, kids: a.kids.filter((_, j) => j !== i) })} accessibilityLabel="Remove">
                  <Feather name="x" size={18} color={colors.muted} />
                </Press>
              </View>
            ))}
            {a.kids.length < 6 ? (
              <Press testID="about-kid-add" style={styles.addKid} onPress={() => setA({ ...a, kids: [...a.kids, { name: "", age: 0 }] })}>
                <Feather name="plus" size={16} color={colors.brandPrimary} />
                <Text style={styles.addKidText}>Add a child</Text>
              </Press>
            ) : null}
          </>
        );
    }
  })();

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm }]} testID="about-me-screen">
      <View style={styles.top}>
        <Press testID="about-back" style={styles.iconBtn} onPress={() => (step ? setStep(step - 1) : router.back())} accessibilityLabel="Back">
          <Feather name={step ? "arrow-left" : "x"} size={22} color={colors.onSurface} />
        </Press>
        <View style={styles.dots}>
          {Array.from({ length: STEPS }).map((_, i) => <View key={i} style={[styles.dot, i <= step && styles.dotOn]} />)}
        </View>
        <Press testID="about-skip" style={styles.skip} onPress={() => router.back()}>
          <Text style={styles.skipText}>Skip</Text>
        </Press>
      </View>
      {current.isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.brandPrimary} />
      ) : (
        <KeyboardAwareScrollView bottomOffset={96} contentContainerStyle={{ padding: spacing.xl }} keyboardShouldPersistTaps="handled">
          {step === 0 ? <Text style={styles.intro}>A few gentle questions so your meditations feel written for you. Change them anytime in Profile.</Text> : null}
          <Animated.View key={step} entering={FadeIn.duration(300)}>{body}</Animated.View>
          {error ? <Text style={styles.err} testID="about-error">{error}</Text> : null}
        </KeyboardAwareScrollView>
      )}
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}>
        <Press testID="about-next" style={styles.primary} onPress={next} disabled={saving}>
          {saving ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.primaryText}>{step < STEPS - 1 ? "Continue" : "Save"}</Text>}
        </Press>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dots: { flexDirection: "row", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.border },
  dotOn: { backgroundColor: c.brandPrimary },
  skip: { height: 44, paddingHorizontal: spacing.md, justifyContent: "center" },
  skipText: { fontSize: 15, fontWeight: "600", color: c.muted },
  intro: { fontSize: 14, lineHeight: 20, color: c.muted, marginBottom: spacing.lg },
  q: { fontFamily: fonts.display, fontSize: 28, lineHeight: 36, color: c.onSurface },
  hint: { fontSize: 14, color: c.muted, marginTop: spacing.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.lg },
  chip: { minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, justifyContent: "center" },
  chipOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontSize: 15, color: c.onSurface, fontWeight: "500" },
  chipTextOn: { color: c.onBrandPrimary },
  input: { minHeight: 52, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, paddingHorizontal: spacing.lg, fontSize: 16, color: c.onSurface, marginTop: spacing.lg },
  multi: { minHeight: 120, paddingTop: spacing.md, textAlignVertical: "top" },
  styleRow: { padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  styleLabel: { fontSize: 16, fontWeight: "600", color: c.onSurface },
  styleSub: { fontSize: 13, color: c.muted, marginTop: 2 },
  kidRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.md },
  addKid: { flexDirection: "row", alignItems: "center", gap: spacing.xs, height: 48, marginTop: spacing.md },
  addKidText: { fontSize: 15, fontWeight: "600", color: c.brandPrimary },
  err: { color: c.error, marginTop: spacing.md },
  footer: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: c.divider },
  primary: { height: 56, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "600" },
}));
