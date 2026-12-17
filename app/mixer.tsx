import { router, Stack, useLocalSearchParams } from "expo-router";
import { useBoothAwake } from "@/lib/useBoothAwake";
import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { Fader } from "@/components/Fader";
import { Waveform } from "@/components/Waveform";
import { Button, Card, Chip, SectionTitle } from "@/components/ui";
import { deckAudio } from "../modules/deck-audio";
import { formatCamelot, keysCompatible, parseKey } from "@/domain/camelot";
import type { CrossfaderCurve } from "@/domain/crossfader";
import { formatPitch } from "@/domain/deckSync";
import { flipBpm } from "@/domain/bpm";
import { HOTCUE_NAMES, MIXER_HOTCUES, PITCH_RANGES, deckGains, eqDb, pitchPercentFromFader } from "@/domain/mixer";
import { addMixerTrack, listMixerTracks, removeMixerTrack, type MixerTrack } from "@/db/repo";
import { useDbQuery } from "@/db/db";
import { importAudioFile, deleteMixerFile, pickAudioFiles } from "@/lib/mixerFiles";
import { cleanUpInboxCopy } from "@/lib/rekordboxFile";
import { useDeck, type DeckController } from "@/lib/useDeck";
import { colors } from "@/theme/colors";

const CURVES: CrossfaderCurve[] = ["smooth", "sharp", "linear"];

function clock(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function message(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

export default function MixerScreen() {
  useBoothAwake("setvx-mixer");
  const queue = useDbQuery("mixerTracks", listMixerTracks);
  const deckA = useDeck(0);
  const deckB = useDeck(1);
  const [fader, setFader] = useState(0);
  const [curve, setCurve] = useState<CrossfaderCurve>("smooth");
  const [busy, setBusy] = useState(false);
  const params = useLocalSearchParams<{ file?: string; name?: string }>();

  const gains = deckGains(deckA.view.volume, deckB.view.volume, fader, curve);
  useEffect(() => {
    deckAudio?.setGain(0, gains.a);
    deckAudio?.setGain(1, gains.b);
  }, [gains.a, gains.b]);

  const add = async (run: () => Promise<{ file: string; title: string }[]>) => {
    setBusy(true);
    try {
      for (const f of await run()) addMixerTrack({ file: f.file, title: f.title, artist: "" });
    } catch (e) {
      Alert.alert("Import failed", message(e));
    } finally {
      setBusy(false);
    }
  };

  // "Open in SetVX" / share sheet: app/+native-intent.tsx sends audio files here.
  const handled = useRef<string | null>(null);
  useEffect(() => {
    const uri = params.file;
    if (!uri || handled.current === uri) return;
    handled.current = uri;
    const name = params.name ?? decodeURIComponent(uri.split("/").pop() ?? "track");
    add(async () => {
      try {
        return [await importAudioFile(uri, name)];
      } finally {
        cleanUpInboxCopy(uri);
        router.setParams({ file: undefined, name: undefined });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.file]);

  const remove = (t: MixerTrack) => {
    if (deckA.view.track?.id === t.id) deckA.eject();
    if (deckB.view.track?.id === t.id) deckB.eject();
    const file = removeMixerTrack(t.id);
    if (file) deleteMixerFile(file);
  };

  return (
    <ScrollView className="flex-1 bg-black" contentContainerClassName="gap-4 p-4 pb-16">
      <Stack.Screen options={{ title: "Mixer" }} />
      {!deckAudio ? <Text className="text-danger">Audio playback is only available in the iPhone app build.</Text> : null}
      <Text className="text-muted">
        Two decks, local files only. Everything plays on this iPhone; nothing is uploaded or streamed.
      </Text>

      <DeckPanel name="A" deck={deckA} other={deckB} />

      <Card className="gap-2 border border-line bg-surface p-4">
        <SectionTitle>CROSSFADER</SectionTitle>
        <View className="flex-row items-center gap-2">
          <Text className="w-4 font-bold text-accent">A</Text>
          <View className="flex-1">
            <Fader label="Crossfader" value={fader} min={-1} max={1} center onChange={(v) => setFader(Math.abs(v) < 0.04 ? 0 : v)} />
          </View>
          <Text className="w-4 font-bold text-accent">B</Text>
        </View>
        <View className="flex-row gap-2">
          {CURVES.map((c) => (
            <Chip key={c} label={c} selected={curve === c} onPress={() => setCurve(c)} />
          ))}
        </View>
      </Card>

      <DeckPanel name="B" deck={deckB} other={deckA} />

      <SectionTitle>QUEUE · {queue.length}</SectionTitle>
      <Button label={busy ? "Importing…" : "Add tracks from Files"} onPress={() => add(pickAudioFiles)} disabled={busy} />
      {queue.length === 0 ? (
        <Text className="text-muted">Add mp3, m4a, wav, aiff or flac files from the Files app, or share them to SetVX. DRM-protected files cannot be played.</Text>
      ) : null}
      {queue.map((t) => (
        <Card key={t.id} className="gap-2 border border-line bg-surface p-3">
          <Text className="text-fg" numberOfLines={1}>
            {t.title}
          </Text>
          <Text className="text-muted">
            {[t.bpm ? `${t.bpm.toFixed(1)} BPM` : null, t.key, t.durationSec ? clock(t.durationSec) : null].filter(Boolean).join(" · ") || "Not analysed yet"}
          </Text>
          <View className="flex-row items-center gap-2">
            <Chip label="Load A" selected={deckA.view.track?.id === t.id} onPress={() => deckA.load(t)} />
            <Chip label="Load B" selected={deckB.view.track?.id === t.id} onPress={() => deckB.load(t)} />
            <View className="flex-1" />
            <Button label="Remove" small variant="danger" onPress={() => remove(t)} />
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}

function DeckPanel({ name, deck, other }: { name: "A" | "B"; deck: DeckController; other: DeckController }) {
  const v = deck.view;
  const pct = pitchPercentFromFader(v.pitchFader, v.pitchRange);
  const canSync = v.bpm != null && other.view.heardBpm != null;
  const otherKey = other.view.key;
  const compatible = v.key && otherKey ? keysCompatible(v.key, otherKey) : null;
  const [keyText, setKeyText] = useState("");

  return (
    <Card className="gap-3 border border-line bg-surface p-4">
      <View className="flex-row items-center justify-between">
        <Text className="text-2xl font-bold text-accent">DECK {name}</Text>
        {v.track ? <Button label="Eject" small variant="plain" onPress={deck.eject} /> : null}
      </View>
      <Text className="text-fg" numberOfLines={1}>
        {v.loading ? "Loading and analysing…" : (v.track?.title ?? "Load a track from the queue")}
      </Text>
      {v.error ? <Text className="text-danger">{v.error}</Text> : null}

      {v.track && !v.loading ? (
        <>
          <Waveform peaks={v.peaks} positionSec={v.positionSec} durationSec={v.durationSec} cues={v.cues} onSeek={deck.seekFraction} />
          <View className="flex-row items-center justify-between">
            <Text className="font-bold text-fg">
              {clock(v.positionSec)} <Text className="text-muted">/ {v.durationSec ? clock(v.durationSec) : "–"}</Text>
            </Text>
            <Text className="font-bold text-accent">{v.heardBpm ? `${v.heardBpm.toFixed(1)} BPM` : "– BPM"}</Text>
            <Text className={compatible ? "font-bold text-accent" : "font-bold text-fg"}>{v.key ?? "Key –"}</Text>
          </View>
          <View className="flex-row items-center gap-2">
            <Text className="text-muted">Track BPM {v.bpm ? v.bpm.toFixed(1) : "–"}</Text>
            {v.bpm ? (
              <>
                <Button label="½" small variant="outline" onPress={() => deck.setBpm(flipBpm(v.bpm!, "half"))} />
                <Button label="×2" small variant="outline" onPress={() => deck.setBpm(flipBpm(v.bpm!, "double"))} />
              </>
            ) : null}
            <View className="flex-1" />
            <TextInput
              value={keyText}
              onChangeText={setKeyText}
              onEndEditing={() => {
                deck.setKey(keyText);
                setKeyText("");
              }}
              placeholder="Key 8A / Am"
              placeholderTextColor={colors.muted}
              keyboardAppearance="dark"
              autoCapitalize="characters"
              autoCorrect={false}
              accessibilityLabel={`Deck ${name} key`}
              className="w-28 rounded-lg bg-surface-2 px-2 py-2 text-center text-fg"
            />
          </View>
          {keyText !== "" && parseKey(keyText) == null ? <Text className="text-danger">Use Camelot (8A) or a key name (Am, F#m, C).</Text> : null}
          {compatible != null ? (
            <Text className={compatible ? "text-accent" : "text-muted"}>
              {v.key} / {otherKey}: {compatible ? "harmonic match" : "not a harmonic match"}
              {v.key && parseKey(v.key) ? ` (${formatCamelot(parseKey(v.key)!)})` : ""}
            </Text>
          ) : null}

          <View className="flex-row gap-2">
            <Pressable
              onPress={deck.cue}
              accessibilityRole="button"
              accessibilityLabel={`Deck ${name} cue`}
              className="flex-1 items-center rounded-xl border border-accent py-4"
            >
              <Text className="text-lg font-bold text-accent">CUE</Text>
            </Pressable>
            <Pressable
              onPress={deck.togglePlay}
              accessibilityRole="button"
              accessibilityLabel={`Deck ${name} ${v.playing ? "pause" : "play"}`}
              className="flex-1 items-center rounded-xl bg-accent py-4"
            >
              <Text className="text-lg font-bold text-on-accent">{v.playing ? "PAUSE" : "PLAY"}</Text>
            </Pressable>
            <Pressable
              disabled={!canSync}
              onPress={() => {
                if (!deck.syncTo(other.view.heardBpm)) Alert.alert("Sync needs a BPM", "Both decks need a BPM. Set it by hand if the analysis was wrong.");
              }}
              accessibilityRole="button"
              accessibilityLabel={`Deck ${name} sync BPM`}
              className={`flex-1 items-center rounded-xl py-4 ${canSync ? "border border-fg" : "bg-surface-2"}`}
            >
              <Text className={`text-lg font-bold ${canSync ? "text-fg" : "text-muted"}`}>SYNC</Text>
            </Pressable>
          </View>

          <View className="flex-row gap-2">
            {Array.from({ length: MIXER_HOTCUES }, (_, slot) => {
              const set = v.cues.some((c) => c.slot === slot);
              return (
                <Pressable
                  key={slot}
                  onPress={() => deck.hotcue(slot)}
                  onLongPress={() => deck.clearHotcue(slot)}
                  accessibilityRole="button"
                  accessibilityLabel={`Deck ${name} hotcue ${HOTCUE_NAMES[slot]}${set ? "" : ", empty"}`}
                  accessibilityHint="Long-press to clear"
                  className={`flex-1 items-center rounded-xl py-3 ${set ? "bg-danger" : "border border-line"}`}
                >
                  <Text className={`font-bold ${set ? "text-on-accent" : "text-muted"}`}>{HOTCUE_NAMES[slot]}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text className="text-xs text-muted">Hotcues: tap an empty pad to set it, tap again to jump, long-press to clear.</Text>

          <View className="gap-1">
            <View className="flex-row items-center justify-between">
              <Text className="text-muted">Tempo {formatPitch(pct)}</Text>
              <View className="flex-row gap-2">
                {PITCH_RANGES.map((r) => (
                  <Chip key={r} label={`±${r}%`} selected={v.pitchRange === r} onPress={() => deck.setPitchRange(r)} />
                ))}
              </View>
            </View>
            <Fader label={`Deck ${name} tempo`} value={v.pitchFader} min={-1} max={1} center onChange={(f) => deck.setPitchFader(Math.abs(f) < 0.02 ? 0 : f)} />
          </View>
        </>
      ) : null}

      <View className="gap-1">
        <Text className="text-muted">Volume</Text>
        <Fader label={`Deck ${name} volume`} value={v.volume} onChange={deck.setVolume} />
        {(["low", "mid", "high"] as const).map((band) => (
          <View key={band} className="flex-row items-center gap-2">
            <Text className="w-10 text-muted">{band.toUpperCase()}</Text>
            <View className="flex-1">
              <Fader
                label={`Deck ${name} EQ ${band}`}
                value={v.eq[band]}
                min={-1}
                max={1}
                center
                onChange={(x) => deck.setEq({ ...v.eq, [band]: Math.abs(x) < 0.05 ? 0 : x })}
              />
            </View>
            <Text className="w-14 text-right text-muted">{eqDb(v.eq[band]).toFixed(0)} dB</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}
