/**
 * Repositories: every read and write of the SQLite database goes through here.
 */
import { inZone } from "@/domain/time";
import type { CalAction, CalLinkedGig } from "@/domain/calendarSync";
import {
  fingerprint,
  planMerge,
  plansDiffer,
  type ExistingTrack,
  type TrackFields,
} from "@/domain/library";
import {
  playlistKey,
  playlistPathLabel,
  type RbLibrary,
} from "@/domain/rekordbox";

import type { Cue } from "@/domain/cues";
import { KEYS, readJSON, writeJSON } from "@/lib/settings";
import { db, notifyChanged } from "./db";

// ---------- Tracks ----------

export interface Track extends TrackFields {
  id: number;
  location: string | null;
  source: "rekordbox" | "manual";
  locallyEdited: boolean;
}

interface TrackRow {
  id: number;
  title: string;
  artist: string;
  bpm: number | null;
  musical_key: string | null;
  duration_sec: number | null;
  location: string | null;
  source: "rekordbox" | "manual";
  locally_edited: number;
  fingerprint: string;
}

const TRACK_COLS =
  "t.id, t.title, t.artist, t.bpm, t.musical_key, t.duration_sec, t.location, t.source, t.locally_edited, t.fingerprint";

function toTrack(r: TrackRow): Track {
  return {
    id: r.id,
    title: r.title,
    artist: r.artist,
    bpm: r.bpm,
    key: r.musical_key,
    durationSec: r.duration_sec,
    location: r.location,
    source: r.source,
    locallyEdited: r.locally_edited === 1,
  };
}

export function listTracks(search = ""): Track[] {
  const q = search.trim();
  if (!q)
    return db()
      .getAllSync<TrackRow>(
        `SELECT ${TRACK_COLS} FROM tracks t ORDER BY t.artist COLLATE NOCASE, t.title COLLATE NOCASE`,
      )
      .map(toTrack);
  const like = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
  return db()
    .getAllSync<TrackRow>(
      `SELECT ${TRACK_COLS} FROM tracks t WHERE t.title LIKE ? ESCAPE '\\' OR t.artist LIKE ? ESCAPE '\\' OR t.musical_key = ?
       ORDER BY t.artist COLLATE NOCASE, t.title COLLATE NOCASE`,
      like,
      like,
      q.toUpperCase(),
    )
    .map(toTrack);
}

export function countTracks(): number {
  return (
    db().getFirstSync<{ n: number }>("SELECT COUNT(*) AS n FROM tracks")?.n ?? 0
  );
}

export function getTrack(id: number): Track | null {
  const r = db().getFirstSync<TrackRow>(
    `SELECT ${TRACK_COLS} FROM tracks t WHERE t.id = ?`,
    id,
  );
  return r ? toTrack(r) : null;
}

/** Manual add (id null) or edit. Editing an imported track marks it as locally edited. */
export function saveTrack(id: number | null, f: TrackFields): number {
  const now = Date.now();
  const fp = fingerprint(f);
  if (id == null) {
    const r = db().runSync(
      `INSERT INTO tracks (fingerprint, title, artist, bpm, musical_key, duration_sec, location, source, locally_edited, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, 'manual', 1, ?, ?)`,
      fp,
      f.title,
      f.artist,
      f.bpm,
      f.key,
      f.durationSec,
      now,
      now,
    );
    notifyChanged();
    return r.lastInsertRowId;
  }
  db().runSync(
    `UPDATE tracks SET fingerprint = ?, title = ?, artist = ?, bpm = ?, musical_key = ?, duration_sec = ?, locally_edited = 1, updated_at = ? WHERE id = ?`,
    fp,
    f.title,
    f.artist,
    f.bpm,
    f.key,
    f.durationSec,
    now,
    id,
  );
  notifyChanged();
  return id;
}

export function trackUsage(id: number): { gigs: number; playlists: number } {
  const g =
    db().getFirstSync<{ n: number }>(
      "SELECT COUNT(DISTINCT gig_id) AS n FROM gig_tracks WHERE track_id = ?",
      id,
    )?.n ?? 0;
  const p =
    db().getFirstSync<{ n: number }>(
      "SELECT COUNT(DISTINCT playlist_id) AS n FROM playlist_tracks WHERE track_id = ?",
      id,
    )?.n ?? 0;
  return { gigs: g, playlists: p };
}

export function deleteTrack(id: number) {
  db().runSync("DELETE FROM tracks WHERE id = ?", id);
  notifyChanged();
}

// ---------- Playlists ----------

export interface Playlist {
  id: number;
  name: string;
  pathLabel: string;
  trackCount: number;
  importedAt: number;
}

export function listPlaylists(): Playlist[] {
  return db()
    .getAllSync<{
      id: number;
      name: string;
      path_label: string;
      imported_at: number;
      n: number;
    }>(
      `SELECT p.id, p.name, p.path_label, p.imported_at, (SELECT COUNT(*) FROM playlist_tracks pt WHERE pt.playlist_id = p.id) AS n
       FROM playlists p ORDER BY p.path_label COLLATE NOCASE`,
    )
    .map((r) => ({
      id: r.id,
      name: r.name,
      pathLabel: r.path_label,
      trackCount: r.n,
      importedAt: r.imported_at,
    }));
}

export function playlistTrackIds(playlistId: number): number[] {
  return db()
    .getAllSync<{ track_id: number }>(
      "SELECT track_id FROM playlist_tracks WHERE playlist_id = ? ORDER BY position",
      playlistId,
    )
    .map((r) => r.track_id);
}

export function playlistTracks(playlistId: number): Track[] {
  return db()
    .getAllSync<TrackRow>(
      `SELECT ${TRACK_COLS} FROM playlist_tracks pt JOIN tracks t ON t.id = pt.track_id WHERE pt.playlist_id = ? ORDER BY pt.position`,
      playlistId,
    )
    .map(toTrack);
}

// ---------- Playlist prep: energy, cues, order ----------

export function trackEnergy(trackId: number): number | null {
  return db().getFirstSync<{ energy: number | null }>("SELECT energy FROM tracks WHERE id = ?", trackId)?.energy ?? null;
}

/** Own rating 1–10 (null clears). Does not mark the track as edited. */
export function setTrackEnergy(trackId: number, energy: number | null) {
  db().runSync("UPDATE tracks SET energy = ? WHERE id = ?", energy, trackId);
  notifyChanged();
}

export function listCues(trackId: number): Cue[] {
  return db()
    .getAllSync<{ slot: number; position_sec: number; label: string }>(
      "SELECT slot, position_sec, label FROM cues WHERE track_id = ? ORDER BY slot",
      trackId,
    )
    .map((r) => ({ slot: r.slot, positionSec: r.position_sec, label: r.label }));
}

/** Replaces all cues of a track. */
export function saveCues(trackId: number, cues: readonly Cue[]) {
  db().withTransactionSync(() => {
    db().runSync("DELETE FROM cues WHERE track_id = ?", trackId);
    for (const c of cues) {
      db().runSync("INSERT INTO cues (track_id, slot, position_sec, label) VALUES (?, ?, ?, ?)", trackId, c.slot, c.positionSec, c.label);
    }
  });
  notifyChanged();
}

/** Energy and cues for the tracks of a playlist, keyed by track id. */
export function prepData(trackIds: readonly number[]): Map<number, { energy: number | null; cues: Cue[] }> {
  const out = new Map<number, { energy: number | null; cues: Cue[] }>();
  for (const id of trackIds) out.set(id, { energy: trackEnergy(id), cues: listCues(id) });
  return out;
}

/** Rewrites the order of a playlist (same tracks, new order). */
export function setPlaylistOrder(playlistId: number, trackIds: readonly number[]) {
  const current = playlistTrackIds(playlistId);
  if (current.length !== trackIds.length || [...current].sort().join() !== [...trackIds].sort().join()) {
    throw new Error("The new order must contain exactly the tracks of the playlist.");
  }
  db().withTransactionSync(() => {
    db().runSync("DELETE FROM playlist_tracks WHERE playlist_id = ?", playlistId);
    trackIds.forEach((id, i) => db().runSync("INSERT INTO playlist_tracks (playlist_id, position, track_id) VALUES (?, ?, ?)", playlistId, i, id));
  });
  notifyChanged();
}

/** Renames a playlist (the key used by re-imports stays, so a later re-import restores the Rekordbox name). */
export function renamePlaylist(id: number, name: string) {
  const clean = name.trim();
  if (!clean) return;
  const row = db().getFirstSync<{ path_label: string; name: string }>(
    "SELECT path_label, name FROM playlists WHERE id = ?",
    id,
  );
  if (!row) return;
  const folder = row.path_label.endsWith(row.name)
    ? row.path_label.slice(0, row.path_label.length - row.name.length)
    : "";
  db().runSync(
    "UPDATE playlists SET name = ?, path_label = ? WHERE id = ?",
    clean,
    `${folder}${clean}`,
    id,
  );
  notifyChanged();
}

export function deletePlaylist(id: number) {
  db().runSync("DELETE FROM playlists WHERE id = ?", id);
  notifyChanged();
}

// ---------- Gigs ----------

export interface Gig {
  id: number;
  club: string;
  startUtcMs: number;
  zone: string;
  localDate: string;
  localTime: string;
  lengthMin: number;
  preOffsetsMin: number[];
  leftOffsetsMin: number[];
  playlistId: number | null;
  planCount: number;
  /** Key of the iPhone Calendar event this gig mirrors (null = typed in). */
  calKey: string | null;
}

export type GigInput = Omit<Gig, "id" | "planCount" | "calKey">;

interface GigRow {
  id: number;
  club: string;
  start_utc_ms: number;
  zone: string;
  local_date: string;
  local_time: string;
  length_min: number;
  pre_offsets: string;
  left_offsets: string;
  playlist_id: number | null;
  n: number;
  cal_key: string | null;
  cal_calendar_id: string | null;
  cal_club: string | null;
  cal_start_ms: number | null;
  cal_len: number | null;
}

function offsets(json: string): number[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v)
      ? v.filter((x) => Number.isInteger(x) && x > 0)
      : [];
  } catch {
    return [];
  }
}

function toGig(r: GigRow): Gig {
  return {
    id: r.id,
    club: r.club,
    startUtcMs: r.start_utc_ms,
    zone: r.zone,
    localDate: r.local_date,
    localTime: r.local_time,
    lengthMin: r.length_min,
    preOffsetsMin: offsets(r.pre_offsets),
    leftOffsetsMin: offsets(r.left_offsets),
    playlistId: r.playlist_id,
    planCount: r.n,
    calKey: r.cal_key,
  };
}

const GIG_SELECT = `SELECT g.*, (SELECT COUNT(*) FROM gig_tracks gt WHERE gt.gig_id = g.id) AS n FROM gigs g`;

export function listGigs(): Gig[] {
  return db()
    .getAllSync<GigRow>(`${GIG_SELECT} ORDER BY g.start_utc_ms`)
    .map(toGig);
}

export function getGig(id: number): Gig | null {
  const r = db().getFirstSync<GigRow>(`${GIG_SELECT} WHERE g.id = ?`, id);
  return r ? toGig(r) : null;
}

export function saveGig(id: number | null, g: GigInput): number {
  const now = Date.now();
  const args = [
    g.club.trim(),
    g.startUtcMs,
    g.zone,
    g.localDate,
    g.localTime,
    g.lengthMin,
    JSON.stringify(g.preOffsetsMin),
    JSON.stringify(g.leftOffsetsMin),
    g.playlistId,
  ] as const;
  let gigId = id;
  if (gigId == null) {
    gigId = db().runSync(
      `INSERT INTO gigs (club, start_utc_ms, zone, local_date, local_time, length_min, pre_offsets, left_offsets, playlist_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...args,
      now,
      now,
    ).lastInsertRowId;
  } else {
    db().runSync(
      `UPDATE gigs SET club = ?, start_utc_ms = ?, zone = ?, local_date = ?, local_time = ?, length_min = ?, pre_offsets = ?, left_offsets = ?, playlist_id = ?, updated_at = ?
       WHERE id = ?`,
      ...args,
      now,
      gigId,
    );
  }
  notifyChanged();
  return gigId;
}

// ---------- Calendar mirror ----------

export function listCalendarLinks(): CalLinkedGig[] {
  return db()
    .getAllSync<GigRow>(`${GIG_SELECT}`)
    .map((r) => ({
      id: r.id,
      club: r.club,
      startUtcMs: r.start_utc_ms,
      lengthMin: r.length_min,
      calKey: r.cal_key,
      calCalendarId: r.cal_calendar_id,
      calClub: r.cal_club,
      calStartMs: r.cal_start_ms,
      calLen: r.cal_len,
    }));
}

export const DEFAULT_PRE_OFFSETS = [20, 10];
export const DEFAULT_LEFT_OFFSETS = [10, 5];

export interface CalendarApplyResult {
  created: number;
  updated: number;
  deleted: number;
}

/** Applies planCalendarSync's actions in one transaction. */
export function applyCalendarActions(
  actions: CalAction[],
  zone: string,
): CalendarApplyResult {
  const result: CalendarApplyResult = { created: 0, updated: 0, deleted: 0 };
  if (!actions.length) return result;
  const d = db();
  const now = Date.now();
  const linkSql = `cal_key = ?, cal_calendar_id = ?, cal_club = ?, cal_start_ms = ?, cal_len = ?`;
  d.withTransactionSync(() => {
    for (const a of actions) {
      if (a.kind === "delete") {
        d.runSync(
          "DELETE FROM gigs WHERE id = ? AND cal_key = ?",
          a.gigId,
          a.key,
        );
        result.deleted++;
        continue;
      }
      const cal = [
        a.key,
        a.calendarId,
        a.draft.club,
        a.draft.startUtcMs,
        a.draft.lengthMin,
      ] as const;
      if (a.kind === "create") {
        const local = inZone(a.draft.startUtcMs, zone);
        d.runSync(
          `INSERT INTO gigs (club, start_utc_ms, zone, local_date, local_time, length_min, pre_offsets, left_offsets, playlist_id, created_at, updated_at,
             cal_key, cal_calendar_id, cal_club, cal_start_ms, cal_len)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
          a.draft.club,
          a.draft.startUtcMs,
          zone,
          local.date,
          local.time,
          a.draft.lengthMin,
          JSON.stringify(DEFAULT_PRE_OFFSETS),
          JSON.stringify(DEFAULT_LEFT_OFFSETS),
          now,
          now,
          ...cal,
        );
        result.created++;
        continue;
      }
      if (a.kind === "link") {
        d.runSync(`UPDATE gigs SET ${linkSql} WHERE id = ?`, ...cal, a.gigId);
        continue;
      }
      // update: the fields the user didn't change follow the calendar.
      const p = a.patch;
      if (p.club != null)
        d.runSync("UPDATE gigs SET club = ? WHERE id = ?", p.club, a.gigId);
      if (p.lengthMin != null)
        d.runSync(
          "UPDATE gigs SET length_min = ? WHERE id = ?",
          p.lengthMin,
          a.gigId,
        );
      if (p.startUtcMs != null) {
        const local = inZone(p.startUtcMs, zone);
        d.runSync(
          "UPDATE gigs SET start_utc_ms = ?, zone = ?, local_date = ?, local_time = ? WHERE id = ?",
          p.startUtcMs,
          zone,
          local.date,
          local.time,
          a.gigId,
        );
      }
      d.runSync(
        `UPDATE gigs SET ${linkSql}, updated_at = ? WHERE id = ?`,
        ...cal,
        now,
        a.gigId,
      );
      if (Object.keys(p).length) result.updated++;
    }
  });
  notifyChanged();
  return result;
}

export function deleteGig(id: number) {
  // A calendar gig deleted here must not come back on the next sync.
  const key = db().getFirstSync<{ cal_key: string | null }>(
    "SELECT cal_key FROM gigs WHERE id = ?",
    id,
  )?.cal_key;
  if (key)
    writeJSON(KEYS.calendarIgnored, [
      ...new Set([...(readJSON<string[]>(KEYS.calendarIgnored) ?? []), key]),
    ]);
  db().runSync("DELETE FROM gigs WHERE id = ?", id);
  notifyChanged();
}

export function gigTrackIds(gigId: number): number[] {
  return db()
    .getAllSync<{ track_id: number }>(
      "SELECT track_id FROM gig_tracks WHERE gig_id = ? ORDER BY position",
      gigId,
    )
    .map((r) => r.track_id);
}

export function gigTracks(gigId: number): Track[] {
  return db()
    .getAllSync<TrackRow>(
      `SELECT ${TRACK_COLS} FROM gig_tracks gt JOIN tracks t ON t.id = gt.track_id WHERE gt.gig_id = ? ORDER BY gt.position`,
      gigId,
    )
    .map(toTrack);
}

function writePlan(gigId: number, trackIds: readonly number[]) {
  const d = db();
  d.runSync("DELETE FROM gig_tracks WHERE gig_id = ?", gigId);
  const stmt = d.prepareSync(
    "INSERT INTO gig_tracks (gig_id, position, track_id) VALUES (?, ?, ?)",
  );
  try {
    trackIds.forEach((t, i) => stmt.executeSync(gigId, i, t));
  } finally {
    stmt.finalizeSync();
  }
}

export function setGigPlan(gigId: number, trackIds: readonly number[]) {
  db().withTransactionSync(() => writePlan(gigId, trackIds));
  notifyChanged();
}

// ---------- Rekordbox import ----------

export interface ImportPreview {
  tracks: { insert: number; update: number; same: number; keptLocal: number };
  playlists: {
    key: string;
    name: string;
    pathLabel: string;
    trackCount: number;
    missing: number;
    isNew: boolean;
  }[];
}

function existingTracks(): ExistingTrack[] {
  return db()
    .getAllSync<TrackRow>(`SELECT ${TRACK_COLS} FROM tracks t`)
    .map((r) => ({ ...toTrack(r), fingerprint: r.fingerprint }));
}

/** Names typed by the user, keyed by the source playlist's key. Only name/path label change, never the key. */
export type PlaylistNames = Readonly<Record<string, string>>;

/** Display name and path label of a playlist: the typed name, or the original when it is empty. */
export function playlistDisplay(
  p: { path: string[]; name: string },
  names?: PlaylistNames,
): { name: string; pathLabel: string } {
  const name = names?.[playlistKey(p.path)]?.trim() || p.name;
  return { name, pathLabel: playlistPathLabel([...p.path.slice(0, -1), name]) };
}

function selected(lib: RbLibrary, keys: ReadonlySet<string>) {
  const playlists = lib.playlists.filter((p) => keys.has(playlistKey(p.path)));
  const seen = new Set<string>();
  const incoming = [];
  for (const p of playlists) {
    for (const id of p.trackIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      const t = lib.tracks.get(id);
      if (t) incoming.push(t);
    }
  }
  return { playlists, incoming };
}

export function previewImport(
  lib: RbLibrary,
  keys: ReadonlySet<string>,
  names?: PlaylistNames,
): ImportPreview {
  const { playlists, incoming } = selected(lib, keys);
  const plan = planMerge(existingTracks(), incoming);
  const known = new Set(
    db()
      .getAllSync<{ rb_key: string }>("SELECT rb_key FROM playlists")
      .map((r) => r.rb_key),
  );
  return {
    tracks: plan.counts,
    playlists: playlists.map((p) => ({
      key: playlistKey(p.path),
      ...playlistDisplay(p, names),
      trackCount: p.trackIds.length,
      missing: p.missing,
      isNew: !known.has(playlistKey(p.path)),
    })),
  };
}

export interface AffectedGig {
  gigId: number;
  club: string;
  playlistName: string;
  oldCount: number;
  newTrackIds: number[];
}

export interface ImportResult {
  tracks: ImportPreview["tracks"];
  playlistsNew: number;
  playlistsUpdated: number;
  /** Gigs whose plan was filled automatically (they had no plan yet). */
  filledGigs: number;
  /** Gigs with their own plan that differs from the re-imported playlist: ask. */
  affectedGigs: AffectedGig[];
}

/**
 * Imports the chosen playlists and their tracks in one transaction.
 * Gig plans are never overwritten here: a gig that already has a plan and
 * uses a re-imported playlist is returned in `affectedGigs` for the UI to ask.
 */
export function applyImport(
  lib: RbLibrary,
  keys: ReadonlySet<string>,
  names?: PlaylistNames,
): ImportResult {
  const { playlists, incoming } = selected(lib, keys);
  const d = db();
  const now = Date.now();
  const plan = planMerge(existingTracks(), incoming);
  let playlistsNew = 0;
  let playlistsUpdated = 0;
  let filledGigs = 0;
  const affectedGigs: AffectedGig[] = [];

  d.withTransactionSync(() => {
    const insert = d.prepareSync(
      `INSERT INTO tracks (fingerprint, title, artist, bpm, musical_key, duration_sec, location, source, locally_edited, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'rekordbox', 0, ?, ?)`,
    );
    const update = d.prepareSync(
      `UPDATE tracks SET fingerprint = ?, title = ?, artist = ?, bpm = ?, musical_key = ?, duration_sec = ?, location = ?, updated_at = ? WHERE id = ?`,
    );
    const ids: number[] = [];
    try {
      for (const a of plan.actions) {
        if (a.kind === "insert") {
          const t = a.incoming;
          ids.push(
            insert.executeSync(
              a.fingerprint,
              t.title,
              t.artist,
              t.bpm,
              t.key,
              t.durationSec,
              t.location,
              now,
              now,
            ).lastInsertRowId,
          );
        } else if (a.kind === "update") {
          const t = a.incoming;
          update.executeSync(
            a.fingerprint,
            t.title,
            t.artist,
            t.bpm,
            t.key,
            t.durationSec,
            t.location,
            now,
            a.id,
          );
          ids.push(a.id);
        } else {
          ids.push(a.id);
        }
      }
    } finally {
      insert.finalizeSync();
      update.finalizeSync();
    }

    const addEntry = d.prepareSync(
      "INSERT INTO playlist_tracks (playlist_id, position, track_id) VALUES (?, ?, ?)",
    );
    try {
      for (const p of playlists) {
        const key = playlistKey(p.path);
        const { name, pathLabel: label } = playlistDisplay(p, names);
        const found = d.getFirstSync<{ id: number }>(
          "SELECT id FROM playlists WHERE rb_key = ?",
          key,
        );
        let pid: number;
        if (found) {
          pid = found.id;
          d.runSync(
            "UPDATE playlists SET name = ?, path_label = ?, imported_at = ? WHERE id = ?",
            name,
            label,
            now,
            pid,
          );
          d.runSync("DELETE FROM playlist_tracks WHERE playlist_id = ?", pid);
          playlistsUpdated++;
        } else {
          pid = d.runSync(
            "INSERT INTO playlists (rb_key, name, path_label, imported_at) VALUES (?, ?, ?, ?)",
            key,
            name,
            label,
            now,
          ).lastInsertRowId;
          playlistsNew++;
        }
        const trackIds = p.trackIds.map(
          (rbId) => ids[plan.byTrackId.get(rbId)!],
        );
        trackIds.forEach((tid, i) => addEntry.executeSync(pid, i, tid));

        for (const g of d.getAllSync<{ id: number; club: string }>(
          "SELECT id, club FROM gigs WHERE playlist_id = ?",
          pid,
        )) {
          const current = gigTrackIds(g.id);
          if (current.length === 0) {
            if (trackIds.length) {
              writePlan(g.id, trackIds);
              filledGigs++;
            }
          } else if (plansDiffer(current, trackIds)) {
            affectedGigs.push({
              gigId: g.id,
              club: g.club,
              playlistName: name,
              oldCount: current.length,
              newTrackIds: trackIds,
            });
          }
        }
      }
    } finally {
      addEntry.finalizeSync();
    }
  });
  notifyChanged();
  return {
    tracks: plan.counts,
    playlistsNew,
    playlistsUpdated,
    filledGigs,
    affectedGigs,
  };
}

// ---------- Phone mixer queue ----------

export interface MixerTrack {
  id: number;
  /** File name inside Documents/mixer. */
  file: string;
  title: string;
  artist: string;
  durationSec: number | null;
  bpm: number | null;
  key: string | null;
  gridStartSec: number;
  cues: Cue[];
}

interface MixerRow {
  id: number;
  file: string;
  title: string;
  artist: string;
  duration_sec: number | null;
  bpm: number | null;
  musical_key: string | null;
  grid_start_sec: number;
  cues: string;
}

function parseCues(json: string): Cue[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? (v.filter((c) => c && typeof c.slot === "number" && typeof c.positionSec === "number") as Cue[]) : [];
  } catch {
    return [];
  }
}

export function listMixerTracks(): MixerTrack[] {
  return db()
    .getAllSync<MixerRow>("SELECT id, file, title, artist, duration_sec, bpm, musical_key, grid_start_sec, cues FROM mixer_tracks ORDER BY position, id")
    .map((r) => ({
      id: r.id,
      file: r.file,
      title: r.title,
      artist: r.artist,
      durationSec: r.duration_sec,
      bpm: r.bpm,
      key: r.musical_key,
      gridStartSec: r.grid_start_sec,
      cues: parseCues(r.cues),
    }));
}

export function addMixerTrack(t: { file: string; title: string; artist: string }): number {
  const next = db().getFirstSync<{ p: number | null }>("SELECT MAX(position) AS p FROM mixer_tracks")?.p ?? -1;
  const r = db().runSync(
    "INSERT INTO mixer_tracks (file, title, artist, position, created_at) VALUES (?, ?, ?, ?, ?)",
    t.file,
    t.title,
    t.artist,
    next + 1,
    Date.now(),
  );
  notifyChanged();
  return r.lastInsertRowId;
}

export function updateMixerTrack(
  id: number,
  patch: Partial<{ title: string; artist: string; durationSec: number; bpm: number | null; key: string | null; gridStartSec: number; cues: Cue[] }>,
) {
  const sets: string[] = [];
  const args: (string | number | null)[] = [];
  const add = (col: string, v: string | number | null) => {
    sets.push(`${col} = ?`);
    args.push(v);
  };
  if (patch.title !== undefined) add("title", patch.title);
  if (patch.artist !== undefined) add("artist", patch.artist);
  if (patch.durationSec !== undefined) add("duration_sec", patch.durationSec);
  if (patch.bpm !== undefined) add("bpm", patch.bpm);
  if (patch.key !== undefined) add("musical_key", patch.key);
  if (patch.gridStartSec !== undefined) add("grid_start_sec", patch.gridStartSec);
  if (patch.cues !== undefined) add("cues", JSON.stringify(patch.cues));
  if (sets.length === 0) return;
  db().runSync(`UPDATE mixer_tracks SET ${sets.join(", ")} WHERE id = ?`, ...args, id);
  notifyChanged();
}

/** Removes the queue entry; returns its file name so the caller can delete the copy. */
export function removeMixerTrack(id: number): string | null {
  const row = db().getFirstSync<{ file: string }>("SELECT file FROM mixer_tracks WHERE id = ?", id);
  db().runSync("DELETE FROM mixer_tracks WHERE id = ?", id);
  notifyChanged();
  return row?.file ?? null;
}
