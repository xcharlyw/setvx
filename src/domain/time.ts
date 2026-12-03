/**
 * Venue time zones. A gig's start is stored as a UTC instant plus the IANA
 * zone of the venue; the local date/time the user typed is converted here.
 *
 * Only `Intl.DateTimeFormat#format` with a `timeZone` is used (available in
 * Hermes on iOS and in Node); the output is read back as plain digit groups,
 * so it does not depend on `formatToParts` or on locale punctuation.
 */

export const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export interface LocalDateTime {
  /** "YYYY-MM-DD" */
  date: string;
  /** "HH:mm" (24 h) */
  time: string;
}

interface Wall {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  s: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      // hour12:false (not hourCycle) is the most widely honoured way to get 0–23.
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(zone, f);
  }
  return f;
}

export function isValidZone(zone: string): boolean {
  if (!zone) return false;
  try {
    formatter(zone).format(0);
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock fields of an instant in a zone. */
function wallAt(utcMs: number, zone: string): Wall {
  const groups = formatter(zone).format(utcMs).match(/\d+/g);
  if (!groups || groups.length < 6) throw new Error(`Cannot read the time in ${zone}`);
  const [mo, d, y, h, mi, s] = groups.map(Number);
  return { y, mo, d, h: h === 24 ? 0 : h, mi, s };
}

function wallAsUtc(w: Wall): number {
  return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s);
}

/** UTC offset of `zone` at an instant, in ms (Berlin in summer: +7_200_000). */
export function zoneOffsetMs(zone: string, utcMs: number): number {
  const whole = Math.floor(utcMs / 1000) * 1000;
  return wallAsUtc(wallAt(whole, zone)) - whole;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{2}):(\d{2})$/;

export function parseLocal(local: LocalDateTime): Wall | null {
  const dm = DATE_RE.exec(local.date);
  const tm = TIME_RE.exec(local.time);
  if (!dm || !tm) return null;
  const w: Wall = { y: +dm[1], mo: +dm[2], d: +dm[3], h: +tm[1], mi: +tm[2], s: 0 };
  if (w.mo < 1 || w.mo > 12 || w.d < 1 || w.h > 23 || w.mi > 59) return null;
  // Reject 2026-02-31 and friends.
  const check = new Date(wallAsUtc(w));
  if (check.getUTCDate() !== w.d || check.getUTCMonth() !== w.mo - 1) return null;
  return w;
}

export type ZonedResult =
  | { kind: "ok"; utcMs: number }
  /** The time does not exist (clocks jump forward over it). */
  | { kind: "gap" }
  /** The time happens twice (clocks fall back); earlier = first pass. */
  | { kind: "ambiguous"; earlierMs: number; laterMs: number }
  | { kind: "invalid"; reason: string };

/** Local venue date + time → UTC instant, with DST gaps and overlaps reported. */
export function zonedToUtc(local: LocalDateTime, zone: string): ZonedResult {
  const w = parseLocal(local);
  if (!w) return { kind: "invalid", reason: "Invalid date or time." };
  if (!isValidZone(zone)) return { kind: "invalid", reason: `Unknown time zone "${zone}".` };

  const guess = wallAsUtc(w);
  const offsets = new Set([
    zoneOffsetMs(zone, guess - DAY_MS),
    zoneOffsetMs(zone, guess),
    zoneOffsetMs(zone, guess + DAY_MS),
  ]);
  const hits = new Set<number>();
  for (const off of offsets) {
    const candidate = guess - off;
    if (wallAsUtc(wallAt(candidate, zone)) === guess) hits.add(candidate);
  }
  const sorted = [...hits].sort((a, b) => a - b);
  if (sorted.length === 0) return { kind: "gap" };
  if (sorted.length === 1) return { kind: "ok", utcMs: sorted[0] };
  return { kind: "ambiguous", earlierMs: sorted[0], laterMs: sorted[sorted.length - 1] };
}

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);

export interface ZonedParts {
  date: string;
  time: string;
  weekday: (typeof WEEKDAYS)[number];
  /** "Sat 14 Mar" */
  dayLabel: string;
  /** "+01:00" */
  offsetLabel: string;
}

export function weekdayOf(date: string): (typeof WEEKDAYS)[number] {
  const [y, m, d] = date.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** Shift a "YYYY-MM-DD" by whole days. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
}

export function dayLabel(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${weekdayOf(date)} ${d} ${MONTHS[m - 1]}`;
}

export function formatOffset(offsetMs: number): string {
  const sign = offsetMs < 0 ? "−" : "+";
  const total = Math.round(Math.abs(offsetMs) / 60_000);
  return `${sign}${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

/** An instant as seen in a zone. */
export function inZone(utcMs: number, zone: string): ZonedParts {
  const w = wallAt(Math.floor(utcMs / 1000) * 1000, zone);
  const date = `${w.y}-${pad2(w.mo)}-${pad2(w.d)}`;
  return {
    date,
    time: `${pad2(w.h)}:${pad2(w.mi)}`,
    weekday: weekdayOf(date),
    dayLabel: dayLabel(date),
    offsetLabel: formatOffset(zoneOffsetMs(zone, utcMs)),
  };
}

/** Sets that start between 00:00 and 05:59 belong to the night before. */
export const AFTER_MIDNIGHT_UNTIL_HOUR = 6;

export function isAfterMidnight(time: string): boolean {
  const h = Number(time.slice(0, 2));
  return h < AFTER_MIDNIGHT_UNTIL_HOUR;
}

/** "Night of Fri → Sat" for a 00:00–05:59 start, otherwise null. */
export function nightLabel(date: string, time: string): string | null {
  if (!isAfterMidnight(time)) return null;
  return `Night of ${weekdayOf(addDays(date, -1))} → ${weekdayOf(date)}`;
}

export interface GigTimeSummary {
  /** "Sat 14 Mar · 23:30 – 01:00" in venue time */
  venue: string;
  /** Same in device time, or null when the device shows the same wall time. */
  device: string | null;
  night: string | null;
  /** The end falls on another day than the start (venue time). */
  endsNextDay: boolean;
}

export function summarizeGigTime(startUtcMs: number, lengthMin: number, venueZone: string, deviceZone: string): GigTimeSummary {
  const endUtc = startUtcMs + lengthMin * 60_000;
  const s = inZone(startUtcMs, venueZone);
  const e = inZone(endUtc, venueZone);
  const venue = `${s.dayLabel} · ${s.time} – ${e.time}${e.date !== s.date ? ` (${e.weekday})` : ""}`;
  let device: string | null = null;
  if (isValidZone(deviceZone) && zoneOffsetMs(deviceZone, startUtcMs) !== zoneOffsetMs(venueZone, startUtcMs)) {
    const ds = inZone(startUtcMs, deviceZone);
    const de = inZone(endUtc, deviceZone);
    device = `${ds.dayLabel} · ${ds.time} – ${de.time}${de.date !== ds.date ? ` (${de.weekday})` : ""}`;
  }
  return { venue, device, night: nightLabel(s.date, s.time), endsNextDay: e.date !== s.date };
}

/** Human text for a DST problem, for the gig form. */
export function dstMessage(result: ZonedResult, local: LocalDateTime, zone: string): string | null {
  if (result.kind === "gap") {
    return `${local.time} does not exist on ${dayLabel(local.date)} in ${zone}: the clocks jump forward. Pick another start time.`;
  }
  if (result.kind === "ambiguous") {
    return `${local.time} happens twice on ${dayLabel(local.date)} in ${zone}: the clocks go back. Choose which one.`;
  }
  if (result.kind === "invalid") return result.reason;
  return null;
}
