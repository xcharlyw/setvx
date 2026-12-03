import { describe, expect, it } from "vitest";

import {
  checkColor,
  contrastOnBlack,
  DEFAULT_TIMER_COLOR,
  hexToHsv,
  hsvToHex,
  parseHex,
  TIMER_COLOR_PRESETS,
  timerPalette,
} from "../src/domain/color";
import { loadVectors } from "./vectors";

interface ColorCase {
  hex: string;
  contrast: number;
  check: string;
  palette: Record<string, string>;
}

describe("timer colors — golden vectors", () => {
  for (const c of loadVectors<ColorCase>("colors.json")) {
    it(c.hex, () => {
      expect(Math.round(contrastOnBlack(parseHex(c.hex)!) * 100) / 100).toBe(c.contrast);
      expect(checkColor(c.hex)).toBe(c.check);
      expect(timerPalette(c.hex)).toEqual(c.palette);
    });
  }
});

describe("timer colors", () => {
  it("red is the default and lime is the exact SoulVX accent", () => {
    expect(DEFAULT_TIMER_COLOR).toBe("#FF3B30");
    expect(TIMER_COLOR_PRESETS.find((p) => p.id === "lime")?.hex).toBe("#D4FF1A");
  });
  it("every preset is readable on black", () => {
    for (const p of TIMER_COLOR_PRESETS) expect(checkColor(p.hex)).toBe("ok");
  });
  it("hand-checked contrast values", () => {
    expect(contrastOnBlack(parseHex("#FFFFFF")!)).toBeCloseTo(21, 5);
    expect(contrastOnBlack(parseHex("#000000")!)).toBeCloseTo(1, 5);
    expect(checkColor("#0000FF")).toBe("tooDark"); // 2.44
    expect(checkColor("not a color")).toBe("tooDark");
  });
  it("HSV round-trips for the picker", () => {
    for (const p of TIMER_COLOR_PRESETS) {
      const { h, s, v } = hexToHsv(p.hex);
      expect(hsvToHex(h, s, v)).toBe(p.hex);
    }
  });
});
