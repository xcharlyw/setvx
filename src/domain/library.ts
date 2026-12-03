/**
 * Track identity and re-import planning (pure; the SQLite layer applies it).
 *
 * A re-import must never duplicate a track: an incoming track matches an
 * existing one by file location first, then by fingerprint
 * (artist | title | duration). Matched tracks get Rekordbox's newer BPM/key/…
 * unless the user edited that track in SetVX ("locally edited" wins).
 */
import type { RbTrack } from "./rekordbox";

export interface TrackFields {
  title: string;
  artist: string;
  bpm: number | null;
  key: string | null;
  durationSec: number | null;
}

export interface ExistingTrack extends TrackFields {
  id: number;
  fingerprint: string;
  location: string | null;
  locallyEdited: boolean;
}

export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Durations within the same 2-second bucket count as equal. */
export function fingerprint(t: { title: string; artist: string; durationSec: number | null }): string {
  const d = t.durationSec == null ? "" : String(Math.floor(t.durationSec / 2));
  return `${normalizeText(t.artist)}|${normalizeText(t.title)}|${d}`;
}

export type MergeAction =
  | { kind: "insert"; incoming: RbTrack; fingerprint: string }
  | { kind: "update"; id: number; incoming: RbTrack; fingerprint: string; changed: (keyof TrackFields | "location")[] }
  | { kind: "same"; id: number }
  /** Matched, Rekordbox has other data, but the user's own edit is kept. */
  | { kind: "keptLocal"; id: number };

export interface MergePlan {
  actions: MergeAction[];
  /** Rekordbox TrackID → action index, to resolve playlist entries. */
  byTrackId: Map<string, number>;
  counts: { insert: number; update: number; same: number; keptLocal: number };
}

const FIELDS: (keyof TrackFields)[] = ["title", "artist", "bpm", "key", "durationSec"];

export function planMerge(existing: ExistingTrack[], incoming: RbTrack[]): MergePlan {
  const byLocation = new Map<string, ExistingTrack>();
  const byFp = new Map<string, ExistingTrack>();
  for (const e of existing) {
    if (e.location) byLocation.set(e.location, e);
    if (!byFp.has(e.fingerprint)) byFp.set(e.fingerprint, e);
  }
  const actions: MergeAction[] = [];
  const byTrackId = new Map<string, number>();
  const counts = { insert: 0, update: 0, same: 0, keptLocal: 0 };
  // Two incoming tracks with the same identity (Rekordbox duplicates) map to one row.
  const seenFp = new Map<string, number>();

  for (const t of incoming) {
    if (byTrackId.has(t.trackId)) continue;
    const fp = fingerprint(t);
    const match = (t.location ? byLocation.get(t.location) : undefined) ?? byFp.get(fp);
    if (!match) {
      const dup = seenFp.get(fp);
      if (dup != null) {
        byTrackId.set(t.trackId, dup);
        continue;
      }
      actions.push({ kind: "insert", incoming: t, fingerprint: fp });
      counts.insert++;
      seenFp.set(fp, actions.length - 1);
      byTrackId.set(t.trackId, actions.length - 1);
      continue;
    }
    const changed: (keyof TrackFields | "location")[] = FIELDS.filter((f) => t[f] !== match[f]);
    if (t.location && t.location !== match.location) changed.push("location");
    let action: MergeAction;
    if (changed.length === 0) {
      action = { kind: "same", id: match.id };
      counts.same++;
    } else if (match.locallyEdited) {
      action = { kind: "keptLocal", id: match.id };
      counts.keptLocal++;
    } else {
      action = { kind: "update", id: match.id, incoming: t, fingerprint: fp, changed };
      counts.update++;
    }
    actions.push(action);
    byTrackId.set(t.trackId, actions.length - 1);
  }
  return { actions, byTrackId, counts };
}

/** Do two ordered track-id lists differ? */
export function plansDiffer(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return true;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return true;
  return false;
}

/** "5:07" */
export function formatDuration(sec: number | null): string {
  if (sec == null) return "–:––";
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? "0" : ""}${r}`;
}

/** "5:07" / "307" / "5m07" → seconds, or null. */
export function parseDuration(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const m = /^(\d{1,3}):([0-5]\d)$/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  if (/^\d{1,5}$/.test(t)) return Number(t);
  return null;
}

export function sumDuration(tracks: { durationSec: number | null }[]): number {
  return tracks.reduce((s, t) => s + (t.durationSec ?? 0), 0);
}
