import { describe, expect, it } from "vitest";

import { crossfaderGains } from "../src/domain/crossfader";
import { clampPosition, nextFreeSlot, setCue, snapToBeat, HOTCUE_SLOTS } from "../src/domain/cues";
import { syncRate } from "../src/domain/deckSync";
import {
  PITCH_RANGES,
  deckGains,
  effectiveBpm,
  faderFromPitchPercent,
  pitchPercentFromFader,
  playStart,
  pressCue,
  pressHotcue,
  rateFromPitch,
  type TransportInput,
} from "../src/domain/mixer";
import { orderTracks, type OrderTrack } from "../src/domain/playlistOrder";

const base: TransportInput = { playing: false, positionSec: 0, durationSec: 100, cues: [], bpm: 120, gridStartSec: 0 };

describe("crossfader curves", () => {
  it("are monotonic across the travel and stay within 0..1", () => {
    for (const c of ["smooth", "sharp", "linear"] as const) {
      let prev = crossfaderGains(-1, c);
      for (let i = -99; i <= 100; i++) {
        const g = crossfaderGains(i / 100, c);
        expect(g.a).toBeLessThanOrEqual(prev.a + 1e-12);
        expect(g.b).toBeGreaterThanOrEqual(prev.b - 1e-12);
        for (const v of [g.a, g.b]) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
        prev = g;
      }
    }
  });
  it("are symmetric around the centre", () => {
    for (const c of ["smooth", "sharp", "linear"] as const) {
      for (const p of [0.1, 0.5, 0.93]) {
        const l = crossfaderGains(-p, c);
        const r = crossfaderGains(p, c);
        expect(l.a).toBeCloseTo(r.b, 9);
        expect(l.b).toBeCloseTo(r.a, 9);
      }
    }
  });
  it("smooth is -3 dB per deck at the centre; infinities clamp to the ends", () => {
    expect(crossfaderGains(0).a).toBeCloseTo(Math.SQRT1_2, 9);
    expect(crossfaderGains(Infinity)).toEqual(crossfaderGains(0));
    expect(crossfaderGains(-Infinity)).toEqual(crossfaderGains(0));
  });
  it("deckGains: zero volume silences a deck, NaN crossfader = centre", () => {
    expect(deckGains(0, 1, 0, "sharp").a).toBe(0);
    expect(deckGains(1, 1, NaN)).toEqual(deckGains(1, 1, 0));
    expect(deckGains(1, 0.5, 0.7, "sharp").b).toBe(0.5);
  });
});

describe("syncRate at the pitch limits", () => {
  it("is inside the range exactly on each limit and outside just beyond", () => {
    for (const range of PITCH_RANGES) {
      const on = syncRate(100 * (1 + range / 100), 100, range)!;
      expect(on.pitchPercent).toBe(range);
      expect(on.withinRange).toBe(true);
      const off = syncRate(100 * (1 + (range + 0.5) / 100), 100, range)!;
      expect(off.withinRange).toBe(false);
      const under = syncRate(100 * (1 - range / 100), 100, range)!;
      expect(under.pitchPercent).toBe(-range);
      expect(under.withinRange).toBe(true);
    }
  });
  it("rate × follower BPM × multiple reproduces the master BPM", () => {
    for (const [m, f] of [[128, 125], [174, 87], [90, 181], [100, 100], [60, 240]]) {
      const r = syncRate(m, f)!;
      expect(r.resultingBpm).toBeCloseTo(m, 9);
      expect(r.rate).toBeGreaterThan(0);
    }
  });
  it("prefers the unchanged multiple on a tie and rejects negative input", () => {
    expect(syncRate(100, 100)!.multiple).toBe(1);
    expect(syncRate(-5, 100)).toBeNull();
    expect(syncRate(100, -5)).toBeNull();
  });
  it("round-trips through the fader inside the range", () => {
    const r = syncRate(128, 125)!;
    const range = PITCH_RANGES.find((x) => Math.abs(r.pitchPercent) <= x)!;
    const fader = faderFromPitchPercent(r.pitchPercent, range);
    expect(pitchPercentFromFader(fader, range)).toBeCloseTo(r.pitchPercent, 2);
  });
  it("the fader clamps an out-of-range percent to the widest range", () => {
    const widest = PITCH_RANGES[PITCH_RANGES.length - 1];
    const f = faderFromPitchPercent(50, widest);
    expect(f).toBe(1);
    expect(pitchPercentFromFader(f, widest)).toBe(widest);
    expect(faderFromPitchPercent(5, 0)).toBe(0);
  });
  it("pitch fader clamps and heard BPM follows the rate", () => {
    expect(pitchPercentFromFader(NaN, 8)).toBe(0);
    expect(pitchPercentFromFader(5, 16)).toBe(16);
    expect(effectiveBpm(125, rateFromPitch(pitchPercentFromFader(1, 8)))).toBeCloseTo(135, 9);
    expect(effectiveBpm(0, 1)).toBeNull();
    expect(effectiveBpm(null, 1)).toBeNull();
  });
});

describe("cue / hotcue limits", () => {
  it("clampPosition handles NaN, Infinity and zero / null duration", () => {
    expect(clampPosition(NaN, 100)).toBe(0);
    expect(clampPosition(Infinity, 100)).toBe(0);
    expect(clampPosition(50, 0)).toBe(50);
    expect(clampPosition(50, null)).toBe(50);
  });
  it("snapToBeat stays inside the track once clamped", () => {
    const s = (p: number) => clampPosition(snapToBeat(p, 120, 0), 10);
    expect(s(9.9)).toBe(10);
    expect(s(-0.2)).toBe(0);
  });
  it("accepts the first and last slots, rejects NaN", () => {
    expect(setCue([], -1, 1, 10)).toHaveLength(1);
    expect(setCue([], HOTCUE_SLOTS - 1, 1, 10)).toHaveLength(1);
    expect(() => setCue([], NaN, 1, 10)).toThrow(RangeError);
  });
  it("labels are trimmed and cut to 32 characters", () => {
    expect(setCue([], 0, 1, 10, `  ${"x".repeat(40)}  `)[0].label).toHaveLength(32);
  });
  it("nextFreeSlot fills gaps", () => {
    const c = [setCue([], 0, 1, 10)[0], setCue([], 2, 1, 10)[0]];
    expect(nextFreeSlot(c)).toBe(1);
  });
  it("pressHotcue: only the four phone slots; empty sets (snapped, clamped), set jumps", () => {
    expect(() => pressHotcue(base, 4)).toThrow(RangeError);
    expect(() => pressHotcue(base, -1)).toThrow(RangeError);
    expect(() => pressHotcue(base, 1.5)).toThrow(RangeError);
    const set = pressHotcue({ ...base, positionSec: 99.9 }, 3);
    expect(set.seekTo).toBeUndefined();
    expect(set.cues.find((c) => c.slot === 3)!.positionSec).toBe(100);
    const jump = pressHotcue({ ...base, cues: set.cues, positionSec: 5 }, 3);
    expect(jump.seekTo).toBe(100);
    expect(jump.cues).toEqual(set.cues);
  });
  it("pressCue: set while stopped, return-and-pause while playing, no change on the cue", () => {
    const set = pressCue({ ...base, positionSec: 10.2 });
    expect(set.cues[0]).toMatchObject({ slot: -1, positionSec: 10 });
    const back = pressCue({ ...base, cues: set.cues, playing: true, positionSec: 40 });
    expect(back).toMatchObject({ seekTo: 10, pause: true });
    const on = pressCue({ ...base, cues: set.cues, positionSec: 10.03 });
    expect(on.pause).toBeUndefined();
    expect(on.seekTo).toBe(10);
    const move = pressCue({ ...base, cues: set.cues, positionSec: 20 });
    expect(move.cues[0].positionSec).toBe(20);
  });
  it("playStart rewinds only at the very end", () => {
    expect(playStart(99.96, 100)).toBe(0);
    expect(playStart(99.9, 100)).toBe(99.9);
    expect(playStart(5, null)).toBe(5);
  });
});

describe("playlist order / queue", () => {
  const t = (id: number, bpm: number | null, key: string | null = null, energy: number | null = null): OrderTrack => ({ id, bpm, key, energy });
  const ids = (l: OrderTrack[]) => l.map((x) => x.id);

  it("every mode is a permutation; equal elements keep their order", () => {
    const list = [t(1, 120), t(2, 120), t(3, 120), t(4, 100), t(5, null)];
    for (const mode of ["bpm", "key", "energy", "flow"] as const) {
      expect([...ids(orderTracks(list, mode))].sort()).toEqual([1, 2, 3, 4, 5]);
    }
    expect(ids(orderTracks(list, "bpm"))).toEqual([4, 1, 2, 3, 5]);
  });
  it("is idempotent for the sorting modes", () => {
    const list = [t(1, 128, "8A", 6), t(2, 124, "9B", 3), t(3, null, null, null), t(4, 124, "1A", 3)];
    for (const mode of ["bpm", "key", "energy"] as const) {
      const once = orderTracks(list, mode);
      expect(ids(orderTracks(once, mode))).toEqual(ids(once));
    }
  });
  it("flow: tracks without data go last in original order; short lists are kept", () => {
    const out = orderTracks([t(1, null), t(2, 120, "8A", 5), t(3, null), t(4, 124, "8A", 6), t(5, 128, "9A", 7)], "flow");
    expect(ids(out).slice(-2)).toEqual([1, 3]);
    expect(ids(orderTracks([t(1, null), t(2, 120, "8A", 5), t(3, 125, "8A", 6)], "flow"))).toEqual([2, 3, 1]);
  });
  it("flow is deterministic", () => {
    const list = [t(1, 128, "8A", 6), t(2, 124, "9B", 3), t(3, 126, "8B", 5), t(4, 122, "7A", 2)];
    expect(ids(orderTracks(list, "flow"))).toEqual(ids(orderTracks(list, "flow")));
  });
});
