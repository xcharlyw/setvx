import { describe, expect, it } from "vitest";

import { crossfaderGains } from "../src/domain/crossfader";

describe("crossfaderGains", () => {
  it("is deck A at the left end and B at the right end", () => {
    for (const c of ["smooth", "sharp", "linear"] as const) {
      expect(crossfaderGains(-1, c).a).toBeCloseTo(1, 9);
      expect(crossfaderGains(-1, c).b).toBeCloseTo(0, 9);
      expect(crossfaderGains(1, c).a).toBeCloseTo(0, 9);
      expect(crossfaderGains(1, c).b).toBeCloseTo(1, 9);
    }
  });
  it("smooth keeps constant power", () => {
    for (const p of [-0.8, -0.3, 0, 0.5, 0.9]) {
      const g = crossfaderGains(p, "smooth");
      expect(g.a ** 2 + g.b ** 2).toBeCloseTo(1, 9);
    }
  });
  it("linear sums to 1", () => {
    const g = crossfaderGains(0.5, "linear");
    expect(g.a + g.b).toBeCloseTo(1, 9);
    expect(g.b).toBeCloseTo(0.75, 9);
  });
  it("sharp keeps both decks full in the middle", () => {
    expect(crossfaderGains(0, "sharp")).toEqual({ a: 1, b: 1 });
    expect(crossfaderGains(0.7, "sharp")).toEqual({ a: 1, b: 1 });
    expect(crossfaderGains(0.95, "sharp").a).toBeCloseTo(0.25, 9);
  });
  it("clamps and survives NaN", () => {
    expect(crossfaderGains(5)).toEqual(crossfaderGains(1));
    expect(crossfaderGains(NaN)).toEqual(crossfaderGains(0));
  });
});
