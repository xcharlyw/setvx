import { describe, expect, it } from "vitest";

import { orderTracks, parseEnergy, transitionCost, type OrderTrack } from "../src/domain/playlistOrder";

const t = (id: number, bpm: number | null, key: string | null, energy: number | null): OrderTrack => ({ id, bpm, key, energy });
const ids = (l: OrderTrack[]) => l.map((x) => x.id);

describe("orderTracks", () => {
  const list = [t(1, 130, "8A", 7), t(2, null, null, null), t(3, 120, "9A", 4), t(4, 125, "3B", 9), t(5, 120, "8B", 4)];

  it("bpm: ascending, stable, unknown last", () => {
    expect(ids(orderTracks(list, "bpm"))).toEqual([3, 5, 4, 1, 2]);
  });
  it("key: around the wheel, A before B, unknown last", () => {
    expect(ids(orderTracks(list, "key"))).toEqual([4, 1, 5, 3, 2]);
  });
  it("energy: ascending, bpm breaks ties", () => {
    expect(ids(orderTracks(list, "energy"))).toEqual([3, 5, 1, 4, 2]);
  });
  it("does not mutate the input", () => {
    const copy = [...list];
    orderTracks(list, "flow");
    expect(list).toEqual(copy);
  });
  it("flow: keeps every track once, starts low and avoids hard jumps", () => {
    const out = orderTracks(list, "flow");
    expect([...ids(out)].sort()).toEqual([1, 2, 3, 4, 5]);
    expect(out[0].id).toBe(3);
    expect(out[out.length - 1].id).toBe(2);
  });
  it("handles empty and tiny lists", () => {
    expect(orderTracks([], "flow")).toEqual([]);
    expect(ids(orderTracks([t(1, 1, null, null)], "key"))).toEqual([1]);
  });
});

describe("transitionCost", () => {
  it("prefers close tempo, compatible key, similar energy", () => {
    const a = t(1, 128, "8A", 5);
    expect(transitionCost(a, t(2, 128, "8A", 5))).toBe(0);
    expect(transitionCost(a, t(2, 129, "9A", 5))).toBeLessThan(transitionCost(a, t(3, 140, "2B", 5)));
    expect(transitionCost(t(1, 70, "8A", null), t(2, 140, "8A", null))).toBe(0);
  });
});

describe("parseEnergy", () => {
  it("accepts 1..10 only", () => {
    expect(parseEnergy("7")).toBe(7);
    expect(parseEnergy(" 10 ")).toBe(10);
    for (const bad of ["0", "11", "2.5", "x", ""]) expect(parseEnergy(bad)).toBeNull();
  });
});
