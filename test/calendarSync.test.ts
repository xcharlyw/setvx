import { describe, expect, it } from "vitest";

import { eventKeys, planCalendarSync, type CalLinkedGig, type CalSyncEvent, type PlanInput } from "../src/domain/calendarSync";

const H = 3_600_000;
const now = Date.UTC(2026, 11, 10, 12, 0);
const t1 = now + 48 * H;
const ev = (p: Partial<CalSyncEvent> = {}): CalSyncEvent => ({
  id: "e1", calendarId: "c1", title: "Club Nord", location: null, startMs: t1, endMs: t1 + 2 * H, allDay: false, ...p,
});
const gig = (p: Partial<CalLinkedGig> = {}): CalLinkedGig => ({
  id: 1, club: "Club Nord", startUtcMs: t1, lengthMin: 120, calKey: "e1", calCalendarId: "c1", calClub: "Club Nord", calStartMs: t1, calLen: 120, ...p,
});
const plan = (p: Partial<PlanInput>) =>
  planCalendarSync({ events: [], gigs: [], calendarIds: ["c1"], ignoredKeys: new Set(), nowMs: now, windowEndMs: now + 365 * 24 * H, ...p });

describe("calendar sync", () => {
  it("creates gigs for new events", () => {
    expect(plan({ events: [ev()] })).toEqual([{ kind: "create", key: "e1", calendarId: "c1", draft: { club: "Club Nord", startUtcMs: t1, lengthMin: 120 } }]);
  });
  it("ignores events from calendars that are not chosen, and all-day events", () => {
    expect(plan({ events: [ev({ calendarId: "c2" }), ev({ id: "e2", allDay: true })] })).toEqual([]);
  });
  it("does nothing when nothing changed", () => {
    expect(plan({ events: [ev()], gigs: [gig()] })).toEqual([]);
  });
  it("follows a moved and renamed event", () => {
    const a = plan({ events: [ev({ title: "Club Süd", startMs: t1 + H, endMs: t1 + 4 * H })], gigs: [gig()] });
    expect(a).toEqual([
      { kind: "update", gigId: 1, key: "e1", calendarId: "c1", patch: { club: "Club Süd", startUtcMs: t1 + H, lengthMin: 180 }, draft: { club: "Club Süd", startUtcMs: t1 + H, lengthMin: 180 } },
    ]);
  });
  it("keeps fields the user changed in SetVX", () => {
    const a = plan({ events: [ev({ title: "Club Süd", startMs: t1 + H, endMs: t1 + 3 * H })], gigs: [gig({ club: "My name", lengthMin: 90 })] });
    expect(a[0]).toMatchObject({ kind: "update", patch: { startUtcMs: t1 + H } });
    expect((a[0] as { patch: object }).patch).not.toHaveProperty("club");
    expect((a[0] as { patch: object }).patch).not.toHaveProperty("lengthMin");
  });
  it("never touches a gig that already started", () => {
    expect(plan({ events: [ev({ startMs: t1 + H })], gigs: [gig({ startUtcMs: now - H, calStartMs: now - H })] })).toEqual([]);
    expect(plan({ events: [], gigs: [gig({ startUtcMs: now - H })] })).toEqual([]);
  });
  it("deletes the gig of a deleted event", () => {
    expect(plan({ events: [], gigs: [gig()] })).toEqual([{ kind: "delete", gigId: 1, key: "e1" }]);
  });
  it("does not delete gigs of calendars that are not chosen or gone, or outside the window", () => {
    expect(plan({ events: [], gigs: [gig()], calendarIds: [] })).toEqual([]);
    expect(plan({ events: [], gigs: [gig()], windowEndMs: t1 })).toEqual([]);
    expect(plan({ events: [], gigs: [gig({ calKey: null, calCalendarId: null })] })).toEqual([]);
  });
  it("skips events the user deleted in SetVX", () => {
    expect(plan({ events: [ev()], ignoredKeys: new Set(["e1"]) })).toEqual([]);
  });
  it("links a matching hand-made gig instead of duplicating it", () => {
    const manual = gig({ id: 7, calKey: null, calCalendarId: null, calClub: null, calStartMs: null, calLen: null, club: "club nord" });
    expect(plan({ events: [ev()], gigs: [manual] })).toEqual([
      { kind: "link", gigId: 7, key: "e1", calendarId: "c1", draft: { club: "Club Nord", startUtcMs: t1, lengthMin: 120 } },
    ]);
  });
  it("skips events that are already over", () => {
    expect(plan({ events: [ev({ startMs: now - 3 * H, endMs: now - H })] })).toEqual([]);
  });
  it("gives repeating events one key per occurrence", () => {
    expect(eventKeys([ev(), ev({ startMs: t1 + 168 * H }), ev({ id: "x" })])).toEqual([`e1@${t1}`, `e1@${t1 + 168 * H}`, "x"]);
  });
});

describe("calendar sync with keywords", () => {
  it("only creates gigs for matching events, with the keyword stripped", () => {
    const a = plan({ events: [ev({ title: "BOOKING Club Nord" }), ev({ id: "e2", title: "Dentist" })], keywords: ["BOOKING"] });
    expect(a).toEqual([{ kind: "create", key: "e1", calendarId: "c1", draft: { club: "Club Nord", startUtcMs: t1, lengthMin: 120 } }]);
  });
  it("removes gigs of events that no longer match", () => {
    expect(plan({ events: [ev({ title: "Dentist" })], gigs: [gig()], keywords: ["BOOKING"] })).toEqual([{ kind: "delete", gigId: 1, key: "e1" }]);
  });
});
