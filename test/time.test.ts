import { describe, expect, it } from "vitest";

import {
  addDays,
  dstMessage,
  inZone,
  isValidZone,
  nightLabel,
  summarizeGigTime,
  zonedToUtc,
  zoneOffsetMs,
} from "../src/domain/time";

const utc = (s: string) => Date.parse(s);

describe("zonedToUtc", () => {
  it("converts a normal winter and summer time in Berlin", () => {
    expect(zonedToUtc({ date: "2026-01-10", time: "23:30" }, "Europe/Berlin")).toEqual({ kind: "ok", utcMs: utc("2026-01-10T22:30:00Z") });
    expect(zonedToUtc({ date: "2026-07-10", time: "23:30" }, "Europe/Berlin")).toEqual({ kind: "ok", utcMs: utc("2026-07-10T21:30:00Z") });
  });

  it("reports the spring-forward gap", () => {
    expect(zonedToUtc({ date: "2026-03-29", time: "02:30" }, "Europe/Berlin").kind).toBe("gap");
    expect(zonedToUtc({ date: "2026-03-08", time: "02:15" }, "America/New_York").kind).toBe("gap");
    // Just outside the gap is fine.
    expect(zonedToUtc({ date: "2026-03-29", time: "01:59" }, "Europe/Berlin")).toEqual({ kind: "ok", utcMs: utc("2026-03-29T00:59:00Z") });
    expect(zonedToUtc({ date: "2026-03-29", time: "03:00" }, "Europe/Berlin")).toEqual({ kind: "ok", utcMs: utc("2026-03-29T01:00:00Z") });
  });

  it("reports the fall-back overlap with both instants", () => {
    expect(zonedToUtc({ date: "2026-10-25", time: "02:30" }, "Europe/Berlin")).toEqual({
      kind: "ambiguous",
      earlierMs: utc("2026-10-25T00:30:00Z"),
      laterMs: utc("2026-10-25T01:30:00Z"),
    });
    expect(zonedToUtc({ date: "2026-11-01", time: "01:30" }, "America/New_York")).toEqual({
      kind: "ambiguous",
      earlierMs: utc("2026-11-01T05:30:00Z"),
      laterMs: utc("2026-11-01T06:30:00Z"),
    });
  });

  it("handles half-hour zones and the southern hemisphere", () => {
    expect(zonedToUtc({ date: "2026-06-01", time: "22:00" }, "Asia/Kolkata")).toEqual({ kind: "ok", utcMs: utc("2026-06-01T16:30:00Z") });
    // Sydney: DST ends 2026-04-05 03:00 → 02:00, starts 2026-10-04 02:00 → 03:00.
    expect(zonedToUtc({ date: "2026-04-05", time: "02:30" }, "Australia/Sydney").kind).toBe("ambiguous");
    expect(zonedToUtc({ date: "2026-10-04", time: "02:30" }, "Australia/Sydney").kind).toBe("gap");
  });

  it("rejects bad input", () => {
    expect(zonedToUtc({ date: "2026-02-30", time: "22:00" }, "Europe/Berlin").kind).toBe("invalid");
    expect(zonedToUtc({ date: "2026-02-10", time: "24:00" }, "Europe/Berlin").kind).toBe("invalid");
    expect(zonedToUtc({ date: "2026-02-10", time: "22:00" }, "Mars/Olympus").kind).toBe("invalid");
    expect(isValidZone("Europe/Berlin")).toBe(true);
    expect(isValidZone("")).toBe(false);
  });

  it("round-trips through inZone", () => {
    for (const zone of ["Europe/London", "America/Los_Angeles", "Asia/Tokyo", "Pacific/Auckland", "UTC"]) {
      const r = zonedToUtc({ date: "2026-08-15", time: "00:15" }, zone);
      expect(r.kind).toBe("ok");
      if (r.kind === "ok") expect(inZone(r.utcMs, zone)).toMatchObject({ date: "2026-08-15", time: "00:15", weekday: "Sat" });
    }
  });
});

describe("display helpers", () => {
  it("knows offsets", () => {
    expect(zoneOffsetMs("Europe/Berlin", utc("2026-07-01T00:00:00Z"))).toBe(2 * 3_600_000);
    expect(inZone(utc("2026-07-01T00:00:00Z"), "America/New_York").offsetLabel).toBe("−04:00");
  });

  it("labels after-midnight sets with the night they belong to", () => {
    expect(nightLabel("2026-03-14", "01:30")).toBe("Night of Fri → Sat");
    expect(nightLabel("2026-03-14", "05:59")).toBe("Night of Fri → Sat");
    expect(nightLabel("2026-03-14", "06:00")).toBeNull();
    expect(nightLabel("2026-03-01", "00:00")).toBe("Night of Sat → Sun");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("summarizes venue time, device time and the next-day end", () => {
    const start = utc("2026-03-14T22:30:00Z"); // 23:30 in Berlin
    const s = summarizeGigTime(start, 90, "Europe/Berlin", "Europe/Berlin");
    expect(s).toEqual({ venue: "Sat 14 Mar · 23:30 – 01:00 (Sun)", device: null, night: null, endsNextDay: true });
    const d = summarizeGigTime(start, 60, "Europe/Berlin", "America/New_York");
    expect(d.device).toBe("Sat 14 Mar · 18:30 – 19:30");
    // Same offset, different zone name: no second line.
    expect(summarizeGigTime(start, 60, "Europe/Berlin", "Europe/Paris").device).toBeNull();
  });

  it("explains DST problems", () => {
    const local = { date: "2026-03-29", time: "02:30" };
    expect(dstMessage(zonedToUtc(local, "Europe/Berlin"), local, "Europe/Berlin")).toMatch(/does not exist on Sun 29 Mar/);
    const amb = { date: "2026-10-25", time: "02:30" };
    expect(dstMessage(zonedToUtc(amb, "Europe/Berlin"), amb, "Europe/Berlin")).toMatch(/happens twice/);
  });
});
