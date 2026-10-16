import { Feather } from "@react-native-vector-icons/feather";
import { useEffect } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { useTheme } from "@/src/theme";

// Decorative animated sky for the Kids area: drifting clouds, twinkling stars, a bobbing moon.
function Cloud({ top, scale, duration, delay }: { top: number; scale: number; duration: number; delay: number }) {
  const { width } = useWindowDimensions();
  const x = useSharedValue(-140 * scale);
  useEffect(() => {
    x.value = withDelay(delay, withRepeat(withTiming(width + 40, { duration, easing: Easing.linear }), -1, false));
  }, [x, width, duration, delay]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { scale }] }));
  return (
    <Animated.View style={[styles.cloud, { top }, style]}>
      <View style={[styles.puff, { width: 44, height: 44, left: 0, top: 14 }]} />
      <View style={[styles.puff, { width: 60, height: 60, left: 26, top: 0 }]} />
      <View style={[styles.puff, { width: 46, height: 46, left: 66, top: 12 }]} />
      <View style={[styles.base]} />
    </Animated.View>
  );
}

function Star({ left, top, size, delay }: { left: number; top: number; size: number; delay: number }) {
  const { colors } = useTheme();
  const o = useSharedValue(0.35);
  useEffect(() => {
    o.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 900 }), withTiming(0.35, { duration: 900 })), -1, false));
  }, [o, delay]);
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: 0.8 + o.value * 0.3 }] }));
  return (
    <Animated.View style={[{ position: "absolute", left, top }, style]}>
      <Feather name="star" size={size} color={colors.kidsSun} />
    </Animated.View>
  );
}

export function KidsSky({ moon = true }: { moon?: boolean }) {
  const { colors } = useTheme();
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withRepeat(withTiming(-8, { duration: 2400, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [y]);
  const moonStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Cloud top={18} scale={0.9} duration={38000} delay={0} />
      <Cloud top={96} scale={0.6} duration={52000} delay={9000} />
      <Star left={36} top={64} size={14} delay={0} />
      <Star left={150} top={30} size={10} delay={500} />
      <Star left={240} top={88} size={12} delay={1100} />
      <Star left={90} top={130} size={9} delay={700} />
      {moon ? (
        <Animated.View style={[styles.moon, { backgroundColor: colors.kidsSun }, moonStyle]}>
          <View style={[styles.moonBite, { backgroundColor: colors.kidsSky }]} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cloud: { position: "absolute", left: 0, width: 112, height: 60, opacity: 0.85 },
  puff: { position: "absolute", borderRadius: 40, backgroundColor: "#FFFFFF" },
  base: { position: "absolute", left: 10, right: 0, bottom: 0, height: 30, borderRadius: 16, backgroundColor: "#FFFFFF" },
  moon: { position: "absolute", right: 28, top: 34, width: 64, height: 64, borderRadius: 32, overflow: "hidden" },
  moonBite: { position: "absolute", width: 56, height: 56, borderRadius: 28, left: 22, top: -10 },
});
