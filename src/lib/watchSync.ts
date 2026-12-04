/**
 * Sends the chosen gig, its track plan and the timer color to the Watch and
 * keeps live changes (late start, +5/−5, stop) in step on both devices.
 * Transport: modules/watch-bridge (WatchConnectivity). Nothing else leaves
 * the phone.
 */
import { useSyncExternalStore } from "react";

import * as Bridge from "../../modules/watch-bridge";
import { getGig, gigTracks } from "@/db/repo";
import {
  encodePhoneState,
  gigRunId,
  newerLive,
  syncGigFrom,
  SYNC_VERSION,
  type LiveState,
  type PhoneState,
  type WatchState,
} from "@/domain/sync";
import { checkColor, DEFAULT_TIMER_COLOR } from "@/domain/color";
import { KEYS, readJSON, readString, writeJSON } from "@/lib/settings";

export type { WatchStatus, SendResult } from "../../modules/watch-bridge";

interface Sent {
  /** Database id of the gig on the watch, or null for "no gig". */
  gigId: number | null;
  rev: number;
  /** Result of the last send. */
  ok: boolean;
  reason?: string;
}

interface SyncSnapshot {
  status: Bridge.WatchStatus;
  sent: Sent | null;
  ackRev: number;
}

const liveKey = (runId: string) => `gigLive.${runId}`;
const liveListeners = new Set<() => void>();

let snapshot: SyncSnapshot = {
  status: Bridge.getStatus(),
  sent: readJSON<Sent>(KEYS.watchSent),
  ackRev: readJSON<number>(KEYS.watchAck) ?? 0,
};
const listeners = new Set<() => void>();

function update(patch: Partial<SyncSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useWatchSync(): SyncSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot);
}

// ---------------------------------------------------------------- live state

const liveCache = new Map<string, LiveState | null>();

export function getLive(runId: string): LiveState | null {
  if (!liveCache.has(runId)) liveCache.set(runId, readJSON<LiveState>(liveKey(runId)));
  return liveCache.get(runId) ?? null;
}

function storeLive(live: LiveState) {
  writeJSON(liveKey(live.gigId), live);
  liveCache.set(live.gigId, live);
  liveListeners.forEach((l) => l());
}

/** The live state of a gig, updated when it changes here or on the watch. */
export function useLive(runId: string): LiveState | null {
  return useSyncExternalStore(
    (l) => {
      liveListeners.add(l);
      return () => {
        liveListeners.delete(l);
      };
    },
    () => getLive(runId),
  );
}

/** Store a live change made on the iPhone and pass it on to the watch. */
export function setLive(live: LiveState) {
  storeLive(live);
  if (snapshot.sent?.gigId != null && gigRunId(snapshot.sent.gigId) === live.gigId) resyncWatch();
}


// ---------------------------------------------------------------- sending

function timerColor(): string {
  const stored = readString(KEYS.timerColor);
  return stored && checkColor(stored) !== "tooDark" ? stored : DEFAULT_TIMER_COLOR;
}

function buildState(gigId: number | null, colorHex: string): PhoneState {
  const gig = gigId != null ? getGig(gigId) : null;
  const sync = gig ? syncGigFrom(gig, gigTracks(gig.id)) : null;
  return {
    v: SYNC_VERSION,
    rev: Date.now(),
    colorHex,
    gig: sync,
    live: sync ? getLive(sync.id) : null,
  };
}

let colorOverride: string | null = null;

/** Send a gig (or none) to the watch. */
export function sendGigToWatch(gigId: number | null): Bridge.SendResult {
  const state = buildState(gigId, colorOverride ?? timerColor());
  const result = Bridge.sendState(encodePhoneState(state));
  const sent: Sent = { gigId: state.gig ? gigId : null, rev: state.rev, ok: result.ok, reason: result.reason };
  writeJSON(KEYS.watchSent, sent);
  update({ sent, status: Bridge.getStatus() });
  return result;
}

/** Re-send what the watch has, e.g. after the gig, its plan or the color changed. */
export function resyncWatch() {
  if (!snapshot.sent) return;
  sendGigToWatch(snapshot.sent.gigId);
}

/** Called when the timer color changes in Settings. */
export function syncColor(hex: string) {
  colorOverride = hex;
  if (snapshot.sent) sendGigToWatch(snapshot.sent.gigId);
  else if (snapshot.status.installed) sendGigToWatch(null);
}

export function isGigOnWatch(gigId: number): boolean {
  return snapshot.sent?.gigId === gigId;
}

export async function testVibrationOnWatch(): Promise<void> {
  await Bridge.sendMessage(JSON.stringify({ type: "testVibration" }));
}

// ---------------------------------------------------------------- receiving

function applyWatchState(json: string) {
  let state: WatchState;
  try {
    state = JSON.parse(json) as WatchState;
  } catch {
    return;
  }
  if (state.v !== SYNC_VERSION) return;
  if (state.ackRev > snapshot.ackRev) {
    writeJSON(KEYS.watchAck, state.ackRev);
    update({ ackRev: state.ackRev });
  }
  if (state.live) {
    const mine = getLive(state.live.gigId);
    const next = newerLive(mine, state.live);
    if (next && next !== mine) storeLive(next);
  }
}

let started = false;

/** Call once at app start. */
export function startWatchSync() {
  if (started) return;
  started = true;
  Bridge.addStatusListener((status) => update({ status }));
  Bridge.addWatchStateListener(applyWatchState);
  const last = Bridge.getLastWatchState();
  if (last) applyWatchState(last);
  update({ status: Bridge.getStatus() });
}

/** Human status line for the gig screen. */
export function describeWatch(s: SyncSnapshot, gigId: number | null): { text: string; tone: "ok" | "warn" | "muted" } {
  const st = s.status;
  if (!st.supported) return { text: "Apple Watch is not available on this device.", tone: "muted" };
  if (!st.activated) return { text: "Connecting to the Watch…", tone: "muted" };
  if (!st.paired) return { text: "No Apple Watch paired with this iPhone.", tone: "warn" };
  if (!st.installed) return { text: "SetVX is not installed on the Watch. Install it in the Watch app on this iPhone.", tone: "warn" };
  if (gigId == null || s.sent?.gigId !== gigId) {
    return { text: st.reachable ? "Watch connected. This gig is not on the Watch." : "Watch paired. This gig is not on the Watch.", tone: "muted" };
  }
  if (!s.sent.ok) return { text: `Sending failed (${s.sent.reason ?? "error"}). Try again.`, tone: "warn" };
  if (s.ackRev >= s.sent.rev) return { text: "On the Watch ✓ (confirmed)", tone: "ok" };
  return { text: "Sent. Arrives when the Watch wakes up (open SetVX on the Watch to speed it up).", tone: "muted" };
}
