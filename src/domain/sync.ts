/**
 * iPhone ↔ Watch sync format (WatchConnectivity, JSON). Mirrored in
 * targets/watch/Core/SyncCore.swift and checked by test-vectors/sync.json.
 *
 * - The iPhone owns the PLAN: gig, start, length, alert offsets, tracks.
 *   It sends the whole state as the application context (latest wins,
 *   delivered when the watch wakes, so it works without the phone nearby
 *   afterwards).
 * - LIVE changes (late start, +5/−5, stop) can happen on either device.
 *   Each carries `editedAtMs`; the newer edit wins on both sides, so a
 *   sync never silently drops a change made on the watch.
 */
import { MINUTE_MS, type TimerRun } from "./timer";

export const SYNC_VERSION = 1;

export interface SyncTrack {
  t: string;
  a: string;
  bpm: number | null;
  key: string | null;
  d: number | null;
}

export interface SyncGig {
  /** "gig-<db id>", also the TimerRun id. */
  id: string;
  title: string;
  plannedStartMs: number;
  durationMs: number;
  preStartOffsetsMin: number[];
  timeLeftOffsetsMin: number[];
  zone: string;
  tracks: SyncTrack[];
}

export interface LiveState {
  gigId: string;
  actualStartMs: number | null;
  adjustMs: number;
  stoppedAtMs: number | null;
  /** When this live state was last changed (0 = never changed). */
  editedAtMs: number;
}

/** iPhone → Watch (application context). */
export interface PhoneState {
  v: number;
  /** Increases with every send (ms timestamp). */
  rev: number;
  colorHex: string;
  gig: SyncGig | null;
  live: LiveState | null;
}

/** Watch → iPhone (user info transfer). */
export interface WatchState {
  v: number;
  /** Last PhoneState.rev the watch applied. */
  ackRev: number;
  live: LiveState | null;
}

export function gigRunId(dbId: number): string {
  return `gig-${dbId}`;
}

export function emptyLive(gigId: string): LiveState {
  return { gigId, actualStartMs: null, adjustMs: 0, stoppedAtMs: null, editedAtMs: 0 };
}

/** The newer of two live states for the same gig (ties keep `a`). */
export function newerLive(a: LiveState | null, b: LiveState | null): LiveState | null {
  if (!a) return b;
  if (!b) return a;
  if (a.gigId !== b.gigId) return a;
  return b.editedAtMs > a.editedAtMs ? b : a;
}

export function liveOf(run: TimerRun, editedAtMs: number): LiveState {
  return { gigId: run.id, actualStartMs: run.actualStartMs, adjustMs: run.adjustMs, stoppedAtMs: run.stoppedAtMs, editedAtMs };
}

export function hasLiveChanges(live: LiveState | null): boolean {
  return !!live && (live.actualStartMs != null || live.adjustMs !== 0 || live.stoppedAtMs != null);
}

/** The timer run for a gig with its live state applied. */
export function runForGig(gig: SyncGig, live: LiveState | null): TimerRun {
  const l = live && live.gigId === gig.id ? live : null;
  return {
    id: gig.id,
    kind: "gig",
    plannedStartMs: gig.plannedStartMs,
    actualStartMs: l?.actualStartMs ?? null,
    durationMs: gig.durationMs,
    adjustMs: l?.adjustMs ?? 0,
    stoppedAtMs: l?.stoppedAtMs ?? null,
    preStartOffsetsMin: gig.preStartOffsetsMin,
    timeLeftOffsetsMin: gig.timeLeftOffsetsMin,
  };
}

export interface GigSource {
  id: number;
  club: string;
  startUtcMs: number;
  zone: string;
  lengthMin: number;
  preOffsetsMin: number[];
  leftOffsetsMin: number[];
}

export interface TrackSource {
  title: string;
  artist: string;
  bpm: number | null;
  key: string | null;
  durationSec: number | null;
}

export function syncGigFrom(gig: GigSource, tracks: TrackSource[]): SyncGig {
  return {
    id: gigRunId(gig.id),
    title: gig.club,
    plannedStartMs: gig.startUtcMs,
    durationMs: gig.lengthMin * MINUTE_MS,
    preStartOffsetsMin: gig.preOffsetsMin,
    timeLeftOffsetsMin: gig.leftOffsetsMin,
    zone: gig.zone,
    tracks: tracks.map((t) => ({ t: t.title, a: t.artist, bpm: t.bpm, key: t.key, d: t.durationSec })),
  };
}

/** WatchConnectivity's context limit is ~65 KB; keep well below it. */
export const MAX_PAYLOAD_BYTES = 60_000;

export function encodePhoneState(state: PhoneState): string {
  let json = JSON.stringify(state);
  if (json.length <= MAX_PAYLOAD_BYTES || !state.gig) return json;
  // Very long plans: drop track details from the end until it fits.
  const tracks = [...state.gig.tracks];
  while (json.length > MAX_PAYLOAD_BYTES && tracks.length > 0) {
    tracks.pop();
    json = JSON.stringify({ ...state, gig: { ...state.gig, tracks } });
  }
  return json;
}

/** After a set's end, it stays "the gig on the Watch" this long (overtime, wrap-up). */
export const WATCH_GRACE_MS = 60 * MINUTE_MS;

export interface GigTiming {
  id: number;
  startUtcMs: number;
  lengthMin: number;
}

/** End of a gig including late start and ±5 from its live state. */
export function gigEndMs(g: GigTiming, live: LiveState | null): number {
  const start = live?.actualStartMs ?? g.startUtcMs;
  return start + g.lengthMin * MINUTE_MS + (live?.adjustMs ?? 0);
}

/**
 * The gig that belongs on the Watch: the one running now (until
 * WATCH_GRACE_MS after its end, unless stopped), else the next upcoming one.
 * Returns its id and when to look again (null = nothing scheduled).
 */
export function pickWatchGig(
  gigs: GigTiming[],
  live: (runId: string) => LiveState | null,
  nowMs: number,
): { gigId: number | null; recheckAtMs: number | null } {
  const sorted = [...gigs].sort((a, b) => a.startUtcMs - b.startUtcMs || a.id - b.id);
  for (const g of sorted) {
    const l = live(gigRunId(g.id));
    if (l?.stoppedAtMs != null) continue; // finished on a device
    const until = gigEndMs(g, l) + WATCH_GRACE_MS;
    if (until > nowMs) return { gigId: g.id, recheckAtMs: until };
  }
  return { gigId: null, recheckAtMs: null };
}
