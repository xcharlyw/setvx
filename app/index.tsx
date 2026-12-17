import * as Application from "expo-application";
import { Link, router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { TimerPreview } from "@/components/TimerPreview";
import { Button, Card, Divider, Row, SectionTitle } from "@/components/ui";
import { summarizeGigTime } from "@/domain/time";
import { useDbQuery } from "@/db/db";
import { countTracks, listGigs, listPlaylists, type Gig } from "@/db/repo";
import { deviceZone as getDeviceZone } from "@/lib/deviceZone";
import { useTimerColor } from "@/lib/settings";
import { useWatchSync } from "@/lib/watchSync";

function GigRow({ gig, deviceZone, onWatch }: { gig: Gig; deviceZone: string; onWatch: boolean }) {
  const s = summarizeGigTime(gig.startUtcMs, gig.lengthMin, deviceZone, deviceZone);
  const details = [
    s.venue,
    s.night,
    [gig.calKey ? "📅" : null, gig.planCount ? `${gig.planCount} tracks planned` : null, onWatch ? "on the Watch ⌚" : null].filter(Boolean).join(" · ") || null,
  ]
    .filter(Boolean)
    .join("\n");
  return <Row title={gig.club} detail={details} right="›" onPress={() => router.push(`/gig/${gig.id}`)} />;
}

export default function HomeScreen() {
  const [hex] = useTimerColor();
  const [now] = useState(() => Date.now());
  const [deviceZone] = useState(getDeviceZone);
  const gigs = useDbQuery("gigs", listGigs);
  const trackCount = useDbQuery("trackCount", countTracks);
  const playlistCount = useDbQuery("playlists", listPlaylists).length;
  const upcoming = gigs.filter((g) => g.startUtcMs + g.lengthMin * 60_000 >= now);
  const past = gigs.filter((g) => g.startUtcMs + g.lengthMin * 60_000 < now).reverse();
  const [showPast, setShowPast] = useState(false);
  const watchGigId = useWatchSync().sent?.gigId ?? null;
  const version = Application.nativeApplicationVersion ?? "?";
  const build = Application.nativeBuildVersion ?? "?";

  return (
    <ScrollView className="flex-1 bg-base" contentContainerClassName="p-5 gap-6 pb-12">
      <View className="gap-1">
        <Text className="text-3xl font-bold text-fg">
          Set<Text className="text-accent">VX</Text>
        </Text>
        <Text className="text-base text-muted">DJ set timer for iPhone and Apple Watch.</Text>
      </View>

      <View className="gap-3">
        <View className="flex-row items-center justify-between">
          <SectionTitle>GIGS</SectionTitle>
          <Link href="/gig/new" asChild>
            <Pressable accessibilityRole="button" hitSlop={8}>
              <Text className="font-bold text-accent">+ New gig</Text>
            </Pressable>
          </Link>
        </View>
        {upcoming.length ? (
          <Card className="gap-0 p-0">
            {upcoming.map((g, i) => (
              <View key={g.id}>
                {i > 0 ? <Divider /> : null}
                <GigRow gig={g} deviceZone={deviceZone} onWatch={watchGigId === g.id} />
              </View>
            ))}
          </Card>
        ) : (
          <Card>
            <Text className="text-muted">No upcoming gigs. Add one with club, date, start time and set length, or let Calendar sync add them from your iPhone Calendar.</Text>
            <Button label="New gig" onPress={() => router.push("/gig/new")} />
          </Card>
        )}
        <Pressable onPress={() => router.push("/calendar")} accessibilityRole="button" hitSlop={6}>
          <Text className="font-semibold text-accent">📅 Calendar sync ›</Text>
        </Pressable>
        {past.length ? (
          <Pressable onPress={() => setShowPast(!showPast)} accessibilityRole="button">
            <Text className="text-muted">
              {showPast ? "Hide" : "Show"} past gigs ({past.length})
            </Text>
          </Pressable>
        ) : null}
        {showPast && past.length ? (
          <Card className="gap-0 p-0 opacity-70">
            {past.map((g, i) => (
              <View key={g.id}>
                {i > 0 ? <Divider /> : null}
                <GigRow gig={g} deviceZone={deviceZone} onWatch={watchGigId === g.id} />
              </View>
            ))}
          </Card>
        ) : null}
      </View>

      <Card className="gap-0 p-0">
        <Row
          title="Library"
          detail={trackCount ? `${trackCount} tracks · ${playlistCount} playlists` : "Import a Rekordbox XML or add tracks by hand"}
          right="›"
          onPress={() => router.push("/library")}
        />
        <Divider />
        <Row title="Import Rekordbox XML" right="›" onPress={() => router.push("/import")} />
      </Card>

      <Link href="/mixer" asChild>
        <Pressable accessibilityRole="button" className="gap-1 rounded-2xl border border-line bg-black p-4">
          <View className="flex-row items-center justify-between">
            <Text className="text-lg font-bold text-fg">Mixer</Text>
            <Text className="font-bold text-accent">Open ›</Text>
          </View>
          <Text className="text-sm text-muted">Two decks with local files: crossfader, EQ, sync, cues. On this iPhone only.</Text>
        </Pressable>
      </Link>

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

      <Text className="text-xs text-muted">
        Version {version} ({build})
      </Text>
    </ScrollView>
  );
}
