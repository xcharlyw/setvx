import { ScrollView, Text } from "react-native";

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
        Deleting the app deletes all of its data. Questions: support@soulvx.app.
      </Text>
    </ScrollView>
  );
}
