/**
 * Keeps gigs in step with the chosen iPhone Calendar(s): runs at app start,
 * whenever SetVX comes back to the foreground and when the calendar choice
 * changes. Read-only on the calendar side; everything stays on the phone.
 * iOS doesn't let SetVX watch the calendar while it is closed, so a change
 * made in the calendar arrives the next time SetVX is opened.
 */
import * as Calendar from "expo-calendar";
import { AppState } from "react-native";

import { parseKeywords } from "@/domain/calendarGig";
import { planCalendarSync, type CalSyncEvent } from "@/domain/calendarSync";
import { applyCalendarActions, listCalendarLinks } from "@/db/repo";
import { deviceZone } from "@/lib/deviceZone";
import { KEYS, readJSON, readString, writeJSON, writeString } from "@/lib/settings";

const DAY_MS = 86_400_000;
export const LOOK_AHEAD_DAYS = 365;

export interface CalendarSyncStatus {
  atMs: number;
  ok: boolean;
  created: number;
  updated: number;
  deleted: number;
  error?: string;
}

export function chosenCalendarIds(): string[] {
  const v = readJSON<unknown>(KEYS.calendarIds);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

export function ignoredKeys(): string[] {
  return readJSON<string[]>(KEYS.calendarIgnored) ?? [];
}

/** Let a removed event become a gig again. */
export function unignoreKey(key: string) {
  writeJSON(
    KEYS.calendarIgnored,
    ignoredKeys().filter((k) => k !== key),
  );
  void syncCalendars();
}

/** Only events mentioning one of these words become gigs (empty = all). */
export function calendarKeywords(): string[] {
  return parseKeywords(readString(KEYS.calendarFilter));
}

export function setCalendarFilter(raw: string) {
  const clean = parseKeywords(raw).join(", ");
  writeString(KEYS.calendarFilter, clean || null);
  void syncCalendars();
}

export function setChosenCalendarIds(ids: string[]) {
  writeJSON(KEYS.calendarIds, ids);
  void syncCalendars();
}

/** Reads the chosen calendars' events (now − 1 day … now + 1 year). */
export async function readCalendarEvents(ids: string[], nowMs: number): Promise<CalSyncEvent[]> {
  const start = new Date(nowMs - DAY_MS);
  const end = new Date(nowMs + LOOK_AHEAD_DAYS * DAY_MS);
  // One calendar at a time, so every event is tagged with its calendar for sure.
  const out: CalSyncEvent[] = [];
  for (const calendarId of ids) {
    const events = await Calendar.listEvents([calendarId], start, end);
    for (const e of events) out.push(toSyncEvent(e, calendarId));
  }
  return out;
}

function toSyncEvent(e: Awaited<ReturnType<typeof Calendar.listEvents>>[number], calendarId: string): CalSyncEvent {
  return {
    id: e.id,
    calendarId,
    title: e.title ?? "",
    location: e.location ?? null,
    notes: e.notes ?? null,
    startMs: new Date(e.startDate).getTime(),
    endMs: new Date(e.endDate).getTime(),
    allDay: !!e.allDay,
  };
}

let running: Promise<void> | null = null;
let again = false;

/** One sync pass; calls during a pass queue one more pass. */
export function syncCalendars(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await syncOnce();
      } while (again);
    } finally {
      running = null;
    }
  })();
  return running;
}

async function syncOnce() {
  const wanted = chosenCalendarIds();
  if (!wanted.length) return;
  try {
    const perm = await Calendar.getCalendarPermissions();
    if (!perm.granted) return;
    const existing = new Set((await Calendar.getCalendars(Calendar.EntityTypes.EVENT)).map((c) => c.id));
    // A calendar that vanished (account removed or not synced yet) is skipped,
    // so its gigs are kept rather than deleted.
    const ids = wanted.filter((id) => existing.has(id));
    const now = Date.now();
    const events = await readCalendarEvents(ids, now);
    const actions = planCalendarSync({
      events,
      gigs: listCalendarLinks(),
      calendarIds: ids,
      ignoredKeys: new Set(ignoredKeys()),
      keywords: calendarKeywords(),
      nowMs: now,
      windowEndMs: now + LOOK_AHEAD_DAYS * DAY_MS,
    });
    const r = applyCalendarActions(actions, deviceZone());
    writeJSON(KEYS.calendarStatus, { atMs: now, ok: true, ...r } satisfies CalendarSyncStatus);
  } catch (e) {
    writeJSON(KEYS.calendarStatus, {
      atMs: Date.now(),
      ok: false,
      created: 0,
      updated: 0,
      deleted: 0,
      error: e instanceof Error ? e.message : String(e),
    } satisfies CalendarSyncStatus);
  }
}

let started = false;

/** Call once at app start. */
export function startCalendarSync() {
  if (started) return;
  started = true;
  void syncCalendars();
  AppState.addEventListener("change", (s) => {
    if (s === "active") void syncCalendars();
  });
}
