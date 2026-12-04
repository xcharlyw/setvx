import { Link, router, Stack } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";

import { Button, Card, Divider, Row, SectionTitle } from "@/components/ui";
import { formatDuration } from "@/domain/library";
import { useDbQuery } from "@/db/db";
import { applyImport, listPlaylists, listTracks, type Track } from "@/db/repo";
import { playlistKey } from "@/domain/rekordbox";
import { demoLibrary, DEMO_PLAYLIST_PATH } from "@/lib/demoLibrary";
import { colors } from "@/theme/colors";

function trackDetail(t: Track) {
  return [t.bpm ? `${Math.round(t.bpm * 10) / 10} BPM` : null, t.key, formatDuration(t.durationSec), t.source === "manual" ? "added by hand" : t.locallyEdited ? "edited" : null]
    .filter(Boolean)
    .join(" · ");
}

export default function LibraryScreen() {
  const [query, setQuery] = useState("");
  const tracks = useDbQuery(`tracks:${query}`, () => listTracks(query));
  const playlists = useDbQuery("playlists", listPlaylists);

  return (
    <View className="flex-1 bg-base">
      <Stack.Screen
        options={{
          title: "Library",
          headerRight: () => (
            <Link href="/track/new" asChild>
              <Pressable accessibilityRole="button" accessibilityLabel="Add track" hitSlop={10}>
                <Text className="text-2xl text-accent">+</Text>
              </Pressable>
            </Link>
          ),
        }}
      />
      <FlatList
        data={tracks}
        keyExtractor={(t) => String(t.id)}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="pb-12"
        initialNumToRender={20}
        ListHeaderComponent={
          <View className="gap-5 p-5">
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button label="Import Rekordbox XML" onPress={() => router.push("/import")} />
              </View>
              <Button label="Add track" variant="outline" onPress={() => router.push("/track/new")} />
            </View>

            {playlists.length ? (
              <View className="gap-3">
                <SectionTitle>PLAYLISTS · {playlists.length}</SectionTitle>
                <Card className="gap-0 p-0">
                  {playlists.map((p, i) => (
                    <View key={p.id}>
                      {i > 0 ? <Divider /> : null}
                      <Row title={p.name} detail={`${p.pathLabel} · ${p.trackCount} tracks`} right="›" onPress={() => router.push(`/playlist/${p.id}`)} />
                    </View>
                  ))}
                </Card>
              </View>
            ) : null}

            <SectionTitle>TRACKS · {tracks.length}</SectionTitle>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search title, artist or key"
              placeholderTextColor={colors.muted}
              autoCorrect={false}
              clearButtonMode="while-editing"
              keyboardAppearance="dark"
              className="rounded-xl bg-surface-2 px-3 py-3 text-base text-fg"
            />
          </View>
        }
        ItemSeparatorComponent={Divider}
        renderItem={({ item }) => (
          <Row title={item.artist ? `${item.artist} – ${item.title}` : item.title} detail={trackDetail(item)} right="›" onPress={() => router.push(`/track/${item.id}`)} />
        )}
        ListEmptyComponent={
          <View className="gap-3 px-5">
            <Text className="text-muted">
              {query ? `No track matches “${query}”.` : "No tracks yet. Import a Rekordbox XML or add tracks by hand."}
            </Text>
            {!query ? (
              <Button
                label="Try it with a demo playlist"
                variant="plain"
                onPress={() => applyImport(demoLibrary(), new Set([playlistKey(DEMO_PLAYLIST_PATH)]))}
              />
            ) : null}
          </View>
        }
      />
    </View>
  );
}
