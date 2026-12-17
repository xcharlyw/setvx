import "../global.css";

import { Stack, usePathname } from "expo-router";
import * as ScreenOrientation from "expo-screen-orientation";
import { useEffect } from "react";
import { StatusBar } from "expo-status-bar";

import { startCalendarSync } from "@/lib/calendarSync";
import { startPhoneAlerts } from "@/lib/phoneAlerts";
import { startWatchSync } from "@/lib/watchSync";
import { colors } from "@/theme/colors";

export default function RootLayout() {
  const pathname = usePathname();
  // WatchConnectivity: status, confirmations and live changes from the watch.
  useEffect(() => {
    startWatchSync();
    startCalendarSync();
    startPhoneAlerts();
  }, []);
  // Setup screens are portrait; the timer screen locks itself to landscape.
  useEffect(() => {
    if (!pathname.startsWith("/timer")) {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    }
  }, [pathname]);

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.base },
          headerTintColor: colors.accent,
          headerTitleStyle: { color: colors.fg },
          contentStyle: { backgroundColor: colors.base },
        }}
      >
        <Stack.Screen name="index" options={{ title: "SetVX" }} />
        <Stack.Screen name="timer" options={{ headerShown: false, animation: "fade" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="credits" options={{ title: "Credits" }} />
        <Stack.Screen name="privacy" options={{ title: "Privacy" }} />
        <Stack.Screen name="support" options={{ title: "Support" }} />
        <Stack.Screen name="library" options={{ title: "Library" }} />
        <Stack.Screen name="import" options={{ title: "Rekordbox import" }} />
        <Stack.Screen name="calendar" options={{ title: "Calendar sync" }} />
        <Stack.Screen name="gig/[id]" options={{ title: "Gig" }} />
        <Stack.Screen name="track/[id]" options={{ title: "Track" }} />
        <Stack.Screen name="playlist/[id]" options={{ title: "Playlist" }} />
        <Stack.Screen name="prep/[id]" options={{ title: "Prep" }} />
        <Stack.Screen name="mixer" options={{ title: "Mixer" }} />
      </Stack>
    </>
  );
}
