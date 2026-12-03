import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";

import { Button, Field } from "@/components/ui";
import { formatDuration, parseDuration } from "@/domain/library";
import { useDbQuery } from "@/db/db";
import { deleteTrack, getTrack, saveTrack, trackUsage, type Track } from "@/db/repo";

export default function TrackScreen() {
  const raw = useLocalSearchParams<{ id: string }>().id;
  const id = raw === "new" ? null : Number(raw);
  const track = useDbQuery(`track:${id}`, () => (id == null ? null : getTrack(id)));
  if (id != null && !track) {
    return (
      <View className="flex-1 items-center justify-center bg-base">
        <Stack.Screen options={{ title: "Track" }} />
        <Text className="text-muted">This track no longer exists.</Text>
      </View>
    );
  }
  return <TrackForm key={id ?? "new"} track={track} />;
}

function TrackForm({ track }: { track: Track | null }) {
  const [title, setTitle] = useState(track?.title ?? "");
  const [artist, setArtist] = useState(track?.artist ?? "");
  const [bpm, setBpm] = useState(track?.bpm != null ? String(track.bpm) : "");
  const [key, setKey] = useState(track?.key ?? "");
  const [duration, setDuration] = useState(track?.durationSec != null ? formatDuration(track.durationSec) : "");

  const bpmValue = bpm.trim() === "" ? null : Number(bpm.replace(",", "."));
  const bpmError = bpmValue != null && (!Number.isFinite(bpmValue) || bpmValue < 20 || bpmValue > 400) ? "BPM must be a number between 20 and 400." : null;
  const durationValue = parseDuration(duration);
  const durationError = duration.trim() !== "" && durationValue == null ? "Use minutes:seconds, e.g. 6:12." : null;
  const titleError = title.trim() === "" ? "A title is needed." : null;
  const canSave = !bpmError && !durationError && !titleError;

  const save = () => {
    if (!canSave) return;
    const fields = {
      title: title.trim(),
      artist: artist.trim(),
      bpm: bpmValue != null ? Math.round(bpmValue * 100) / 100 : null,
      key: key.trim() || null,
      durationSec: durationValue,
    };
    const unchanged =
      track != null &&
      track.title === fields.title &&
      track.artist === fields.artist &&
      track.bpm === fields.bpm &&
      track.key === fields.key &&
      track.durationSec === fields.durationSec;
    // Saving without changes must not mark an imported track as edited.
    if (!unchanged) saveTrack(track?.id ?? null, fields);
    router.back();
  };

  const remove = () => {
    if (!track) return;
    const usage = trackUsage(track.id);
    const parts = [];
    if (usage.gigs) parts.push(`${usage.gigs} gig plan${usage.gigs === 1 ? "" : "s"}`);
    if (usage.playlists) parts.push(`${usage.playlists} playlist${usage.playlists === 1 ? "" : "s"}`);
    Alert.alert("Delete track?", parts.length ? `It will also be removed from ${parts.join(" and ")}.` : "It will be removed from this iPhone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          deleteTrack(track.id);
          router.back();
        },
      },
    ]);
  };

  return (
    <ScrollView className="flex-1 bg-base" contentContainerClassName="p-5 gap-4 pb-16" keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: track ? "Edit track" : "Add track" }} />
      <Field label="Title" value={title} onChangeText={setTitle} hint={titleError ?? undefined} />
      <Field label="Artist" value={artist} onChangeText={setArtist} />
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Field label="BPM" value={bpm} onChangeText={setBpm} keyboardType="decimal-pad" placeholder="128" hint={bpmError ?? undefined} />
        </View>
        <View className="flex-1">
          <Field label="Key" value={key} onChangeText={setKey} autoCapitalize="characters" placeholder="8A" />
        </View>
        <View className="flex-1">
          <Field label="Length" value={duration} onChangeText={setDuration} keyboardType="numbers-and-punctuation" placeholder="6:12" hint={durationError ?? undefined} />
        </View>
      </View>
      {track?.source === "rekordbox" ? (
        <Text className="text-sm text-muted">
          {track.locallyEdited
            ? "Edited here: a new Rekordbox import will not overwrite your changes."
            : "Imported from Rekordbox. If you edit it here, later imports keep your version."}
        </Text>
      ) : null}
      <Button label={track ? "Save changes" : "Add track"} onPress={save} disabled={!canSave} />
      {track ? <Button label="Delete track" variant="danger" onPress={remove} /> : null}
    </ScrollView>
  );
}
