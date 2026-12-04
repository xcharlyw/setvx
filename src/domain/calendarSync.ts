/**
 * Calendar → gigs mirror rules (pure, tested in test/calendarSync.test.ts).
 *
 * - Every timed event in a chosen gig calendar becomes a gig — or, with
 *   keywords (e.g. "BOOKING"), only the events that mention one. An event
 *   that stops matching is treated like a deleted one.
 * - When the event moves or is renamed, the gig follows — except for a
 *   field the user changed in SetVX (club name, start or length), which is
 *   kept, like local edits on a Rekordbox re-import.
 * - When the event is deleted, its gig is deleted.
 * - Gigs that already started are never touched (the set may be running).
 * - Events whose gig the user deleted in SetVX are skipped ("ignored").
 * - A gig the user typed in by hand that matches an event (same club and
 *   start) is linked instead of duplicated.
 */
import { draftFromEvent, isAlreadyAdded, matchesKeywords, type CalEvent, type GigDraft } from "./calendarGig";

export interface CalSyncEvent extends CalEvent {
  calendarId: string;
}

export interface CalLinkedGig {
  id: number;
  club: string;
  startUtcMs: number;
  lengthMin: number;
  /** null = typed in by hand. */
  calKey: string | null;
  calCalendarId: string | null;
  /** The calendar's values at the last sync (to detect edits in SetVX). */
  calClub: string | null;
  calStartMs: number | null;
  calLen: number | null;
}

export interface CalLink {
  key: string;
  calendarId: string;
  draft: GigDraft;
}

export type CalAction =
  | ({ kind: "create" } & CalLink)
  | ({ kind: "link"; gigId: number } & CalLink)
  | ({ kind: "update"; gigId: number; patch: Partial<GigDraft> } & CalLink)
  | { kind: "delete"; gigId: number; key: string };

/** Stable key per event; repeating events (same id) get one per occurrence. */
export function eventKeys(events: CalSyncEvent[]): string[] {
  const count = new Map<string, number>();
  for (const e of events) count.set(e.id, (count.get(e.id) ?? 0) + 1);
  return events.map((e) => ((count.get(e.id) ?? 0) > 1 ? `${e.id}@${e.startMs}` : e.id));
}

export interface PlanInput {
  events: CalSyncEvent[];
  gigs: CalLinkedGig[];
  /** Chosen calendars that exist on the phone right now. */
  calendarIds: string[];
  /** Keys of events whose gig the user deleted in SetVX. */
  ignoredKeys: Set<string>;
  /** Only events mentioning one of these are gigs (empty = all events). */
  keywords?: string[];
  nowMs: number;
  /** End of the window the events were read for. */
  windowEndMs: number;
}

export function planCalendarSync(input: PlanInput): CalAction[] {
  const { gigs, nowMs, windowEndMs, ignoredKeys } = input;
  const chosen = new Set(input.calendarIds);
  const keywords = input.keywords ?? [];
  const events = input.events.filter((e) => chosen.has(e.calendarId) && matchesKeywords(e, keywords));
  const keys = eventKeys(events);
  const byKey = new Map(gigs.filter((g) => g.calKey).map((g) => [g.calKey!, g]));
  const seen = new Set<string>();
  const linkedNow = new Set<number>();
  const actions: CalAction[] = [];

  events.forEach((event, i) => {
    const key = keys[i];
    seen.add(key);
    const draft = draftFromEvent(event, keywords);
    if (!draft) return; // all-day: not a gig
    const link = { key, calendarId: event.calendarId, draft };
    const gig = byKey.get(key);
    if (gig) {
      if (gig.startUtcMs <= nowMs) return; // started: hands off
      const patch: Partial<GigDraft> = {};
      if (gig.club === (gig.calClub ?? gig.club) && draft.club !== gig.club) patch.club = draft.club;
      if (gig.startUtcMs === (gig.calStartMs ?? gig.startUtcMs) && draft.startUtcMs !== gig.startUtcMs) patch.startUtcMs = draft.startUtcMs;
      if (gig.lengthMin === (gig.calLen ?? gig.lengthMin) && draft.lengthMin !== gig.lengthMin) patch.lengthMin = draft.lengthMin;
      const calChanged = gig.calClub !== draft.club || gig.calStartMs !== draft.startUtcMs || gig.calLen !== draft.lengthMin;
      if (Object.keys(patch).length || calChanged) actions.push({ kind: "update", gigId: gig.id, patch, ...link });
      return;
    }
    if (ignoredKeys.has(key)) return;
    if (draft.startUtcMs + draft.lengthMin * 60_000 <= nowMs) return; // already over
    const manual = gigs.find((g) => g.calKey == null && !linkedNow.has(g.id) && isAlreadyAdded(draft, [g]));
    if (manual) {
      linkedNow.add(manual.id);
      actions.push({ kind: "link", gigId: manual.id, ...link });
      return;
    }
    actions.push({ kind: "create", ...link });
  });

  for (const g of gigs) {
    if (!g.calKey || seen.has(g.calKey)) continue;
    // Only calendars we just read completely, only future gigs inside the window.
    if (!g.calCalendarId || !chosen.has(g.calCalendarId)) continue;
    if (g.startUtcMs <= nowMs || g.startUtcMs >= windowEndMs) continue;
    actions.push({ kind: "delete", gigId: g.id, key: g.calKey });
  }
  return actions;
}
