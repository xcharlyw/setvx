import { Stack, useLocalSearchParams } from "expo-router";
import { useBoothAwake } from "@/lib/useBoothAwake";
import { useMemo, useState } from "react";
import { Alert, ScrollView, Text, TextInput, View } from "react-native";

import { Button, Card, Chip, SectionTitle } from "@/components/ui";
import { toCamelot, keysCompatible } from "@/domain/camelot";
import { crossfaderGains, type CrossfaderCurve } from "@/domain/crossfader";
import {
  HOTCUE_SLOTS,
  MAIN_CUE_SLOT,
  formatCuePosition,
  parseCuePosition,
  removeCue,
  setCue,
  snapToBeat,
  type Cue,
} from "@/domain/cues";
import { formatPitch, syncRate } from "@/domain/deckSync";
import { orderTracks, parseEnergy, type OrderMode } from "@/domain/playlistOrder";
import { tracksWithoutLocation, type ExportTrack } from "@/domain/rekordboxExport";
import { formatDuration } from "@/domain/library";
import { useDbQuery } from "@/db/db";
import { listPlaylists, playlistTracks, prepData, saveCues, setPlaylistOrder, setTrackEnergy, type Track } from "@/db/repo";
import { shareRekordboxXml } from "@/lib/prepExport";
import { colors } from "@/theme/colors";

const ORDER_MODES: { mode: OrderMode; label: string }[] = [
  { mode: "flow", label: "Flow" },
  { mode: "bpm", label: "BPM" },
  { mode: "key", label: "Key" },
  { mode: "energy", label: "Energy" },
];

const CURVES: CrossfaderCurve[] = ["smooth", "sharp", "linear"];
const FADER_STEPS = [-1, -0.5, 0, 0.5, 1];

export default function PrepScreen() {
  useBoothAwake("setvx-prep");
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const playlist = useDbQuery("playlists", listPlaylists).find((p) => p.id === id);
  const tracks = useDbQuery(`playlistTracks:${id}`, () => playlistTracks(id));
  const prep = useDbQuery(`prep:${id}`, () => prepData(playlistTracks(id).map((t) => t.id)));

  const [deckA, setDeckA] = useState<number | null>(null);
  const [deckB, setDeckB] = useState<number | null>(null);
  const [fader, setFader] = useState(0);
  const [curve, setCurve] = useState<CrossfaderCurve>("smooth");
  const [target, setTarget] = useState<"A" | "B">("A");

  const byId = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const a = deckA != null ? byId.get(deckA) ?? null : null;
  const b = deckB != null ? byId.get(deckB) ?? null : null;
  const gains = crossfaderGains(fader, curve);

  if (!playlist) {
    return (
      <View className="flex-1 items-center justify-center bg-base">
        <Stack.Screen options={{ title: "Prep" }} />
        <Text className="text-muted">This playlist no longer exists.</Text>
      </View>
    );
  }

  const sync = a?.bpm && b?.bpm ? syncRate(a.bpm, b.bpm) : null;

  const applyOrder = (mode: OrderMode) => {
    const ordered = orderTracks(
      tracks.map((t) => ({ id: t.id, bpm: t.bpm, key: t.key, energy: prep.get(t.id)?.energy ?? null })),
      mode,
    );
    setPlaylistOrder(id, ordered.map((t) => t.id));
  };

  const exportXml = async () => {
    const list: ExportTrack[] = tracks.map((t) => ({ ...t, cues: prep.get(t.id)?.cues ?? [] }));
    const run = async () => {
      try {
        await shareRekordboxXml(playlist.name, list);
      } catch (e) {
        Alert.alert("Export failed", e instanceof Error ? e.message : String(e));
      }
    };
    const missing = tracksWithoutLocation(list);
    if (missing > 0) {
      Alert.alert(
        "Some tracks have no file location",
        `${missing} track${missing === 1 ? "" : "s"} were added by hand. Rekordbox cannot find their files, but BPM, key and cues are still in the export.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Export anyway", onPress: run },
        ],
      );
    } else await run();
  };

  const deckTrack = target === "A" ? a : b;

  return (
    <ScrollView className="flex-1 bg-base" contentContainerClassName="gap-4 p-5 pb-16">
      <Stack.Screen options={{ title: `Prep · ${playlist.name}` }} />
      <Text className="text-muted">
        Prepare your set on the phone: pick two tracks, check tempo and key, set cues and order the playlist. Nothing is played or sent anywhere. Export hands a
        Rekordbox file to the share sheet.
      </Text>

      <SectionTitle>DECKS</SectionTitle>
      <View className="flex-row gap-3">
        <DeckCard name="A" track={a} gain={gains.a} active={target === "A"} onSelect={() => setTarget("A")} />
        <DeckCard name="B" track={b} gain={gains.b} active={target === "B"} onSelect={() => setTarget("B")} />
      </View>

      {sync ? (
        <Card className="gap-1 p-4">
          <Text className="font-bold text-fg">
            Sync: deck B {formatPitch(sync.pitchPercent)} → {sync.resultingBpm.toFixed(1)} BPM
            {sync.multiple !== 1 ? ` (${sync.multiple === 2 ? "double" : "half"} time)` : ""}
          </Text>
          <Text className={sync.withinRange ? "text-muted" : "text-danger"}>
            {sync.withinRange ? "Within the ±8% pitch range." : "Outside ±8%: the tempo change will be audible."}
          </Text>
          <Text className={keysCompatible(a?.key, b?.key) ? "text-accent" : "text-muted"}>
            Keys {toCamelot(a?.key) ?? "?"} / {toCamelot(b?.key) ?? "?"}: {keysCompatible(a?.key, b?.key) ? "compatible" : "not a harmonic match"}
          </Text>
        </Card>
      ) : null}

      <SectionTitle>CROSSFADER</SectionTitle>
      <View className="flex-row flex-wrap gap-2">
        {FADER_STEPS.map((s) => (
          <Chip key={s} label={s === -1 ? "A" : s === 1 ? "B" : s === 0 ? "Mid" : s < 0 ? "◂" : "▸"} selected={fader === s} onPress={() => setFader(s)} />
        ))}
      </View>
      <View className="flex-row gap-2">
        {CURVES.map((c) => (
          <Chip key={c} label={c} selected={curve === c} onPress={() => setCurve(c)} />
        ))}
      </View>

      <SectionTitle>CUES · DECK {target}</SectionTitle>
      {deckTrack ? (
        <CueEditor key={deckTrack.id} track={deckTrack} cues={prep.get(deckTrack.id)?.cues ?? []} />
      ) : (
        <Text className="text-muted">Pick a track for deck {target} below.</Text>
      )}

      <SectionTitle>ORDER</SectionTitle>
      <View className="flex-row gap-2">
        {ORDER_MODES.map((m) => (
          <Chip key={m.mode} label={m.label} onPress={() => applyOrder(m.mode)} />
        ))}
      </View>
      <Text className="text-muted">
        Flow starts calm and picks the smoothest next track by BPM, key and energy. Energy is your own 1–10 rating; there is no automatic analysis.
      </Text>

      <SectionTitle>TRACKS · {tracks.length}</SectionTitle>
      {tracks.map((t, i) => (
        <TrackLine
          key={`${i}-${t.id}`}
          index={i}
          track={t}
          energy={prep.get(t.id)?.energy ?? null}
          cueCount={prep.get(t.id)?.cues.length ?? 0}
          onDeckA={() => setDeckA(t.id)}
          onDeckB={() => setDeckB(t.id)}
          onA={deckA === t.id}
          onB={deckB === t.id}
        />
      ))}

      <Button label="Export Rekordbox XML" onPress={exportXml} disabled={tracks.length === 0} />
    </ScrollView>
  );
}

function DeckCard({ name, track, gain, active, onSelect }: { name: string; track: Track | null; gain: number; active: boolean; onSelect: () => void }) {
  return (
    <Card className={`flex-1 gap-1 p-3 ${active ? "border border-accent" : ""}`}>
      <Text accessibilityRole="button" onPress={onSelect} className="text-lg font-bold text-accent">
        DECK {name}
      </Text>
      <Text className="text-fg" numberOfLines={2}>
        {track ? track.title : "—"}
      </Text>
      <Text className="text-muted">
        {track?.bpm ? `${track.bpm.toFixed(1)} BPM` : "– BPM"} · {toCamelot(track?.key) ?? track?.key ?? "–"}
      </Text>
      <Text className="text-muted">Level {Math.round(gain * 100)}%</Text>
    </Card>
  );
}

function TrackLine({
  index,
  track,
  energy,
  cueCount,
  onDeckA,
  onDeckB,
  onA,
  onB,
}: {
  index: number;
  track: Track;
  energy: number | null;
  cueCount: number;
  onDeckA: () => void;
  onDeckB: () => void;
  onA: boolean;
  onB: boolean;
}) {
  return (
    <Card className="gap-2 p-3">
      <Text className="text-fg" numberOfLines={1}>
        {index + 1}. {track.artist ? `${track.artist} – ` : ""}
        {track.title}
      </Text>
      <Text className="text-muted">
        {[track.bpm ? `${Math.round(track.bpm)} BPM` : null, toCamelot(track.key) ?? track.key, formatDuration(track.durationSec), cueCount ? `${cueCount} cues` : null]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      <View className="flex-row items-center gap-2">
        <Chip label="Deck A" selected={onA} onPress={onDeckA} />
        <Chip label="Deck B" selected={onB} onPress={onDeckB} />
        <View className="flex-1" />
        <Text className="text-muted">Energy</Text>
        <TextInput
          key={`${track.id}:${energy ?? ""}`}
          defaultValue={energy != null ? String(energy) : ""}
          onEndEditing={(e) => setTrackEnergy(track.id, parseEnergy(e.nativeEvent.text))}
          keyboardType="number-pad"
          keyboardAppearance="dark"
          maxLength={2}
          placeholder="1–10"
          placeholderTextColor={colors.muted}
          accessibilityLabel="Energy 1 to 10"
          className="w-14 rounded-lg bg-surface-2 px-2 py-2 text-center text-fg"
        />
      </View>
    </Card>
  );
}

function CueEditor({ track, cues }: { track: Track; cues: readonly Cue[] }) {
  const [pos, setPos] = useState("");
  const [snap, setSnap] = useState(true);
  const parsed = parseCuePosition(pos);
  const valid = parsed != null && (track.durationSec == null || parsed <= track.durationSec);

  const put = (slot: number) => {
    if (parsed == null || !valid) return;
    const at = snap ? snapToBeat(parsed, track.bpm) : parsed;
    saveCues(track.id, setCue(cues, slot, at, track.durationSec));
  };
  const slots = [MAIN_CUE_SLOT, ...Array.from({ length: HOTCUE_SLOTS }, (_, i) => i)];

  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-2">
        <TextInput
          value={pos}
          onChangeText={setPos}
          placeholder="Position, e.g. 1:05.25"
          placeholderTextColor={colors.muted}
          keyboardAppearance="dark"
          autoCorrect={false}
          accessibilityLabel="Cue position"
          className="flex-1 rounded-xl bg-surface-2 px-3 py-3 text-fg"
        />
        <Chip label="Snap to beat" selected={snap} onPress={() => setSnap((s) => !s)} />
      </View>
      {pos.trim() !== "" && !valid ? <Text className="text-danger">Use minutes:seconds inside the track length, e.g. 1:05.25.</Text> : null}
      {slots.map((slot) => {
        const cue = cues.find((c) => c.slot === slot);
        return (
          <View key={slot} className="flex-row items-center gap-2">
            <Text className="w-16 text-fg">{slot === MAIN_CUE_SLOT ? "CUE" : `HOT ${slot + 1}`}</Text>
            <Text className="flex-1 text-muted">{cue ? formatCuePosition(cue.positionSec) : "—"}</Text>
            <Button label={cue ? "Move" : "Set"} small variant="outline" disabled={!valid} onPress={() => put(slot)} />
            {cue ? <Button label="Clear" small variant="danger" onPress={() => saveCues(track.id, removeCue(cues, slot))} /> : null}
          </View>
        );
      })}
    </View>
  );
}
