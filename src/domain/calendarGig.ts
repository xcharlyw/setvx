/**
 * Turning an iPhone Calendar event into a gig draft. Pure: the calendar is
 * read on the device (EventKit via expo-calendar, read-only) and nothing
 * here touches it.
 */

export interface CalEvent {
  id: string;
  title: string;
  location: string | null;
  startMs: number;
  endMs: number;
  allDay: boolean;
}

export interface GigDraft {
  club: string;
  startUtcMs: number;
  lengthMin: number;
}

export const DEFAULT_LENGTH_MIN = 90;
export const MAX_LENGTH_MIN = 9 * 60 + 59;

/** Event length in minutes, rounded to 5; 90 when the event has no usable end. */
export function lengthFromEvent(startMs: number, endMs: number): number {
  const min = Math.round((endMs - startMs) / 60_000 / 5) * 5;
  if (!Number.isFinite(min) || min < 5) return DEFAULT_LENGTH_MIN;
  return Math.min(min, MAX_LENGTH_MIN);
}

/** null for all-day events (no start time) and broken dates. */
export function draftFromEvent(e: CalEvent): GigDraft | null {
  if (e.allDay || !Number.isFinite(e.startMs)) return null;
  const club = e.title.trim() || e.location?.trim() || "Gig";
  return { club: club.slice(0, 80), startUtcMs: e.startMs, lengthMin: lengthFromEvent(e.startMs, e.endMs) };
}

/** A gig with the same start and club already exists. */
export function isAlreadyAdded(draft: GigDraft, gigs: { club: string; startUtcMs: number }[]): boolean {
  const club = draft.club.trim().toLowerCase();
  return gigs.some((g) => g.startUtcMs === draft.startUtcMs && g.club.trim().toLowerCase() === club);
}

/** Upcoming timed events, earliest first; events that already ended are dropped. */
export function upcomingDrafts(events: CalEvent[], nowMs: number): { event: CalEvent; draft: GigDraft }[] {
  const out: { event: CalEvent; draft: GigDraft }[] = [];
  const seen = new Set<string>();
  for (const event of events) {
    const draft = draftFromEvent(event);
    if (!draft) continue;
    const end = draft.startUtcMs + draft.lengthMin * 60_000;
    if (end <= nowMs) continue;
    // Repeating events share an id: keep each occurrence, drop exact repeats.
    const key = `${event.id}@${draft.startUtcMs}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ event, draft });
  }
  return out.sort((a, b) => a.draft.startUtcMs - b.draft.startUtcMs);
}
