import { Linking, Pressable, ScrollView, Text } from "react-native";

import { PRIVACY_URL, SUPPORT_EMAIL, SUPPORT_URL } from "@/lib/links";

export default function PrivacyScreen() {
  return (
    <ScrollView className="flex-1 bg-base" contentContainerClassName="p-5 gap-3 pb-12">
      <Text className="text-lg font-bold text-fg">Privacy policy</Text>
      <Text className="text-fg">
        SetVX collects no personal data. There is no account, no server, no analytics, no advertising and no
        tracking.
      </Text>
      <Text className="text-fg">
        Your gigs, track library, imported Rekordbox data and settings are stored only on your iPhone. The app sends
        the selected gig, its planned tracks and your timer settings only to your own paired Apple Watch, directly
        over Apple’s WatchConnectivity. Nothing is sent to SoulVX or to anyone else.
      </Text>
      <Text className="text-fg">
        A Rekordbox file you open is read on this iPhone. Only title, artist, BPM, key, length and playlist order are
        kept; the file itself is never uploaded, and the copy iOS hands to the app is deleted after reading.
      </Text>
      <Text className="text-fg">
        Audio files you add to the phone mixer are copied into SetVX’s own storage on this iPhone and played there. They are never
        uploaded and are deleted with the app.
      </Text>
      <Text className="text-fg">
        Calendar (optional, only if you allow it): SetVX reads events from the calendars you choose, on this iPhone, to
        keep your gigs in step. It never creates, changes or deletes an event and sends nothing anywhere.
      </Text>
      <Text className="text-fg">
        Timer alerts are local notifications on your Apple Watch and iPhone. No push notifications, no server.
      </Text>
      <Text className="text-fg">
        Deleting the app deletes all of its data. Questions: {SUPPORT_EMAIL}.
      </Text>
      <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} accessibilityRole="link">
        <Text className="text-accent">Online version (English / Deutsch): {PRIVACY_URL}</Text>
      </Pressable>
      <Pressable onPress={() => Linking.openURL(SUPPORT_URL)} accessibilityRole="link">
        <Text className="text-accent">Support: {SUPPORT_URL}</Text>
      </Pressable>
    </ScrollView>
  );
}
