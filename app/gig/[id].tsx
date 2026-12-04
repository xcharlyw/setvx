import DateTimePicker from "@react-native-community/datetimepicker";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, FlatList, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { Button, Card, Chip, Divider, Field, Row, SectionTitle } from "@/components/ui";
import type { GigDraft } from "@/domain/calendarGig";
import { formatDuration, plansDiffer, sumDuration } from "@/domain/library";
import { dstMessage, inZone, summarizeGigTime, zonedToUtc } from "@/domain/time";
import { useDbQuery } from "@/db/db";
import {
  deleteGig,
  getGig,
  gigTrackIds,
  gigTracks,
  listPlaylists,
  listTracks,
  playlistTrackIds,
  playlistTracks,
  saveGig,
  setGigPlan,
  type Gig,
} from "@/db/repo";
import { deviceZone as getDeviceZone } from "@/lib/deviceZone";
import { describeWatch, isGigOnWatch, resyncWatch, sendGigToWatch, useWatchSync } from "@/lib/watchSync";
import { colors } from "@/theme/colors";

const PRE_OPTIONS = [5, 10, 15, 20, 30, 45, 60];
const LEFT_OPTIONS = [1, 2, 3, 5, 10, 15, 20, 30];
const LENGTH_PRESETS = [60, 90, 120, 180];
const MAX_LENGTH = 9 * 60 + 59;

const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);

function lengthLabel(min: number) {
  return `${Math.floor(min / 60)}:${pad2(min % 60)} h`;
}

interface Form {
  club: string;
  date: string;
  time: string;
  zone: string;
  lengthMin: number;
  pre: number[];
  left: number[];
  playlistId: number | null;
  /** For a start time that happens twice (DST fall-back). */
  dstChoice: "earlier" | "later" | null;
  /** What saving does to the track plan. */
  plan: "keep" | "fromPlaylist";
}

function initialForm(gig: Gig | null, zone: string, draft: GigDraft | null): Form {
  if (gig) {
    // Times always follow the phone's own clock: show the stored instant in
    // the current device zone (the iPhone/Watch handle travel themselves).
    const local = inZone(gig.startUtcMs, zone);
    const r = zonedToUtc({ date: local.date, time: local.time }, zone);
    const dstChoice = r.kind === "ambiguous" ? (r.earlierMs === gig.startUtcMs ? "earlier" : "later") : null;
    return {
      club: gig.club,
      date: local.date,
      time: local.time,
      zone,
      lengthMin: gig.lengthMin,
      pre: gig.preOffsetsMin,
      left: gig.leftOffsetsMin,
      playlistId: gig.playlistId,
      dstChoice,
      plan: "keep",
    };
  }
  // From an iPhone Calendar event: club, start and length prefilled.
  const fromCal = draft ? inZone(draft.startUtcMs, zone) : null;
  return {
    club: draft?.club ?? "",
    date: fromCal?.date ?? inZone(Date.now(), zone).date,
    time: fromCal?.time ?? "23:00",
    zone,
    lengthMin: draft?.lengthMin ?? 90,
    pre: [20, 10],
    left: [10, 5],
    playlistId: null,
    dstChoice: null,
    plan: "keep",
  };
}

function toggle(list: number[], v: number) {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v].sort((a, b) => b - a);
}

export default function GigScreen() {
  const params = useLocalSearchParams<{ id: string; club?: string; start?: string; len?: string }>();
  const gigId = params.id === "new" ? null : Number(params.id);
  const draft = gigId == null ? draftFromParams(params) : null;
  const gig = useDbQuery(`gig:${gigId}`, () => (gigId == null ? null : getGig(gigId)));
  if (gigId != null && !gig) {
    return (
      <View className="flex-1 items-center justify-center bg-base p-6">
        <Stack.Screen options={{ title: "Gig" }} />
        <Text className="text-muted">This gig no longer exists.</Text>
      </View>
    );
  }
  return <GigForm key={gigId ?? `new-${params.start ?? ""}`} gig={gig} draft={draft} />;
}

function draftFromParams(p: { club?: string; start?: string; len?: string }): GigDraft | null {
  const start = Number(p.start);
  const len = Number(p.len);
  if (!p.start || !Number.isFinite(start)) return null;
  return { club: p.club ?? "", startUtcMs: start, lengthMin: Number.isInteger(len) && len >= 5 && len <= MAX_LENGTH ? len : 90 };
}

function GigForm({ gig, draft }: { gig: Gig | null; draft: GigDraft | null }) {
  const [deviceZone] = useState(getDeviceZone);
  const [form, setForm] = useState<Form>(() => initialForm(gig, deviceZone, draft));
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const watch = useWatchSync();
  const watchLine = describeWatch(watch, gig?.id ?? null);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  const playlists = useDbQuery("playlists", listPlaylists);
  const playlist = playlists.find((p) => p.id === form.playlistId) ?? null;
  const currentPlan = useDbQuery(`gigPlan:${gig?.id}`, () => (gig ? gigTracks(gig.id) : []));
  const playlistPlan = useDbQuery(`playlistTracks:${form.playlistId}`, () => (form.playlistId != null ? playlistTracks(form.playlistId) : []));
  const shownPlan = form.plan === "fromPlaylist" ? playlistPlan : currentPlan;

  const local = { date: form.date, time: form.time };
  const zoned = zonedToUtc(local, form.zone);
  const startUtcMs =
    zoned.kind === "ok"
      ? zoned.utcMs
      : zoned.kind === "ambiguous" && form.dstChoice
        ? form.dstChoice === "earlier"
          ? zoned.earlierMs
          : zoned.laterMs
        : null;
  const problem = zoned.kind === "ok" || (zoned.kind === "ambiguous" && form.dstChoice) ? null : dstMessage(zoned, local, form.zone);
  const summary = startUtcMs != null ? summarizeGigTime(startUtcMs, form.lengthMin, form.zone, form.zone) : null;
  const skippedLeft = form.left.filter((m) => m >= form.lengthMin);
  const canSave = form.club.trim().length > 0 && startUtcMs != null;

  const [y, m, d] = form.date.split("-").map(Number);
  const [hh, mm] = form.time.split(":").map(Number);

  const pickPlaylist = (id: number | null) => {
    setPlaylistOpen(false);
    if (id == null) {
      set({ playlistId: null, plan: "keep" });
      return;
    }
    const existing = gig ? gigTrackIds(gig.id) : [];
    const incoming = playlistTrackIds(id);
    if (existing.length === 0 || !plansDiffer(existing, incoming)) {
      set({ playlistId: id, plan: "fromPlaylist" });
      return;
    }
    Alert.alert(
      "Replace the track plan?",
      `This gig already has a plan with ${existing.length} track${existing.length === 1 ? "" : "s"}. Use the playlist's ${incoming.length} tracks instead?`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Keep my plan", onPress: () => set({ playlistId: id, plan: "keep" }) },
        { text: "Replace plan", style: "destructive", onPress: () => set({ playlistId: id, plan: "fromPlaylist" }) },
      ],
    );
  };

  const save = () => {
    if (!canSave || startUtcMs == null) return;
    const id = saveGig(gig?.id ?? null, {
      club: form.club,
      startUtcMs,
      zone: form.zone,
      localDate: form.date,
      localTime: form.time,
      lengthMin: form.lengthMin,
      preOffsetsMin: form.pre,
      leftOffsetsMin: form.left,
      playlistId: form.playlistId,
    });
    if (form.plan === "fromPlaylist" && form.playlistId != null) setGigPlan(id, playlistTrackIds(form.playlistId));
    // The watch always gets the latest plan (alerts are rescheduled there).
    if (isGigOnWatch(id)) resyncWatch();
    router.back();
  };

  const editable = gig != null && form.plan === "keep";
  const editPlan = (ids: number[]) => {
    if (!gig) return;
    setGigPlan(gig.id, ids);
    if (isGigOnWatch(gig.id)) resyncWatch();
  };
  const move = (i: number, dir: -1 | 1) => {
    const ids = currentPlan.map((t) => t.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    editPlan(ids);
  };
  const removeAt = (i: number) => editPlan(currentPlan.filter((_, k) => k !== i).map((t) => t.id));

  const send = () => {
    if (!gig) return;
    const r = sendGigToWatch(gig.id);
    if (!r.ok && r.reason !== "notActivated") {
      Alert.alert("Not sent", describeWatch({ ...watch, sent: { gigId: gig.id, rev: 0, ok: false, reason: r.reason } }, gig.id).text);
    }
  };

  const remove = () => {
    if (!gig) return;
    Alert.alert("Delete this gig?", `${gig.club} and its track plan will be removed from this iPhone.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          deleteGig(gig.id);
          router.back();
        },
      },
    ]);
  };

  return (
    <ScrollView className="flex-1 bg-base" contentContainerClassName="p-5 gap-6 pb-16" keyboardShouldPersistTaps="handled">
      <Stack.Screen
        options={{
          title: gig ? "Edit gig" : "New gig",
          headerRight: () => (
            <Pressable onPress={save} disabled={!canSave} accessibilityRole="button" hitSlop={10}>
              <Text className={`text-base font-bold ${canSave ? "text-accent" : "text-muted"}`}>Save</Text>
            </Pressable>
          ),
        }}
      />

      <Field label="Club" value={form.club} onChangeText={(club) => set({ club })} placeholder="e.g. Tresor" autoCapitalize="words" returnKeyType="done" />

      <View className="gap-3">
        <SectionTitle>START (VENUE TIME)</SectionTitle>
        <Card>
          <View className="flex-row items-center justify-between">
            <Text className="text-fg">Date</Text>
            <DateTimePicker
              value={new Date(y, m - 1, d, 12)}
              mode="date"
              display="compact"
              themeVariant="dark"
              accentColor={colors.accent}
              onChange={(_, date) => date && set({ date: `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`, dstChoice: null })}
            />
          </View>
          <View className="flex-row items-center justify-between">
            <Text className="text-fg">Start time</Text>
            <DateTimePicker
              value={new Date(2001, 0, 1, hh, mm)}
              mode="time"
              display="compact"
              locale="en-GB"
              minuteInterval={5}
              themeVariant="dark"
              accentColor={colors.accent}
              onChange={(_, date) => date && set({ time: `${pad2(date.getHours())}:${pad2(date.getMinutes())}`, dstChoice: null })}
            />
          </View>
        </Card>

        {problem ? <Text className="font-semibold text-danger">{problem}</Text> : null}
        {zoned.kind === "ambiguous" ? (
          <View className="flex-row gap-2">
            <Chip
              label={`First ${form.time} (UTC${inZone(zoned.earlierMs, form.zone).offsetLabel})`}
              selected={form.dstChoice === "earlier"}
              onPress={() => set({ dstChoice: "earlier" })}
            />
            <Chip
              label={`Second ${form.time} (UTC${inZone(zoned.laterMs, form.zone).offsetLabel})`}
              selected={form.dstChoice === "later"}
              onPress={() => set({ dstChoice: "later" })}
            />
          </View>
        ) : null}

        {summary ? (
          <View className="gap-1">
            <Text className="text-base font-bold text-fg">{summary.venue}</Text>
            {summary.night ? <Text className="text-accent">{summary.night}: the set starts after midnight.</Text> : null}
          </View>
        ) : null}
      </View>

      <View className="gap-3">
        <SectionTitle>SET LENGTH · {lengthLabel(form.lengthMin)}</SectionTitle>
        <View className="flex-row flex-wrap gap-2">
          {LENGTH_PRESETS.map((v) => (
            <Chip key={v} label={`${v} min`} selected={form.lengthMin === v} onPress={() => set({ lengthMin: v })} />
          ))}
        </View>
        <View className="flex-row gap-2">
          {[-15, -5, 5, 15].map((delta) => (
            <View key={delta} className="flex-1">
              <Button
                small
                variant="plain"
                label={delta > 0 ? `+${delta}` : `−${-delta}`}
                disabled={form.lengthMin + delta < 5 || form.lengthMin + delta > MAX_LENGTH}
                onPress={() => set({ lengthMin: form.lengthMin + delta })}
              />
            </View>
          ))}
        </View>
      </View>

      <View className="gap-3">
        <SectionTitle>VIBRATION ALERTS</SectionTitle>
        <Text className="text-sm text-muted">Set starts in … (before the planned start)</Text>
        <View className="flex-row flex-wrap gap-2">
          {PRE_OPTIONS.map((v) => (
            <Chip key={v} label={`${v} min`} selected={form.pre.includes(v)} onPress={() => set({ pre: toggle(form.pre, v) })} />
          ))}
        </View>
        <Text className="text-sm text-muted">Time left …</Text>
        <View className="flex-row flex-wrap gap-2">
          {LEFT_OPTIONS.map((v) => (
            <Chip key={v} label={`${v} min`} selected={form.left.includes(v)} onPress={() => set({ left: toggle(form.left, v) })} />
          ))}
        </View>
        {skippedLeft.length ? (
          <Text className="text-sm text-accent">
            {skippedLeft.map((v) => `${v} min`).join(", ")} left will be skipped: not shorter than the set.
          </Text>
        ) : null}
      </View>

      <View className="gap-3">
        <SectionTitle>TRACK PLAN</SectionTitle>
        <Card className="gap-1 p-0">
          <Row
            title={playlist ? playlist.name : "No playlist"}
            detail={playlist ? `${playlist.pathLabel} · ${playlist.trackCount} tracks` : playlists.length ? "Assign a Rekordbox playlist" : "Import a Rekordbox XML first"}
            right="›"
            onPress={() => (playlists.length ? setPlaylistOpen(true) : router.push("/import"))}
          />
        </Card>
        {form.plan === "fromPlaylist" && gig ? <Text className="text-sm text-accent">The plan will be replaced by the playlist when you save.</Text> : null}
        {shownPlan.length ? (
          <View className="gap-1">
            <Text className="text-sm text-muted">
              {shownPlan.length} tracks · {formatDuration(sumDuration(shownPlan))} (set {lengthLabel(form.lengthMin)})
            </Text>
            {shownPlan.map((t, i) => (
              <View key={`${i}-${t.id}`} className="flex-row items-center gap-2">
                <Text className="flex-1 text-fg" numberOfLines={1}>
                  <Text className="text-muted">{pad2(i + 1)} </Text>
                  {t.artist ? `${t.artist} – ` : ""}
                  {t.title}
                  <Text className="text-muted">
                    {"  "}
                    {[t.bpm ? Math.round(t.bpm) : null, t.key].filter(Boolean).join(" · ")}
                  </Text>
                </Text>
                {editable ? (
                  <View className="flex-row">
                    <Pressable onPress={() => move(i, -1)} disabled={i === 0} accessibilityLabel={`Move ${t.title} up`} hitSlop={6} className="px-2 py-1">
                      <Text className={i === 0 ? "text-line" : "text-accent"}>↑</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => move(i, 1)}
                      disabled={i === shownPlan.length - 1}
                      accessibilityLabel={`Move ${t.title} down`}
                      hitSlop={6}
                      className="px-2 py-1"
                    >
                      <Text className={i === shownPlan.length - 1 ? "text-line" : "text-accent"}>↓</Text>
                    </Pressable>
                    <Pressable onPress={() => removeAt(i)} accessibilityLabel={`Remove ${t.title}`} hitSlop={6} className="px-2 py-1">
                      <Text className="text-danger">✕</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}
        {editable ? <Button label="+ Add tracks from library" variant="outline" small onPress={() => setAddOpen(true)} /> : null}
        {!gig ? <Text className="text-xs text-muted">Save the gig to reorder its plan or add single tracks.</Text> : null}
      </View>

      {gig ? (
        <View className="gap-3">
          <SectionTitle>APPLE WATCH & BOOTH</SectionTitle>
          <Card>
            <Text className={watchLine.tone === "ok" ? "font-bold text-accent" : watchLine.tone === "warn" ? "text-danger" : "text-muted"}>{watchLine.text}</Text>
            <Button
              label={watch.sent?.gigId === gig.id ? "Send to Watch again" : "Send to Watch"}
              variant={watch.sent?.gigId === gig.id ? "outline" : "primary"}
              disabled={!watch.status.supported}
              onPress={send}
            />
            <Text className="text-xs text-muted">
              Sends this gig, its alerts, the track plan and your timer color. Later changes to this gig are sent automatically. Late start and ±5 stay in step between iPhone and Watch.
            </Text>
            <Button label="Open booth timer (iPhone)" variant="plain" onPress={() => router.push(`/timer?gig=${gig.id}`)} />
          </Card>
        </View>
      ) : null}

      <Button label={gig ? "Save changes" : "Save gig"} onPress={save} disabled={!canSave} />
      {gig ? <Button label="Delete gig" variant="danger" onPress={remove} /> : null}


      {gig ? (
        <AddTracksModal
          visible={addOpen}
          onClose={() => setAddOpen(false)}
          onAdd={(trackId) => editPlan([...currentPlan.map((t) => t.id), trackId])}
        />
      ) : null}

      <Modal visible={playlistOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setPlaylistOpen(false)}>
        <ScrollView className="flex-1 bg-base" contentContainerClassName="p-5 gap-3 pb-12">
          <View className="flex-row items-center justify-between">
            <Text className="text-lg font-bold text-fg">Playlist for this gig</Text>
            <Pressable onPress={() => setPlaylistOpen(false)} accessibilityRole="button" hitSlop={10}>
              <Text className="font-bold text-accent">Close</Text>
            </Pressable>
          </View>
          <Card className="gap-0 p-0">
            <Row title="No playlist" right={form.playlistId == null ? "✓" : ""} onPress={() => pickPlaylist(null)} />
            {playlists.map((p) => (
              <View key={p.id}>
                <Divider />
                <Row title={p.name} detail={`${p.pathLabel} · ${p.trackCount} tracks`} right={p.id === form.playlistId ? "✓" : ""} onPress={() => pickPlaylist(p.id)} />
              </View>
            ))}
          </Card>
        </ScrollView>
      </Modal>
    </ScrollView>
  );
}

function AddTracksModal({ visible, onClose, onAdd }: { visible: boolean; onClose: () => void; onAdd: (trackId: number) => void }) {
  const [query, setQuery] = useState("");
  const [added, setAdded] = useState(0);
  const tracks = useDbQuery(`tracks:${query}`, () => listTracks(query));
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View className="flex-1 bg-base">
        <View className="flex-row items-center gap-3 border-b border-line p-4">
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search title, artist or key"
            placeholderTextColor={colors.muted}
            autoCorrect={false}
            keyboardAppearance="dark"
            className="flex-1 rounded-xl bg-surface-2 px-3 py-3 text-base text-fg"
          />
          <Pressable
            onPress={() => {
              setAdded(0);
              onClose();
            }}
            accessibilityRole="button"
            hitSlop={10}
          >
            <Text className="font-bold text-accent">{added ? `Done (${added})` : "Close"}</Text>
          </Pressable>
        </View>
        <FlatList
          data={tracks}
          keyExtractor={(t) => String(t.id)}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={Divider}
          renderItem={({ item }) => (
            <Row
              title={item.artist ? `${item.artist} – ${item.title}` : item.title}
              detail={[item.bpm ? `${Math.round(item.bpm)} BPM` : null, item.key, formatDuration(item.durationSec)].filter(Boolean).join(" · ")}
              right="+"
              onPress={() => {
                onAdd(item.id);
                setAdded((n) => n + 1);
              }}
            />
          )}
          ListEmptyComponent={<Text className="p-4 text-muted">{query ? `No track matches “${query}”.` : "The library is empty."}</Text>}
        />
      </View>
    </Modal>
  );
}
