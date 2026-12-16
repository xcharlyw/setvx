import { describe, expect, it } from "vitest";

import { keyDistance, keysCompatible, parseKey, toCamelot } from "../src/domain/camelot";

describe("toCamelot", () => {
  it.each([
    ["8A", "8A"],
    ["08a", "8A"],
    ["Am", "8A"],
    ["A minor", "8A"],
    ["C", "8B"],
    ["C major", "8B"],
    ["F#m", "11A"],
    ["Gbm", "11A"],
    ["Abm", "1A"],
    ["G#m", "1A"],
    ["B", "1B"],
    ["Bb", "6B"],
    ["A#", "6B"],
    ["Ebm", "2A"],
    ["Db", "3B"],
    ["E", "12B"],
  ])("%s → %s", (input, out) => expect(toCamelot(input)).toBe(out));

  it("rejects garbage", () => {
    for (const bad of [null, undefined, "", "13A", "0A", "H", "foo", "8C"]) expect(toCamelot(bad)).toBeNull();
  });
});

describe("keyDistance / keysCompatible", () => {
  it("measures the wheel", () => {
    const k = (s: string) => parseKey(s);
    expect(keyDistance(k("8A"), k("8A"))).toBe(0);
    expect(keyDistance(k("8A"), k("9A"))).toBe(1);
    expect(keyDistance(k("12A"), k("1A"))).toBe(1);
    expect(keyDistance(k("8A"), k("8B"))).toBe(1);
    expect(keyDistance(k("8A"), k("9B"))).toBe(2);
    expect(keyDistance(k("1A"), k("7A"))).toBe(6);
    expect(keyDistance(null, k("1A"))).toBeNull();
  });
  it("accepts same, neighbour and relative keys only", () => {
    expect(keysCompatible("Am", "C")).toBe(true);
    expect(keysCompatible("Am", "Em")).toBe(true);
    expect(keysCompatible("Am", "Dm")).toBe(true);
    expect(keysCompatible("Am", "F#m")).toBe(false);
    expect(keysCompatible("Am", null)).toBe(false);
  });
});
