import { useState } from "react";
import { useBoothAwake } from "@/lib/useBoothAwake";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Alert, FlatList, Text, TextInput, View } from "react-native";

import { Button, Divider, Row } from "@/components/ui";
import { formatDuration, sumDuration } from "@/domain/library";
import { useDbQuery } from "@/db/db";
import {
  deletePlaylist,
  listPlaylists,
  playlistTracks,
  renamePlaylist,
} from "@/db/repo";
import { colors } from "@/theme/colors";

export default function PlaylistScreen() {
  useBoothAwake("setvx-playlist");
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const playlist = useDbQuery("playlists", listPlaylists).find(
    (p) => p.id === id,
  );
  const [fieldKey, setFieldKey] = useState(0);
  const tracks = useDbQuery(`playlistTracks:${id}`, () => playlistTracks(id));

  if (!playlist) {
    return (
      <View className="flex-1 items-center justify-center bg-base">
        <Stack.Screen options={{ title: "Playlist" }} />
        <Text className="text-muted">This playlist no longer exists.</Text>
      </View>
    );
  }

  const remove = () =>
    Alert.alert(
      "Remove playlist?",
      "Its tracks stay in the library. Gigs using it keep their track plan.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            deletePlaylist(id);
            router.back();
          },
        },
      ],
    );

  return (
    <View className="flex-1 bg-base">
      <Stack.Screen options={{ title: playlist.name }} />
      <FlatList
        data={tracks}
        keyExtractor={(t, i) => `${i}-${t.id}`}
        ItemSeparatorComponent={Divider}
        contentContainerClassName="pb-12"
        ListHeaderComponent={
          <View className="gap-3 p-5">
            <TextInput
              key={`${playlist.name}:${fieldKey}`}
              defaultValue={playlist.name}
              onEndEditing={(e) => {
                // An emptied field is ignored and shows the current name again.
                if (!e.nativeEvent.text.trim()) setFieldKey((k) => k + 1);
                else renamePlaylist(id, e.nativeEvent.text);
              }}
              autoCorrect={false}
              returnKeyType="done"
              keyboardAppearance="dark"
              placeholder="Playlist name"
              placeholderTextColor={colors.muted}
              className="rounded-xl bg-surface-2 px-3 py-3 text-base text-fg"
            />
            <Text className="text-muted">
              {playlist.pathLabel} · {tracks.length} tracks ·{" "}
              {formatDuration(sumDuration(tracks))} · imported{" "}
              {new Date(playlist.importedAt).toLocaleDateString()}
            </Text>
          </View>
        }
        renderItem={({ item, index }) => (
          <Row
            title={`${index + 1}. ${item.artist ? `${item.artist} – ` : ""}${item.title}`}
            detail={[
              item.bpm ? `${Math.round(item.bpm)} BPM` : null,
              item.key,
              formatDuration(item.durationSec),
            ]
              .filter(Boolean)
              .join(" · ")}
            onPress={() => router.push(`/track/${item.id}`)}
          />
        )}
        ListFooterComponent={
          <View className="gap-3 p-5">
            <Button label="Prep decks, cues and order" variant="outline" onPress={() => router.push(`/prep/${id}`)} disabled={tracks.length === 0} />
            <Button label="Remove playlist" variant="danger" onPress={remove} />
          </View>
        }
      />
    </View>
  );
}
