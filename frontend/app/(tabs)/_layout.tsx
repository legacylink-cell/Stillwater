import { Feather } from "@react-native-vector-icons/feather";
import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { Platform } from "react-native";

import { usesNativeTabs } from "@/src/navigation";
import { useTheme } from "@/src/theme";

export default function TabsLayout() {
  const { colors } = useTheme();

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
        <NativeTabs.Trigger name="journey">
          <NativeTabs.Trigger.Icon sf="leaf.fill" />
          <NativeTabs.Trigger.Label>Journey</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="profile">
          <NativeTabs.Trigger.Icon sf="person.fill" />
          <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    );
  }

  const icon = (name: string) =>
    function TabIcon({ color }: { color: string }) {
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
      <Tabs.Screen name="journey" options={{ title: "Journey", tabBarIcon: icon("activity"), tabBarButtonTestID: "tab-journey" }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: icon("user"), tabBarButtonTestID: "tab-profile" }} />
    </Tabs>
  );
}
