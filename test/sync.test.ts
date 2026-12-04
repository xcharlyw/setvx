/// <reference types="node" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { endMs } from "../src/domain/timer";
import {
  emptyLive,
  encodePhoneState,
  hasLiveChanges,
  MAX_PAYLOAD_BYTES,
  newerLive,
  pickWatchGig,
  runForGig,
  syncGigFrom,
  type GigSource,
  type LiveState,
  type PhoneState,
  type TrackSource,
} from "../src/domain/sync";
const vectors = JSON.parse(readFileSync(join(__dirname, "..", "test-vectors", "sync.json"), "utf8")) as {
  gigSource: GigSource;
  trackSources: TrackSource[];
  phoneState: PhoneState;
};

describe("sync format", () => {
  it("builds exactly the vector payload", () => {
    const gig = syncGigFrom(vectors.gigSource, vectors.trackSources);
    expect(gig).toEqual(vectors.phoneState.gig);
    const state: PhoneState = { ...vectors.phoneState, gig };
    expect(JSON.parse(encodePhoneState(state))).toEqual(vectors.phoneState);
  });

  it("applies live state to the run: same end instant on both devices", () => {
    const gig = vectors.phoneState.gig!;
    const run = runForGig(gig, vectors.phoneState.live);
    expect(endMs(run)).toBe(gig.plannedStartMs + gig.durationMs + 300_000);
    // Live state for another gig is ignored.
    expect(runForGig(gig, { ...vectors.phoneState.live!, gigId: "gig-1" }).adjustMs).toBe(0);
  });

  it("keeps the newer live change", () => {
    const a: LiveState = { gigId: "g", actualStartMs: null, adjustMs: 300_000, stoppedAtMs: null, editedAtMs: 10 };
    const b: LiveState = { ...a, adjustMs: 0, actualStartMs: 5, editedAtMs: 20 };
    expect(newerLive(a, b)).toBe(b);
    expect(newerLive(b, a)).toBe(b);
    expect(newerLive(a, { ...b, editedAtMs: 10 })).toBe(a);
    expect(newerLive(null, a)).toBe(a);
    expect(newerLive(a, { ...b, gigId: "x" })).toBe(a);
    expect(hasLiveChanges(a)).toBe(true);
    expect(hasLiveChanges({ ...a, adjustMs: 0 })).toBe(false);
  });

  it("trims very long plans to fit WatchConnectivity", () => {
    const gig = syncGigFrom(
      vectors.gigSource,
      Array.from({ length: 2000 }, (_, i) => ({ title: `Track number ${i} with a long title`, artist: "Somebody", bpm: 128, key: "8A", durationSec: 300 })),
    );
    const json = encodePhoneState({ ...vectors.phoneState, gig });
    expect(json.length).toBeLessThanOrEqual(MAX_PAYLOAD_BYTES);
    const back = JSON.parse(json) as PhoneState;
    expect(back.gig!.tracks.length).toBeGreaterThan(100);
    expect(back.gig!.tracks[0].t).toBe("Track number 0 with a long title");
  });
});

describe("live state and alerts", () => {
  it("a late start from the watch moves the time-left alerts and cancels pre-start on the iPhone too", async () => {
    const { planAlerts } = await import("../src/domain/alerts");
    const gig = vectors.phoneState.gig!;
    const late = gig.plannedStartMs + 7 * 60_000;
    const run = runForGig(gig, { gigId: gig.id, actualStartMs: late, adjustMs: 0, stoppedAtMs: null, editedAtMs: late });
    const plan = planAlerts(run, late);
    expect(plan.map((a) => a.id)).toEqual(["left-10", "left-5"]);
    expect(plan[0].fireAtMs).toBe(late + gig.durationMs - 10 * 60_000);
  });
});

describe("pickWatchGig", () => {
  const M = 60_000;
  const now = Date.UTC(2026, 11, 12, 20, 0);
  const g = (id: number, startUtcMs: number, lengthMin = 60) => ({ id, startUtcMs, lengthMin });
  const none = () => null;
  it("picks the next upcoming gig", () => {
    expect(pickWatchGig([g(2, now + 300 * M), g(1, now + 60 * M)], none, now)).toEqual({ gigId: 1, recheckAtMs: now + 180 * M });
  });
  it("keeps a running set (and its overtime grace) before the next one", () => {
    expect(pickWatchGig([g(1, now - 90 * M, 60), g(2, now + 60 * M)], none, now).gigId).toBe(1);
    expect(pickWatchGig([g(1, now - 130 * M, 60), g(2, now + 60 * M)], none, now).gigId).toBe(2);
  });
  it("uses late start and +5 from the live state, and skips stopped sets", () => {
    const live = (adj: Partial<LiveState>) => () => ({ ...emptyLive("gig-1"), ...adj });
    expect(pickWatchGig([g(1, now - 130 * M, 60)], live({ adjustMs: 20 * M }), now).gigId).toBe(1);
    expect(pickWatchGig([g(1, now - 30 * M, 60)], live({ stoppedAtMs: now - M }), now).gigId).toBeNull();
  });
  it("returns null without gigs", () => {
    expect(pickWatchGig([], none, now)).toEqual({ gigId: null, recheckAtMs: null });
  });
});
