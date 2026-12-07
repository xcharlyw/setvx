import * as DocumentPicker from "expo-document-picker";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { Button, Card, Divider, SectionTitle } from "@/components/ui";
import {
  playlistKey,
  playlistPathLabel,
  RekordboxError,
  type RbLibrary,
} from "@/domain/rekordbox";
import {
  applyImport,
  previewImport,
  setGigPlan,
  type AffectedGig,
  type ImportPreview,
  type ImportResult,
} from "@/db/repo";
import { colors } from "@/theme/colors";
import { cleanUpInboxCopy, readRekordboxFile } from "@/lib/rekordboxFile";

/** Applies the names typed in the preview: renames the chosen playlists (last path segment) and re-keys the selection. */
function withNames(
  lib: RbLibrary,
  selection: ReadonlySet<string>,
  names: Record<string, string>,
): { lib: RbLibrary; selection: Set<string> } {
  const next = new Set<string>();
  const playlists = lib.playlists.map((p) => {
    const key = playlistKey(p.path);
    if (!selection.has(key)) return p;
    const name = (names[key] ?? p.name).trim() || p.name;
    const renamed = { ...p, name, path: [...p.path.slice(0, -1), name] };
    next.add(playlistKey(renamed.path));
    return renamed;
  });
  return { lib: { ...lib, playlists }, selection: next };
}

type Stage =
  | { kind: "idle" }
  | { kind: "reading"; progress: number; name: string }
  | { kind: "error"; message: string }
  | { kind: "choose"; lib: RbLibrary; name: string }
  | { kind: "preview"; lib: RbLibrary; name: string; preview: ImportPreview }
  | { kind: "done"; result: ImportResult };

function errorText(e: unknown): string {
  if (e instanceof RekordboxError) return e.message;
  const msg = e instanceof Error ? e.message : String(e);
  return `The file could not be read (${msg}). Export the collection from Rekordbox again and retry.`;
}

function fileName(uri: string) {
  try {
    return decodeURIComponent(uri.split("/").pop() ?? "file");
  } catch {
    return "file";
  }
}

/** Reads the file and reports each stage; all updates happen asynchronously. */
async function readInto(
  uri: string,
  name: string,
  fromInbox: boolean,
  isCancelled: () => boolean,
  onStage: (s: Stage) => void,
  onFresh: () => void,
) {
  try {
    const lib = await readRekordboxFile(
      uri,
      (progress) => onStage({ kind: "reading", progress, name }),
      isCancelled,
    );
    if (!lib) {
      onStage({ kind: "idle" });
      return;
    }
    if (lib.playlists.length === 0) {
      onStage({
        kind: "error",
        message:
          "This Rekordbox file has no playlists. Create a playlist in Rekordbox, export the collection again and retry.",
      });
      return;
    }
    onFresh();
    onStage({ kind: "choose", lib, name });
  } catch (e) {
    onStage({ kind: "error", message: errorText(e) });
  } finally {
    if (fromInbox) cleanUpInboxCopy(uri);
  }
}

export default function ImportScreen() {
  const { file } = useLocalSearchParams<{ file?: string }>();
  const [stage, setStage] = useState<Stage>(() =>
    file
      ? { kind: "reading", progress: 0, name: fileName(file) }
      : { kind: "idle" },
  );
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [names, setNames] = useState<Record<string, string>>({});
  const [resolved, setResolved] = useState<Record<number, "updated" | "kept">>(
    {},
  );
  // Each read gets an id; bumping it cancels the read in progress.
  const runs = useRef({ id: 0 });

  const read = (uri: string, name: string, fromInbox: boolean) => {
    const r = runs.current;
    const id = ++r.id;
    return readInto(
      uri,
      name,
      fromInbox,
      () => r.id !== id,
      setStage,
      () => setSelection(new Set()),
    );
  };

  // "Open in SetVX" from Files / AirDrop / Mail: start right away.
  useEffect(() => {
    if (!file) return;
    const r = runs.current;
    const id = ++r.id;
    void readInto(
      file,
      fileName(file),
      true,
      () => r.id !== id,
      setStage,
      () => setSelection(new Set()),
    );
    return () => {
      r.id++;
    };
  }, [file]);

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: [
        "public.xml",
        "text/xml",
        "application/xml",
        "public.plain-text",
        "text/plain",
      ],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.length) return;
    const asset = res.assets[0];
    setStage({ kind: "reading", progress: 0, name: asset.name });
    await read(asset.uri, asset.name, false);
  };

  const title = <Stack.Screen options={{ title: "Rekordbox import" }} />;

  if (stage.kind === "idle" || stage.kind === "error") {
    return (
      <ScrollView
        className="flex-1 bg-base"
        contentContainerClassName="p-5 gap-5"
      >
        {title}
        {stage.kind === "error" ? (
          <Card className="border border-danger">
            <Text className="font-bold text-danger">Import failed</Text>
            <Text className="text-fg">{stage.message}</Text>
          </Card>
        ) : null}
        <Text className="text-base text-fg">
          Bring your playlists over from Rekordbox:
        </Text>
        <Text className="text-muted">
          1. In Rekordbox on your computer: File › Export Collection in xml
          format (all playlists), or right-click one playlist › Export a
          playlist to a file › text (.txt).{"\n"}
          2. Put the file on this iPhone (AirDrop, iCloud Drive, Files…).{"\n"}
          3. Choose it below, or tap it in Files and pick “Open in SetVX”.
        </Text>
        <Button
          label={
            stage.kind === "error"
              ? "Choose another file"
              : "Choose Rekordbox file"
          }
          onPress={pick}
        />
        <Text className="text-xs text-muted">
          Only title, artist, BPM, key, length and playlist order are read. The
          file stays on this iPhone and is never uploaded.
        </Text>
      </ScrollView>
    );
  }

  if (stage.kind === "reading") {
    return (
      <View className="flex-1 justify-center gap-4 bg-base p-8">
        {title}
        <Text className="text-center text-fg">Reading {stage.name}…</Text>
        <View className="h-2 overflow-hidden rounded-full bg-surface-2">
          <View
            className="h-full bg-accent"
            style={{ width: `${Math.round(stage.progress * 100)}%` }}
          />
        </View>
        <Text className="text-center text-muted">
          {Math.round(stage.progress * 100)}%
        </Text>
        <Button
          label="Cancel"
          variant="plain"
          onPress={() => {
            runs.current.id++;
          }}
        />
      </View>
    );
  }

  if (stage.kind === "choose") {
    const { lib } = stage;
    const keys = lib.playlists.map((p) => playlistKey(p.path));
    const allOn = selection.size === keys.length;
    const selectedTracks = new Set(
      lib.playlists
        .filter((p) => selection.has(playlistKey(p.path)))
        .flatMap((p) => p.trackIds),
    ).size;
    return (
      <View className="flex-1 bg-base">
        {title}
        <ScrollView contentContainerClassName="p-5 gap-4 pb-32">
          <Text className="text-muted">
            {stage.name} · {lib.product ?? "Rekordbox"} · {lib.tracks.size}{" "}
            tracks in the collection · {lib.playlists.length} playlists
          </Text>
          <View className="flex-row items-center justify-between">
            <SectionTitle>CHOOSE PLAYLISTS</SectionTitle>
            <Pressable
              onPress={() => setSelection(allOn ? new Set() : new Set(keys))}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text className="font-bold text-accent">
                {allOn ? "Select none" : "Select all"}
              </Text>
            </Pressable>
          </View>
          <Card className="gap-0 p-0">
            {lib.playlists.map((p, i) => {
              const key = playlistKey(p.path);
              const on = selection.has(key);
              const folder = playlistPathLabel(p.path.slice(0, -1));
              return (
                <View key={key}>
                  {i > 0 ? <Divider /> : null}
                  <Pressable
                    onPress={() => {
                      const next = new Set(selection);
                      if (on) next.delete(key);
                      else next.add(key);
                      setSelection(next);
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    className="flex-row items-center gap-3 p-4"
                  >
                    <View
                      className={`h-6 w-6 items-center justify-center rounded-md border ${on ? "border-accent bg-accent" : "border-line"}`}
                    >
                      {on ? (
                        <Text className="font-bold text-on-accent">✓</Text>
                      ) : null}
                    </View>
                    <View className="flex-1">
                      <Text className="text-fg" numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text className="text-sm text-muted" numberOfLines={1}>
                        {folder ? `${folder} · ` : ""}
                        {p.trackIds.length} tracks
                        {p.missing
                          ? ` · ${p.missing} missing in collection`
                          : ""}
                      </Text>
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </Card>
        </ScrollView>
        <View className="absolute bottom-0 left-0 right-0 gap-2 border-t border-line bg-base p-5 pb-10">
          <Button
            label={
              selection.size
                ? `Preview · ${selection.size} playlist${selection.size === 1 ? "" : "s"}, ${selectedTracks} tracks`
                : "Choose at least one playlist"
            }
            disabled={selection.size === 0}
            onPress={() => {
              setNames({});
              setStage({
                kind: "preview",
                lib,
                name: stage.name,
                preview: previewImport(lib, selection),
              });
            }}
          />
        </View>
      </View>
    );
  }

  if (stage.kind === "preview") {
    const { preview, lib } = stage;
    const t = preview.tracks;
    return (
      <ScrollView
        className="flex-1 bg-base"
        contentContainerClassName="p-5 gap-5 pb-16"
      >
        {title}
        <SectionTitle>PREVIEW</SectionTitle>
        <Card>
          <Text className="text-fg">
            <Text className="font-bold text-accent">{t.insert}</Text> new tracks
          </Text>
          <Text className="text-fg">
            <Text className="font-bold">{t.update}</Text> tracks updated from
            Rekordbox (BPM, key…)
          </Text>
          <Text className="text-fg">
            <Text className="font-bold">{t.same}</Text> already in the library,
            unchanged
          </Text>
          {t.keptLocal ? (
            <Text className="text-fg">
              <Text className="font-bold">{t.keptLocal}</Text> edited in SetVX:
              your version is kept
            </Text>
          ) : null}
        </Card>
        <Card className="gap-0 p-0">
          {lib.playlists
            .filter((p) => selection.has(playlistKey(p.path)))
            .map((p, i) => {
              const key = playlistKey(p.path);
              const info = preview.playlists.find(
                (x) => x.name === (names[key]?.trim() || p.name),
              );
              return (
                <View key={key}>
                  {i > 0 ? <Divider /> : null}
                  <View className="gap-1 p-4">
                    <Text className="text-xs text-muted">
                      PLAYLIST NAME (tap to change)
                    </Text>
                    <TextInput
                      value={names[key] ?? p.name}
                      onChangeText={(v) =>
                        setNames((n) => ({ ...n, [key]: v }))
                      }
                      onEndEditing={() => {
                        const w = withNames(lib, selection, names);
                        setStage({
                          kind: "preview",
                          lib,
                          name: stage.name,
                          preview: previewImport(w.lib, w.selection),
                        });
                      }}
                      autoCorrect={false}
                      returnKeyType="done"
                      keyboardAppearance="dark"
                      placeholderTextColor={colors.muted}
                      className="rounded-xl bg-surface-2 px-3 py-3 text-base text-fg"
                    />
                    <Text className="text-sm text-muted">
                      {info ? (
                        <Text
                          className={info.isNew ? "text-accent" : "text-muted"}
                        >
                          {info.isNew ? "new" : "replaces the earlier import"}{" "}
                          ·{" "}
                        </Text>
                      ) : null}
                      {p.trackIds.length} tracks
                      {p.missing
                        ? ` · ${p.missing} skipped (not in the collection)`
                        : ""}
                    </Text>
                  </View>
                </View>
              );
            })}
        </Card>
        <Text className="text-sm text-muted">
          No duplicates: tracks already in the library are matched by file and
          by artist, title and length. Gig track plans are never changed without
          asking.
        </Text>
        <Button
          label="Import"
          onPress={() => {
            try {
              setResolved({});
              const w = withNames(lib, selection, names);
              setStage({
                kind: "done",
                result: applyImport(w.lib, w.selection),
              });
            } catch (e) {
              setStage({
                kind: "error",
                message: `Saving failed: ${e instanceof Error ? e.message : String(e)}. Nothing was changed.`,
              });
            }
          }}
        />
        <Button
          label="Back to playlists"
          variant="plain"
          onPress={() => setStage({ kind: "choose", lib, name: stage.name })}
        />
      </ScrollView>
    );
  }

  const { result } = stage;
  const decide = (g: AffectedGig, update: boolean) => {
    if (update) setGigPlan(g.gigId, g.newTrackIds);
    setResolved((r) => ({ ...r, [g.gigId]: update ? "updated" : "kept" }));
  };
  const open = result.affectedGigs.filter((g) => !resolved[g.gigId]);

  return (
    <ScrollView
      className="flex-1 bg-base"
      contentContainerClassName="p-5 gap-5 pb-16"
    >
      {title}
      <SectionTitle>IMPORTED</SectionTitle>
      <Card>
        <Text className="text-fg">
          {result.tracks.insert} new · {result.tracks.update} updated ·{" "}
          {result.tracks.same} unchanged
          {result.tracks.keptLocal
            ? ` · ${result.tracks.keptLocal} kept your edits`
            : ""}
        </Text>
        <Text className="text-fg">
          {result.playlistsNew} new playlist
          {result.playlistsNew === 1 ? "" : "s"} · {result.playlistsUpdated}{" "}
          updated
        </Text>
        {result.filledGigs ? (
          <Text className="text-fg">
            {result.filledGigs} gig plan(s) filled from their playlist
          </Text>
        ) : null}
      </Card>

      {result.affectedGigs.length ? (
        <View className="gap-3">
          <SectionTitle>GIG PLANS</SectionTitle>
          <Text className="text-muted">
            These gigs use a playlist that changed. Their own track plans were
            left as they were.
          </Text>
          {result.affectedGigs.map((g) => (
            <Card key={g.gigId}>
              <Text className="font-bold text-fg">{g.club}</Text>
              <Text className="text-muted">
                Plan: {g.oldCount} tracks · “{g.playlistName}” now:{" "}
                {g.newTrackIds.length} tracks
              </Text>
              {resolved[g.gigId] ? (
                <Text className="text-accent">
                  {resolved[g.gigId] === "updated"
                    ? "Plan updated from the playlist."
                    : "Your plan was kept."}
                </Text>
              ) : (
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <Button
                      small
                      variant="outline"
                      label="Keep my plan"
                      onPress={() => decide(g, false)}
                    />
                  </View>
                  <View className="flex-1">
                    <Button
                      small
                      label="Update plan"
                      onPress={() => decide(g, true)}
                    />
                  </View>
                </View>
              )}
            </Card>
          ))}
        </View>
      ) : null}

      <Button
        label={
          open.length
            ? `Done (keep ${open.length} plan${open.length === 1 ? "" : "s"} as they are)`
            : "Done"
        }
        onPress={() => router.replace("/library")}
      />
    </ScrollView>
  );
}
