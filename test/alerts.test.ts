import { describe, expect, it } from "vitest";

import { dueAlerts, markFired, planAlerts, type FiredLog } from "../src/domain/alerts";
import { adjust, endMs, MINUTE_MS, newQuickTimer, startNow } from "../src/domain/timer";
import { loadVectors, ms, toRun, type VectorRun } from "./vectors";

interface AlertCase {
  name: string;
  run: VectorRun;
  now: string;
  end: string;
  alerts: [string, string][];
}

describe("planAlerts — golden vectors", () => {
  for (const c of loadVectors<AlertCase>("alerts.json")) {
    it(c.name, () => {
      const run = toRun(c.run);
      expect(new Date(endMs(run)).toISOString()).toBe(new Date(ms(c.end)!).toISOString());
      const got = planAlerts(run, ms(c.now)!).map((a) => [a.id, new Date(a.fireAtMs).toISOString()]);
      const want = c.alerts.map(([id, at]) => [id, new Date(ms(at)!).toISOString()]);
      expect(got).toEqual(want);
    });
  }
});

describe("dueAlerts — never repeats by accident", () => {
  const T0 = Date.parse("2026-12-05T22:00:00Z");

  it("fires each alert once, even when checked many times", () => {
    const run = newQuickTimer("q", T0, 60, [10, 5]);
    const plan = planAlerts(run, T0);
    let fired: FiredLog = {};
    const at = T0 + 50 * MINUTE_MS;
    const first = dueAlerts(plan, at, fired);
    expect(first.map((a) => a.id)).toEqual(["left-10"]);
    fired = markFired(fired, first);
    expect(dueAlerts(plan, at + 1000, fired)).toEqual([]);
    // Re-planning with the same end (e.g. a re-sync) changes nothing.
    const replanned = planAlerts(run, T0 + 49 * MINUTE_MS);
    expect(dueAlerts(replanned, at + 2000, fired)).toEqual([]);
  });

  it("+5 after the threshold fired lets it fire again at the new time", () => {
    let run = newQuickTimer("q", T0, 60, [10, 5]);
    let fired: FiredLog = {};
    const firstAt = T0 + 50 * MINUTE_MS;
    fired = markFired(fired, dueAlerts(planAlerts(run, T0), firstAt, fired));
    expect(fired["left-10"]).toBe(firstAt);

    const now = T0 + 52 * MINUTE_MS;
    run = adjust(run, 5 * MINUTE_MS, now);
    const plan = planAlerts(run, now);
    expect(dueAlerts(plan, now, fired)).toEqual([]); // nothing immediately
    const again = dueAlerts(plan, T0 + 55 * MINUTE_MS, fired);
    expect(again.map((a) => a.id)).toEqual(["left-10"]);
  });

  it("an alert missed by more than the grace period is not fired late", () => {
    const run = newQuickTimer("q", T0, 60, [10]);
    const plan = planAlerts(run, T0);
    expect(dueAlerts(plan, T0 + 50 * MINUTE_MS + 6000, {})).toEqual([]);
  });

  it("late start drops pending pre-start alerts", () => {
    const run = toRun({
      kind: "gig",
      plannedStart: "2026-12-05T23:00:00Z",
      actualStart: null,
      durationMin: 60,
      adjustMin: 0,
      stoppedAt: null,
      preStartOffsetsMin: [20, 10],
      timeLeftOffsetsMin: [10, 5],
    });
    const started = startNow(run, Date.parse("2026-12-05T22:45:00Z"));
    expect(planAlerts(started, Date.parse("2026-12-05T22:45:00Z")).map((a) => a.id)).toEqual(["left-10", "left-5"]);
  });
});
