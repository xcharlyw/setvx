import { describe, expect, it } from "vitest";

import { planPhoneAlerts } from "../src/domain/phoneAlerts";
import type { TimerRun } from "../src/domain/timer";

const M = 60_000;
const now = Date.UTC(2026, 11, 12, 20, 0);
const gig = (id: string, start: number, extra: Partial<TimerRun> = {}): TimerRun => ({
  id, kind: "gig", plannedStartMs: start, actualStartMs: null, durationMs: 60 * M, adjustMs: 0, stoppedAtMs: null,
  preStartOffsetsMin: [20, 10], timeLeftOffsetsMin: [10, 5], ...extra,
});

describe("iPhone alerts", () => {
  it("plans the same alerts as the watch, with texts", () => {
    const a = planPhoneAlerts([{ key: "gig-1", title: "Tresor", run: gig("gig-1", now + 60 * M) }], now);
    expect(a.map((x) => [x.id, x.fireAtMs - now, x.title, x.body])).toEqual([
      ["gig-1.pre-20", 40 * M, "Set starts in 20 min", "Tresor"],
      ["gig-1.pre-10", 50 * M, "Set starts in 10 min", "Tresor"],
      ["gig-1.left-10", 110 * M, "10 min left", "Tresor"],
      ["gig-1.left-5", 115 * M, "5 min left", "Tresor"],
    ]);
  });
  it("follows +5 and skips past and stopped sets", () => {
    const running = gig("gig-1", now - 50 * M, { adjustMs: 5 * M });
    expect(planPhoneAlerts([{ key: "gig-1", title: "A", run: running }], now).map((x) => [x.id, x.fireAtMs - now])).toEqual([
      ["gig-1.left-10", 5 * M],
      ["gig-1.left-5", 10 * M],
    ]);
    expect(planPhoneAlerts([{ key: "gig-2", title: "B", run: gig("gig-2", now - 30 * M, { stoppedAtMs: now - M }) }], now)).toEqual([]);
  });
  it("merges gigs earliest first and caps the count", () => {
    const sources = [0, 1, 2].map((i) => ({ key: `gig-${i}`, title: `G${i}`, run: gig(`gig-${i}`, now + (300 - i * 100) * M) }));
    const a = planPhoneAlerts(sources, now, 5);
    expect(a).toHaveLength(5);
    expect(a[0].id).toBe("gig-2.pre-20");
    expect([...a].sort((x, y) => x.fireAtMs - y.fireAtMs)).toEqual(a);
  });
});
