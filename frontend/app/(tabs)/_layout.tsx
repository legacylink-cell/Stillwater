import { Feather } from "@react-native-vector-icons/feather";
import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import * as QuickActions from "expo-quick-actions";
import { useQuickActionRouting } from "expo-quick-actions/router";
import { useEffect } from "react";
import { Platform, type ColorValue } from "react-native";

import { usesNativeTabs } from "@/src/navigation";
import { useTheme } from "@/src/theme";

export default function TabsLayout() {
  const { colors } = useTheme();

  // Press and hold the app icon → "Calm now" opens the 90-second meltdown guide.
  useQuickActionRouting();
  useEffect(() => {
    if (Platform.OS === "web") return;
    QuickActions.setItems([
      {
        id: "calm-now",
        title: "Calm now",
        subtitle: "90-second meltdown guide",
        icon: Platform.OS === "ios" ? "symbol:wind" : undefined,
        params: { href: "/calm-now" },
      },
      {
        id: "breathe",
        title: "Breathe",
        subtitle: "A minute of slow breathing",
        icon: Platform.OS === "ios" ? "symbol:circle.dotted" : undefined,
        params: { href: "/breathe" },
      },
    ]).catch(() => {});
  }, []);

  if (usesNativeTabs) {
    return (
      <NativeTabs tintColor={colors.brandPrimary}>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Icon sf="sun.max.fill" />
          <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="breathe">
          <NativeTabs.Trigger.Icon sf="wind" />
          <NativeTabs.Trigger.Label>Breathe</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="sounds">
          <NativeTabs.Trigger.Icon sf="waveform" />
          <NativeTabs.Trigger.Label>Sounds</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="kids">
          <NativeTabs.Trigger.Icon sf="star.fill" />
          <NativeTabs.Trigger.Label>Kids</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="journey">
          <NativeTabs.Trigger.Icon sf="leaf.fill" />
          <NativeTabs.Trigger.Label>Journey</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    );
  }

  const icon = (name: string) =>
    function TabIcon({ color }: { color: ColorValue }) {
      return <Feather name={name as any} size={22} color={color} />;
    };

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.onSurface,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          ...(Platform.OS === "web" ? { height: 64 } : {}),
        },
        tabBarItemStyle: { alignSelf: "center" },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Today", tabBarIcon: icon("sun"), tabBarButtonTestID: "tab-today" }} />
      <Tabs.Screen name="breathe" options={{ title: "Breathe", tabBarIcon: icon("wind"), tabBarButtonTestID: "tab-breathe" }} />
      <Tabs.Screen name="sounds" options={{ title: "Sounds", tabBarIcon: icon("headphones"), tabBarButtonTestID: "tab-sounds" }} />
      <Tabs.Screen name="kids" options={{ title: "Kids", tabBarIcon: icon("star"), tabBarButtonTestID: "tab-kids" }} />
      <Tabs.Screen name="journey" options={{ title: "Journey", tabBarIcon: icon("activity"), tabBarButtonTestID: "tab-journey" }} />
    </Tabs>
  );
}
