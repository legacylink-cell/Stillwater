import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import * as Notifications from "expo-notifications";
import { Stack, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ActivityIndicator, LogBox, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";

import { AiConsentProvider } from "@/src/ai-consent";
import { api, type AboutMe } from "@/src/api";
import { AuthProvider, useAuth } from "@/src/auth";
import { loadReminders, remindersSupported, scheduleReminders } from "@/src/reminders";
import { ErrorBoundary } from "@/src/components/error-boundary";
import { LockScreen } from "@/src/components/lock-screen";
import { queryClient } from "@/src/query-client";
import { PrefsProvider } from "@/src/prefs";
import { initializeRevenueCat, SubscriptionProvider } from "@/src/revenuecat";
import { useTheme } from "@/src/theme";

LogBox.ignoreAllLogs(true);

try {
  initializeRevenueCat();
} catch (err) {
  console.warn("RevenueCat unavailable:", err);
}

function RootNav() {
  const { user, loading, locked, guest } = useAuth();
  const { colors } = useTheme();
  const router = useRouter();

  // Refresh the 7-day reminder window on open, and open the right screen when a reminder is tapped.
  useEffect(() => {
    if (!user || !remindersSupported) return;
    loadReminders()
      .then(async (r) => {
        const about = await api<AboutMe>("/me/about").catch(() => null);
        await scheduleReminders(r, about?.reasons ?? []);
      })
      .catch(() => {});
    const go = (resp: Notifications.NotificationResponse | null) => {
      const url = resp?.notification.request.content.data?.url;
      if (typeof url === "string" && url !== "/") router.push(url as Href);
    };
    Notifications.getLastNotificationResponseAsync().then(go).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(go);
    return () => sub.remove();
  }, [user, router]);

  if (loading) {
    return (
      <View testID="app-loading" style={[styles.root, styles.center, { backgroundColor: colors.surface }]}>
        <ActivityIndicator color={colors.brandPrimary} />
      </View>
    );
  }
  if (locked) return <LockScreen />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface } }}>
      <Stack.Protected guard={!!user || guest}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="session" options={{ presentation: "fullScreenModal", gestureEnabled: false }} />
        <Stack.Screen name="calm-now" options={{ presentation: "fullScreenModal" }} />
      </Stack.Protected>
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="about-me" options={{ presentation: "modal" }} />
        <Stack.Screen name="checkin" options={{ presentation: "modal" }} />
        <Stack.Screen name="generate" options={{ presentation: "modal" }} />
        <Stack.Screen name="ai-consent" options={{ presentation: "modal" }} />
        <Stack.Screen name="profile" />
        <Stack.Screen name="paywall" options={{ presentation: "modal" }} />
        <Stack.Screen name="kids-breathing" options={{ presentation: "fullScreenModal", gestureEnabled: false }} />
        <Stack.Screen name="voices" />
      </Stack.Protected>
      <Stack.Protected guard={!user && !guest}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  // Kids font loads in the background; text falls back to the system font until ready.
  useFonts({ Fredoka: require("../assets/fonts/Fredoka-SemiBold.ttf") });
  return (
    <GestureHandlerRootView style={styles.root}>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <KeyboardProvider>
            <AuthProvider>
              <SubscriptionProvider>
                <PrefsProvider>
                  <AiConsentProvider>
                    <StatusBar style="dark" />
                    <RootNav />
                  </AiConsentProvider>
                </PrefsProvider>
              </SubscriptionProvider>
            </AuthProvider>
          </KeyboardProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
});
