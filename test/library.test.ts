import { describe, expect, it } from "vitest";

import { fingerprint, formatDuration, parseDuration, planMerge, plansDiffer, type ExistingTrack } from "../src/domain/library";
import type { RbTrack } from "../src/domain/rekordbox";

const rb = (o: Partial<RbTrack> & { trackId: string }): RbTrack => ({
  title: "T" + o.trackId,
  artist: "A",
  bpm: 128,
  key: "8A",
  durationSec: 300,
  location: `file://localhost/${o.trackId}.mp3`,
  ...o,
});

const ex = (o: Partial<ExistingTrack> & { id: number; title: string }): ExistingTrack => {
  const base = { artist: "A", bpm: 128, key: "8A", durationSec: 300, location: null, locallyEdited: false, ...o };
  return { ...base, fingerprint: fingerprint(base) };
};

describe("fingerprint", () => {
  it("ignores case, accents and spacing; buckets duration", () => {
    expect(fingerprint({ title: "Café  Del Mar", artist: "ENERGY 52", durationSec: 300 })).toBe(
      fingerprint({ title: "cafe del mar", artist: "Energy 52 ", durationSec: 301 }),
    );
    expect(fingerprint({ title: "x", artist: "y", durationSec: 300 })).not.toBe(fingerprint({ title: "x", artist: "y", durationSec: 310 }));
  });
});

describe("planMerge", () => {
  it("inserts new tracks and never duplicates on re-import", () => {
    const first = planMerge([], [rb({ trackId: "1" }), rb({ trackId: "2" })]);
    expect(first.counts).toEqual({ insert: 2, update: 0, same: 0, keptLocal: 0 });
    const existing = [
      ex({ id: 10, title: "T1", location: "file://localhost/1.mp3" }),
      ex({ id: 11, title: "T2", location: "file://localhost/2.mp3" }),
    ];
    const again = planMerge(existing, [rb({ trackId: "1" }), rb({ trackId: "2" })]);
    expect(again.counts).toEqual({ insert: 0, update: 0, same: 2, keptLocal: 0 });
  });

  it("matches by location even when the title changed, and updates", () => {
    const existing = [ex({ id: 10, title: "Old name", location: "file://localhost/1.mp3" })];
    const p = planMerge(existing, [rb({ trackId: "1", title: "New name", bpm: 130 })]);
    expect(p.actions[0]).toMatchObject({ kind: "update", id: 10, changed: ["title", "bpm"] });
  });

  it("matches a manual track by fingerprint", () => {
    const existing = [ex({ id: 5, title: "T7", location: null, bpm: null })];
    const p = planMerge(existing, [rb({ trackId: "7" })]);
    expect(p.actions[0]).toMatchObject({ kind: "update", id: 5, changed: ["bpm", "location"] });
  });

  it("keeps the user's own edits", () => {
    const existing = [ex({ id: 10, title: "T1", bpm: 127, location: "file://localhost/1.mp3", locallyEdited: true })];
    const p = planMerge(existing, [rb({ trackId: "1" })]);
    expect(p.actions[0]).toEqual({ kind: "keptLocal", id: 10 });
  });

  it("folds Rekordbox duplicates into one row", () => {
    const p = planMerge([], [rb({ trackId: "1", location: "file://a" }), rb({ trackId: "2", title: "T1", location: "file://b" })]);
    expect(p.counts.insert).toBe(1);
    expect(p.byTrackId.get("1")).toBe(p.byTrackId.get("2"));
  });
});

describe("helpers", () => {
  it("compares plans and formats durations", () => {
    expect(plansDiffer([1, 2], [1, 2])).toBe(false);
    expect(plansDiffer([1, 2], [2, 1])).toBe(true);
    expect(plansDiffer([1], [1, 2])).toBe(true);
    expect(formatDuration(307)).toBe("5:07");
    expect(formatDuration(null)).toBe("–:––");
    expect(parseDuration("5:07")).toBe(307);
    expect(parseDuration("307")).toBe(307);
    expect(parseDuration("5:7")).toBeNull();
    expect(parseDuration("")).toBeNull();
  });
});

describe("demo library", () => {
  it("is a valid 16-track playlist that never duplicates on re-add", async () => {
    const { demoLibrary } = await import("../src/lib/demoLibrary");
    const lib = demoLibrary();
    expect(lib.playlists[0].trackIds.length).toBe(16);
    const incoming = [...lib.tracks.values()];
    expect(planMerge([], incoming).counts.insert).toBe(16);
    const existing = incoming.map((t, i) => ({ id: i + 1, ...t, fingerprint: fingerprint(t), locallyEdited: false }));
    expect(planMerge(existing, incoming).counts).toEqual({ insert: 0, update: 0, same: 16, keptLocal: 0 });
  });
});
