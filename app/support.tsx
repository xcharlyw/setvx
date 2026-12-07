import { Link } from "expo-router";
import { Linking, Pressable, ScrollView, Text } from "react-native";

import { SUPPORT_EMAIL, SUPPORT_URL } from "@/lib/links";

const FAQ: { q: string; a: string }[] = [
  {
    q: "The gig does not show up on my Apple Watch.",
    a: "Open SetVX on the iPhone once (gigs are sent when the app opens or when something changes). Check that SetVX is installed on the Watch (Watch app on the iPhone › Available Apps) and that the Watch is paired and nearby. After the first sync the Watch works without the iPhone.",
  },
  {
    q: "I did not feel or hear an alert.",
    a: "Alerts are local notifications. Check Settings › Notifications › SetVX (and on the Watch app › Notifications). A Focus mode (Do Not Disturb, Sleep…) silences them unless SetVX is on that Focus's allowed apps. In SetVX, Settings › Test alerts plays both patterns.",
  },
  {
    q: "My calendar events do not become gigs.",
    a: "Calendar sync › allow calendar access, choose the calendar and, if you use a personal calendar, a word like BOOKING in “Only events containing”. All-day events are skipped. iOS does not let apps watch the calendar while they are closed, so open SetVX once after changing an event.",
  },
  {
    q: "Rekordbox import fails.",
    a: "Use File › Export Collection in xml format (all playlists) or right-click a playlist › Export a playlist to a file (.txt). Then Library › Import, or tap the file in Files and choose “Open in SetVX”. To try the app without a Rekordbox file: Library › “Try it with a demo playlist”.",
  },
  {
    q: "Does SetVX collect my data?",
    a: "No. There is no account, no server and no tracking; everything stays on your iPhone and your own Apple Watch.",
  },
  { q: "Is SetVX open source?", a: "Yes, under the MIT license: github.com/xcharlyw/setvx" },
];

export default function SupportScreen() {
  return (
    <ScrollView className="flex-1 bg-base" contentContainerClassName="p-5 gap-3 pb-12">
      <Text className="text-lg font-bold text-fg">Support</Text>
      <Text className="text-fg">
        SetVX is a free DJ set timer for iPhone and Apple Watch, made by SoulVX. Questions or problems: write to{" "}
        {SUPPORT_EMAIL} with your iPhone and Watch model, the iOS / watchOS versions and what you expected. SetVX collects no data, so screenshots help.
      </Text>
      <Pressable onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} accessibilityRole="link">
        <Text className="text-accent">E-mail · {SUPPORT_EMAIL}</Text>
      </Pressable>
      <Pressable onPress={() => Linking.openURL("https://github.com/xcharlyw/setvx/issues")} accessibilityRole="link">
        <Text className="text-accent">GitHub issues</Text>
      </Pressable>
      {FAQ.map((f) => (
        <Text key={f.q} className="text-fg">
          <Text className="font-bold">{f.q}</Text>
          {"\n"}
          {f.a}
        </Text>
      ))}
      <Link href="/privacy" asChild>
        <Pressable accessibilityRole="link">
          <Text className="text-accent">Privacy policy ›</Text>
        </Pressable>
      </Link>
      <Pressable onPress={() => Linking.openURL(SUPPORT_URL)} accessibilityRole="link">
        <Text className="text-muted">Online version (English / Deutsch): {SUPPORT_URL}</Text>
      </Pressable>
    </ScrollView>
  );
}
