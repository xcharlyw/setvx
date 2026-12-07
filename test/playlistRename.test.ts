/// <reference types="node" />
/* eslint-disable import/first -- imports must come after vi.mock() */
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

// expo-sqlite on a real (in-memory) SQLite so the repository runs unchanged.
vi.mock("expo-sqlite", () => {
  type Param = string | number | null;
  const wrap = (raw: DatabaseSync) => ({
    execSync: (sql: string) => raw.exec(sql),
    getFirstSync: (sql: string, ...p: Param[]) =>
      raw.prepare(sql).get(...p) ?? null,
    getAllSync: (sql: string, ...p: Param[]) => raw.prepare(sql).all(...p),
    runSync: (sql: string, ...p: Param[]) => {
      const r = raw.prepare(sql).run(...p);
      return {
        lastInsertRowId: Number(r.lastInsertRowid),
        changes: Number(r.changes),
      };
    },
    withTransactionSync: (fn: () => void) => {
      raw.exec("BEGIN");
      try {
        fn();
        raw.exec("COMMIT");
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
    prepareSync: (sql: string) => {
      const stmt = raw.prepare(sql);
      return {
        executeSync: (...p: Param[]) => {
          const r = stmt.run(...p);
          return {
            lastInsertRowId: Number(r.lastInsertRowid),
            changes: Number(r.changes),
          };
        },
        finalizeSync: () => {},
      };
    },
  });
  return { openDatabaseSync: () => wrap(new DatabaseSync(":memory:")) };
});
vi.mock("expo-sqlite/kv-store", () => ({
  Storage: {
    getItemSync: () => null,
    setItemSync: () => {},
    removeItemSync: () => {},
  },
}));

import { db } from "../src/db/db";
import {
  applyImport,
  listPlaylists,
  playlistDisplay,
  previewImport,
  renamePlaylist,
} from "../src/db/repo";
import {
  playlistKey,
  type RbLibrary,
  type RbPlaylist,
  type RbTrack,
} from "../src/domain/rekordbox";

function track(id: string): RbTrack {
  return {
    trackId: id,
    title: `Song ${id}`,
    artist: "Artist",
    bpm: 128,
    key: "8A",
    durationSec: 300,
    location: `file:///${id}.mp3`,
  };
}
function lib(playlists: Pick<RbPlaylist, "path" | "trackIds">[]): RbLibrary {
  const ids = [...new Set(playlists.flatMap((p) => p.trackIds))];
  return {
    product: "rekordbox",
    version: null,
    tracks: new Map(ids.map((i) => [i, track(i)])),
    playlists: playlists.map((p) => ({
      ...p,
      name: p.path[p.path.length - 1],
      missing: 0,
    })),
  };
}
const keysOf = (l: RbLibrary) =>
  new Set(l.playlists.map((p) => playlistKey(p.path)));
const rows = () =>
  db().getAllSync<{ rb_key: string; name: string; path_label: string }>(
    "SELECT rb_key, name, path_label FROM playlists ORDER BY id",
  );

beforeEach(() => {
  db().execSync(
    "DELETE FROM gig_tracks; DELETE FROM gigs; DELETE FROM playlist_tracks; DELETE FROM playlists; DELETE FROM tracks;",
  );
});

describe("renaming a playlist while importing", () => {
  const warmup = lib([{ path: ["Gigs", "Warmup"], trackIds: ["1", "2"] }]);
  const key = playlistKey(["Gigs", "Warmup"]);

  it("keeps the source key and only changes name and path label", () => {
    applyImport(warmup, keysOf(warmup), { [key]: "Opening set" });
    expect(rows()).toEqual([
      { rb_key: key, name: "Opening set", path_label: "Gigs / Opening set" },
    ]);
  });

  it("re-importing an already imported playlist under a new name updates it (no duplicate)", () => {
    applyImport(warmup, keysOf(warmup));
    const first = listPlaylists()[0].id;
    const again = lib([
      { path: ["Gigs", "Warmup"], trackIds: ["1", "2", "3"] },
    ]);

    expect(
      previewImport(again, keysOf(again), { [key]: "Opening set" })
        .playlists[0],
    ).toMatchObject({ key, name: "Opening set", isNew: false });
    const r = applyImport(again, keysOf(again), { [key]: "Opening set" });

    expect(r.playlistsNew).toBe(0);
    expect(r.playlistsUpdated).toBe(1);
    const list = listPlaylists();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: first,
      name: "Opening set",
      trackCount: 3,
    });
  });

  it("gigs on the renamed playlist keep it and get the update prompt", () => {
    applyImport(warmup, keysOf(warmup));
    const pid = listPlaylists()[0].id;
    db().runSync(
      "INSERT INTO gigs (club, start_utc_ms, zone, local_date, local_time, length_min, pre_offsets, left_offsets, playlist_id, created_at, updated_at) VALUES ('Club', 0, 'UTC', '2030-01-01', '20:00', 60, '[]', '[]', ?, 0, 0)",
      pid,
    );
    const again = lib([
      { path: ["Gigs", "Warmup"], trackIds: ["1", "2", "3"] },
    ]);
    // The gig had an empty plan, so it is filled from the playlist; the link is still the first copy.
    const r = applyImport(again, keysOf(again), { [key]: "Opening set" });
    expect(r.filledGigs).toBe(1);
    expect(
      db().getFirstSync<{ playlist_id: number }>("SELECT playlist_id FROM gigs")
        ?.playlist_id,
    ).toBe(pid);
  });

  it("importing again under the Rekordbox name never makes a third copy", () => {
    applyImport(warmup, keysOf(warmup), { [key]: "Opening set" });
    applyImport(warmup, keysOf(warmup), { [key]: "Opening set" });
    applyImport(warmup, keysOf(warmup));
    expect(rows()).toHaveLength(1);
    expect(rows()[0].name).toBe("Warmup");
  });

  it("two playlists renamed to the same name stay two playlists", () => {
    const two = lib([
      { path: ["Gigs", "A"], trackIds: ["1"] },
      { path: ["Gigs", "B"], trackIds: ["2"] },
    ]);
    applyImport(two, keysOf(two), {
      [playlistKey(["Gigs", "A"])]: "Set",
      [playlistKey(["Gigs", "B"])]: "Set",
    });
    expect(rows().map((r) => r.rb_key)).toEqual([
      playlistKey(["Gigs", "A"]),
      playlistKey(["Gigs", "B"]),
    ]);
    expect(rows().map((r) => r.name)).toEqual(["Set", "Set"]);
  });

  it("the preview status follows the key, so equal names in different folders are told apart", () => {
    const l = lib([
      { path: ["Friday", "Warmup"], trackIds: ["1"] },
      { path: ["Saturday", "Warmup"], trackIds: ["2"] },
    ]);
    applyImport(l, new Set([playlistKey(["Friday", "Warmup"])]));
    const p = previewImport(l, keysOf(l)).playlists;
    expect(
      p.find((x) => x.key === playlistKey(["Friday", "Warmup"]))?.isNew,
    ).toBe(false);
    expect(
      p.find((x) => x.key === playlistKey(["Saturday", "Warmup"]))?.isNew,
    ).toBe(true);
  });

  it("an empty or blank rename falls back to the original name", () => {
    expect(
      playlistDisplay(
        { path: ["Gigs", "Warmup"], name: "Warmup" },
        { [key]: "   " },
      ),
    ).toEqual({ name: "Warmup", pathLabel: "Gigs / Warmup" });
    applyImport(warmup, keysOf(warmup), { [key]: "" });
    expect(rows()[0].name).toBe("Warmup");
  });
});

describe("renaming on the playlist screen", () => {
  it("keeps the key, ignores an empty name", () => {
    const l = lib([{ path: ["Gigs", "Warmup"], trackIds: ["1"] }]);
    applyImport(l, keysOf(l));
    const id = listPlaylists()[0].id;
    renamePlaylist(id, "  Opening set ");
    renamePlaylist(id, "   ");
    expect(rows()).toEqual([
      {
        rb_key: playlistKey(["Gigs", "Warmup"]),
        name: "Opening set",
        path_label: "Gigs / Opening set",
      },
    ]);
  });
});
