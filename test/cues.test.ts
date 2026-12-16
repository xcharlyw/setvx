import { describe, expect, it } from "vitest";

import { formatCuePosition, hotcues, mainCue, nextFreeSlot, parseCuePosition, removeCue, setCue, snapToBeat } from "../src/domain/cues";

describe("cues", () => {
  it("sets, replaces, sorts and removes", () => {
    let c = setCue([], 2, 30, 300);
    c = setCue(c, -1, 1.5, 300, " intro ");
    c = setCue(c, 0, 10, 300);
    c = setCue(c, 2, 31, 300, "drop");
    expect(c.map((x) => x.slot)).toEqual([-1, 0, 2]);
    expect(mainCue(c)).toMatchObject({ positionSec: 1.5, label: "intro" });
    expect(c.find((x) => x.slot === 2)).toMatchObject({ positionSec: 31, label: "drop" });
    expect(hotcues(c)).toHaveLength(2);
    expect(removeCue(c, 0).map((x) => x.slot)).toEqual([-1, 2]);
  });

  it("clamps into the track and rounds to ms", () => {
    expect(setCue([], 0, -5, 300)[0].positionSec).toBe(0);
    expect(setCue([], 0, 999, 300)[0].positionSec).toBe(300);
    expect(setCue([], 0, 1.23456, null)[0].positionSec).toBe(1.235);
  });

  it("rejects invalid slots", () => {
    expect(() => setCue([], 8, 1, 10)).toThrow(RangeError);
    expect(() => setCue([], -2, 1, 10)).toThrow(RangeError);
    expect(() => setCue([], 1.5, 1, 10)).toThrow(RangeError);
  });

  it("finds the next free slot", () => {
    expect(nextFreeSlot([])).toBe(0);
    let c = setCue([], 0, 1, 10);
    c = setCue(c, 1, 2, 10);
    expect(nextFreeSlot(c)).toBe(2);
    for (let s = 0; s < 8; s++) c = setCue(c, s, s, 100);
    expect(nextFreeSlot(c)).toBeNull();
  });

  it("snaps to the beat grid", () => {
    // 120 BPM → 0.5 s per beat
    expect(snapToBeat(10.3, 120)).toBe(10.5);
    expect(snapToBeat(10.2, 120)).toBe(10);
    expect(snapToBeat(10.3, 120, 0.1)).toBe(10.1);
    expect(snapToBeat(10.3, null)).toBe(10.3);
  });

  it("formats and parses positions", () => {
    expect(formatCuePosition(65.25)).toBe("1:05.250");
    expect(parseCuePosition("1:05.25")).toBe(65.25);
    expect(parseCuePosition("1:05")).toBe(65);
    expect(parseCuePosition("65,5")).toBe(65.5);
    expect(parseCuePosition("1:75")).toBeNull();
    expect(parseCuePosition("abc")).toBeNull();
    expect(parseCuePosition(formatCuePosition(123.456))).toBe(123.456);
  });
});
