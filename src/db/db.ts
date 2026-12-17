/**
 * The on-device SQLite database (tracks, playlists, gigs, plans). Nothing is
 * sent anywhere. Schema changes go through MIGRATIONS (PRAGMA user_version).
 */
import { useCallback, useSyncExternalStore } from "react";
import { openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";

const MIGRATIONS: string[] = [
  `
  CREATE TABLE tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fingerprint TEXT NOT NULL,
    title TEXT NOT NULL,
    artist TEXT NOT NULL DEFAULT '',
    bpm REAL,
    musical_key TEXT,
    duration_sec INTEGER,
    location TEXT,
    source TEXT NOT NULL,
    locally_edited INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX tracks_fingerprint ON tracks(fingerprint);
  CREATE INDEX tracks_location ON tracks(location);

  CREATE TABLE playlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rb_key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    path_label TEXT NOT NULL,
    imported_at INTEGER NOT NULL
  );
  CREATE TABLE playlist_tracks (
    playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    PRIMARY KEY (playlist_id, position)
  );

  CREATE TABLE gigs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    club TEXT NOT NULL,
    start_utc_ms INTEGER NOT NULL,
    zone TEXT NOT NULL,
    local_date TEXT NOT NULL,
    local_time TEXT NOT NULL,
    length_min INTEGER NOT NULL,
    pre_offsets TEXT NOT NULL,
    left_offsets TEXT NOT NULL,
    playlist_id INTEGER REFERENCES playlists(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE gig_tracks (
    gig_id INTEGER NOT NULL REFERENCES gigs(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    PRIMARY KEY (gig_id, position)
  );
  CREATE INDEX gig_tracks_track ON gig_tracks(track_id);
  CREATE INDEX playlist_tracks_track ON playlist_tracks(track_id);
  `,
  // 2: gigs mirrored from the iPhone Calendar (src/domain/calendarSync.ts).
  `
  ALTER TABLE gigs ADD COLUMN cal_key TEXT;
  ALTER TABLE gigs ADD COLUMN cal_calendar_id TEXT;
  ALTER TABLE gigs ADD COLUMN cal_club TEXT;
  ALTER TABLE gigs ADD COLUMN cal_start_ms INTEGER;
  ALTER TABLE gigs ADD COLUMN cal_len INTEGER;
  CREATE INDEX gigs_cal_key ON gigs(cal_key);
  `,
  // 3: playlist prep — own energy rating (1–10) and cues (main cue + hotcues).
  `
  ALTER TABLE tracks ADD COLUMN energy INTEGER;
  CREATE TABLE cues (
    track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    slot INTEGER NOT NULL,
    position_sec REAL NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (track_id, slot)
  );
  `,
  // 4: phone mixer — audio files copied into Documents/mixer (file name only,
  // the container path changes between app updates), queue order, cues as JSON.
  `
  CREATE TABLE mixer_tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file TEXT NOT NULL,
    title TEXT NOT NULL,
    artist TEXT NOT NULL DEFAULT '',
    duration_sec REAL,
    bpm REAL,
    musical_key TEXT,
    grid_start_sec REAL NOT NULL DEFAULT 0,
    cues TEXT NOT NULL DEFAULT '[]',
    position INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  `,
];

let instance: SQLiteDatabase | null = null;

export function db(): SQLiteDatabase {
  if (instance) return instance;
  const d = openDatabaseSync("setvx.db");
  d.execSync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  const row = d.getFirstSync<{ user_version: number }>("PRAGMA user_version");
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    const sql = MIGRATIONS[version];
    const next = version + 1;
    d.withTransactionSync(() => {
      d.execSync(sql);
      d.execSync(`PRAGMA user_version = ${next}`);
    });
    version = next;
  }
  instance = d;
  return d;
}

// --- Change notification: screens re-query after any write. ---

let revision = 0;
const listeners = new Set<() => void>();

export function notifyChanged() {
  revision++;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Called after every database write (e.g. to keep the Watch in step). */
export const subscribeDbChanges = subscribe;

const cache = new Map<string, { revision: number; value: unknown }>();

/**
 * Runs `query` (synchronous SQL) and re-runs it after any write.
 * `key` must identify the query and its arguments, e.g. `gig:12`.
 */
export function useDbQuery<T>(key: string, query: () => T): T {
  const getSnapshot = useCallback(() => {
    const hit = cache.get(key);
    if (hit && hit.revision === revision) return hit.value as T;
    const value = query();
    cache.set(key, { revision, value });
    return value;
  }, [key, query]);
  return useSyncExternalStore(subscribe, getSnapshot);
}
