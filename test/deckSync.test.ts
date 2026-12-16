import { describe, expect, it } from "vitest";

import { beatPhase, formatPitch, phaseNudgeSec, syncRate } from "../src/domain/deckSync";

describe("syncRate", () => {
  it("matches the master tempo", () => {
    const r = syncRate(128, 125)!;
    expect(r.multiple).toBe(1);
    expect(r.rate).toBeCloseTo(1.024, 6);
    expect(r.pitchPercent).toBe(2.4);
    expect(r.resultingBpm).toBeCloseTo(128, 9);
    expect(r.withinRange).toBe(true);
  });
  it("uses half / double time", () => {
    expect(syncRate(140, 70)!).toMatchObject({ multiple: 2, pitchPercent: 0, withinRange: true });
    expect(syncRate(70, 140)!).toMatchObject({ multiple: 0.5, pitchPercent: 0 });
    expect(syncRate(128, 66)!.multiple).toBe(2);
  });
  it("flags out of range", () => {
    expect(syncRate(128, 110)!.withinRange).toBe(false);
    expect(syncRate(128, 110, 20)!.withinRange).toBe(true);
  });
  it("needs real BPM values", () => {
    expect(syncRate(0, 120)).toBeNull();
    expect(syncRate(120, NaN)).toBeNull();
  });
});

describe("phase", () => {
  it("computes beat phase", () => {
    expect(beatPhase(10, 120)).toBeCloseTo(0, 9);
    expect(beatPhase(10.25, 120)).toBeCloseTo(0.5, 9);
    expect(beatPhase(10.25, 120, 0.25)).toBeCloseTo(0, 9);
  });
  it("nudges by the shortest way", () => {
    // master on the beat, follower 0.1 s late → move back 0.1 s
    expect(phaseNudgeSec({ positionSec: 10, bpm: 120 }, { positionSec: 20.1, bpm: 120 })).toBeCloseTo(-0.1, 6);
    // follower 0.4 s late = 0.1 s early of the next beat → move forward 0.1 s
    expect(phaseNudgeSec({ positionSec: 10, bpm: 120 }, { positionSec: 20.4, bpm: 120 })).toBeCloseTo(0.1, 6);
  });
});

describe("formatPitch", () => {
  it("shows a sign", () => {
    expect(formatPitch(2.34)).toBe("+2.3%");
    expect(formatPitch(-1)).toBe("−1.0%");
    expect(formatPitch(0)).toBe("±0.0%");
  });
});
