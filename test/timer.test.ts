import { describe, expect, it } from "vitest";

import {
  adjust,
  canAdjust,
  displayAt,
  endMs,
  formatDigits,
  MINUTE_MS,
  newQuickTimer,
  stop,
} from "../src/domain/timer";
import { loadVectors, ms, toRun, type VectorRun } from "./vectors";

interface DisplayCase {
  name: string;
  run: VectorRun;
  now: string;
  reduceMotion: boolean;
  phase: string;
  digits: string;
  backdrop: string;
  overtime: boolean;
  dim: boolean;
  shownSeconds: number;
}

describe("displayAt — golden vectors", () => {
  for (const c of loadVectors<DisplayCase>("display.json")) {
    it(c.name, () => {
      const d = displayAt(toRun(c.run), ms(c.now)!, c.reduceMotion);
      expect({
        phase: d.phase,
        digits: d.digits,
        backdrop: d.backdrop,
        overtime: d.overtime,
        dim: d.dim,
        shownSeconds: d.shownSeconds,
      }).toEqual({
        phase: c.phase,
        digits: c.digits,
        backdrop: c.backdrop,
        overtime: c.overtime,
        dim: c.dim,
        shownSeconds: c.shownSeconds,
      });
    });
  }
});

describe("formatDigits", () => {
  it("pads minutes and uses the DSEG blank for an empty hour digit", () => {
    expect(formatDigits(0, false)).toBe("00:00");
    expect(formatDigits(59, false)).toBe("00:59");
    expect(formatDigits(3599, true)).toBe("!:59:59");
    expect(formatDigits(3600, false)).toBe("1:00:00");
  });
  it("keeps the digit count fixed within a layout", () => {
    for (const s of [0, 9, 61, 600, 3599]) expect(formatDigits(s, false)).toHaveLength(5);
    for (const s of [0, 61, 3599, 3600, 35999]) expect(formatDigits(s, true)).toHaveLength(7);
  });
});

describe("+5 / −5", () => {
  const T0 = Date.parse("2026-12-05T22:00:00Z");

  it("moves the end time and updates the countdown immediately", () => {
    const run = newQuickTimer("q", T0, 60, [10, 5]);
    const now = T0 + 30 * MINUTE_MS;
    const plus = adjust(run, 5 * MINUTE_MS, now);
    expect(endMs(plus) - endMs(run)).toBe(5 * MINUTE_MS);
    expect(displayAt(plus, now, false).digits).toBe("!:35:00");
    const back = adjust(plus, -5 * MINUTE_MS, now); // undo
    expect(back.adjustMs).toBe(0);
  });

  it("−5 never leaves less than a minute and is refused in overtime", () => {
    const run = newQuickTimer("q", T0, 30, []);
    expect(canAdjust(run, -5 * MINUTE_MS, T0 + 23 * MINUTE_MS)).toBe(true); // 7 -> 2 left
    expect(canAdjust(run, -5 * MINUTE_MS, T0 + 25 * MINUTE_MS)).toBe(false); // 5 -> 0
    expect(canAdjust(run, 5 * MINUTE_MS, T0 + 31 * MINUTE_MS)).toBe(true); // more time in overtime
    expect(canAdjust(run, -5 * MINUTE_MS, T0 + 31 * MINUTE_MS)).toBe(false);
  });

  it("before a gig starts, ±5 moves only the end", () => {
    const run = toRun({
      kind: "gig",
      plannedStart: "2026-12-05T23:00:00Z",
      actualStart: null,
      durationMin: 10,
      adjustMin: 0,
      stoppedAt: null,
      preStartOffsetsMin: [],
      timeLeftOffsetsMin: [],
    });
    const now = Date.parse("2026-12-05T22:00:00Z");
    const plus = adjust(run, 5 * MINUTE_MS, now);
    expect(plus.plannedStartMs).toBe(run.plannedStartMs);
    expect(endMs(plus)).toBe(Date.parse("2026-12-05T23:15:00Z"));
    expect(canAdjust(run, -5 * MINUTE_MS, now)).toBe(true); // 10 -> 5 min
    expect(canAdjust(adjust(run, -5 * MINUTE_MS, now), -5 * MINUTE_MS, now)).toBe(false);
  });

  it("a stopped set cannot be adjusted", () => {
    const run = stop(newQuickTimer("q", T0, 30, []), T0 + MINUTE_MS);
    expect(canAdjust(run, 5 * MINUTE_MS, T0 + 2 * MINUTE_MS)).toBe(false);
  });
});
