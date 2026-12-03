import * as Application from "expo-application";
import { Link } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";

import { TimerPreview } from "@/components/TimerPreview";
import { useTimerColor } from "@/lib/settings";

export default function HomeScreen() {
  const [hex] = useTimerColor();
  const version = Application.nativeApplicationVersion ?? "?";
  const build = Application.nativeBuildVersion ?? "?";

  return (
    <ScrollView className="flex-1 bg-base" contentContainerClassName="p-5 gap-5 pb-12">
      <View className="gap-1">
        <Text className="text-3xl font-bold text-fg">
          Set<Text className="text-accent">VX</Text>
        </Text>
        <Text className="text-base text-muted">DJ set timer for iPhone and Apple Watch.</Text>
      </View>

      <Link href="/timer" asChild>
        <Pressable accessibilityRole="button" className="gap-3 rounded-2xl border border-line bg-black p-4">
          <TimerPreview hex={hex} />
          <View className="flex-row items-center justify-between">
            <Text className="text-lg font-bold text-fg">iPhone timer</Text>
            <Text className="font-bold text-accent">Open ›</Text>
          </View>
          <Text className="text-sm text-muted">Full-screen landscape, either way round. Long-press to exit.</Text>
        </Pressable>
      </Link>

      <Link href="/settings" asChild>
        <Pressable accessibilityRole="button" className="flex-row items-center justify-between rounded-2xl bg-surface p-4">
          <Text className="text-fg">Settings</Text>
          <Text className="text-muted">›</Text>
        </Pressable>
      </Link>

      <Text className="text-sm text-muted">Gigs, Rekordbox import and Watch sync arrive in the next steps.</Text>
      <Text className="text-xs text-muted">
        Version {version} ({build})
      </Text>
    </ScrollView>
  );
}
