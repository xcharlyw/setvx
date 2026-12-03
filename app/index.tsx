import Constants from "expo-constants";
import { ScrollView, Text, View } from "react-native";

import { SEGMENT_FONT } from "@/theme/colors";

/**
 * Step 2 placeholder: proves the dev build launches, the dark theme and the
 * lime accent render, and the natively embedded DSEG7 font is available.
 * Replaced by the gig list in step 4.
 */
export default function HomeScreen() {
  const version = Constants.expoConfig?.version ?? "?";
  const build = Constants.nativeBuildVersion ?? "?";

  return (
    <ScrollView className="flex-1 bg-base" contentContainerClassName="p-5 gap-4">
      <Text className="text-3xl font-bold text-fg">
        Set<Text className="text-accent">VX</Text>
      </Text>
      <Text className="text-base text-muted">DJ set timer for iPhone and Apple Watch.</Text>

      <View className="rounded-2xl border border-line bg-black p-5 items-center">
        {/* Unlit "88:88" segments behind the lit digits, same as the watch. */}
        <View>
          <Text style={{ fontFamily: SEGMENT_FONT, fontSize: 64, color: "#2a3305" }}>88:88</Text>
          <Text
            style={{ fontFamily: SEGMENT_FONT, fontSize: 64, color: "#d4ff1a", position: "absolute" }}
          >
            12:34
          </Text>
        </View>
        <Text className="mt-3 text-sm text-muted text-center">
          Font check: the digits above must look like a 7-segment display. Plain digits mean DSEG7
          did not load.
        </Text>
      </View>

      <View className="rounded-2xl bg-surface p-4 gap-1">
        <Text className="text-fg font-semibold">Build</Text>
        <Text className="text-muted">
          Version {version} ({build})
        </Text>
        <Text className="text-muted">Gigs, import and Watch sync arrive in later steps.</Text>
      </View>
    </ScrollView>
  );
}
