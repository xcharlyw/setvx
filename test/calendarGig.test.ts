import { describe, expect, it } from "vitest";

import { clubFromTitle, draftFromEvent, isAlreadyAdded, lengthFromEvent, matchesKeywords, parseKeywords, upcomingDrafts, type CalEvent } from "../src/domain/calendarGig";

const H = 3_600_000;
const base = Date.UTC(2026, 11, 12, 22, 0);
const ev = (p: Partial<CalEvent>): CalEvent => ({ id: "e1", title: "Club Nord", location: null, startMs: base, endMs: base + 2 * H, allDay: false, ...p });

describe("calendar → gig", () => {
  it("uses title, start and length", () => {
    expect(draftFromEvent(ev({}))).toEqual({ club: "Club Nord", startUtcMs: base, lengthMin: 120 });
  });
  it("falls back to location, then 'Gig'", () => {
    expect(draftFromEvent(ev({ title: "  ", location: "Tresor" }))?.club).toBe("Tresor");
    expect(draftFromEvent(ev({ title: "" }))?.club).toBe("Gig");
  });
  it("skips all-day events", () => {
    expect(draftFromEvent(ev({ allDay: true }))).toBeNull();
  });
  it("rounds length to 5 and defaults/clamps", () => {
    expect(lengthFromEvent(0, 92 * 60_000)).toBe(90);
    expect(lengthFromEvent(0, 93 * 60_000)).toBe(95);
    expect(lengthFromEvent(0, 0)).toBe(90);
    expect(lengthFromEvent(0, -H)).toBe(90);
    expect(lengthFromEvent(0, 24 * H)).toBe(599);
  });
  it("detects gigs already added (case-insensitive club)", () => {
    const d = draftFromEvent(ev({}))!;
    expect(isAlreadyAdded(d, [{ club: "club nord ", startUtcMs: base }])).toBe(true);
    expect(isAlreadyAdded(d, [{ club: "Club Nord", startUtcMs: base + 1 }])).toBe(false);
  });
  it("lists upcoming events sorted, drops ended ones and duplicates", () => {
    const list = upcomingDrafts(
      [ev({ id: "b", startMs: base + 48 * H, endMs: base + 50 * H }), ev({ id: "old", startMs: base - 10 * H, endMs: base - 8 * H }), ev({}), ev({}), ev({ id: "x", allDay: true })],
      base - H,
    );
    expect(list.map((x) => x.event.id)).toEqual(["e1", "b"]);
  });
  it("keeps a set that is still running", () => {
    expect(upcomingDrafts([ev({})], base + H)).toHaveLength(1);
  });
});

describe("booking filter", () => {
  it("parses keywords", () => {
    expect(parseKeywords(" BOOKING, dj ,booking\nGig;")).toEqual(["BOOKING", "dj", "Gig"]);
    expect(parseKeywords("")).toEqual([]);
    expect(parseKeywords(null)).toEqual([]);
  });
  it("matches title, location or notes, case-insensitive; no keywords = all", () => {
    expect(matchesKeywords(ev({ title: "Booking Tresor" }), ["BOOKING"])).toBe(true);
    expect(matchesKeywords(ev({ title: "Tresor", notes: "DJ booking confirmed" }), ["booking"])).toBe(true);
    expect(matchesKeywords(ev({ title: "Dentist" }), ["BOOKING"])).toBe(false);
    expect(matchesKeywords(ev({ title: "Dentist" }), [])).toBe(true);
  });
  it("removes the keyword from the club name", () => {
    expect(clubFromTitle("BOOKING: Tresor Berlin", ["BOOKING"])).toBe("Tresor Berlin");
    expect(clubFromTitle("Tresor – Booking", ["booking"])).toBe("Tresor");
    expect(clubFromTitle("[BOOKING] Watergate (DJ)", ["BOOKING", "DJ"])).toBe("Watergate");
    expect(clubFromTitle("BOOKING", ["BOOKING"])).toBe("");
    expect(draftFromEvent(ev({ title: "BOOKING", location: "Berghain" }), ["BOOKING"])?.club).toBe("Berghain");
  });
});
