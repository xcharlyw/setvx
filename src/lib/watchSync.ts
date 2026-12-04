/**
 * Keeps the Watch in step automatically: the gig that is running (or the
 * next upcoming one), its track plan and the timer color go to the Watch
 * whenever something changes — no "Send" button. Live changes (late start,
 * +5/−5, stop) stay in step on both devices.
 * Transport: modules/watch-bridge (WatchConnectivity). Nothing else leaves
 * the phone.
 */
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

import * as Bridge from "../../modules/watch-bridge";
import { subscribeDbChanges } from "@/db/db";
import { getGig, gigTracks, listGigs } from "@/db/repo";
import {
  encodePhoneState,
  newerLive,
  pickWatchGig,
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
  scheduleAutoSync();
}

/** Listen to live changes of any gig (outside React). */
export function subscribeLive(l: () => void) {
  liveListeners.add(l);
  return () => {
    liveListeners.delete(l);
  };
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

/** Store a live change made on the iPhone; the auto sync passes it on. */
export function setLive(live: LiveState) {
  storeLive(live);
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

/** What was last sent, without its rev: unchanged content isn't re-sent. */
let lastSentSig: string | null = null;

function send(state: PhoneState): Bridge.SendResult {
  const result = Bridge.sendState(encodePhoneState(state));
  const gigId = state.gig ? Number(state.gig.id.replace(/^gig-/, "")) : null;
  const sent: Sent = { gigId, rev: state.rev, ok: result.ok, reason: result.reason };
  writeJSON(KEYS.watchSent, sent);
  update({ sent, status: Bridge.getStatus() });
  return result;
}

let autoTimer: ReturnType<typeof setTimeout> | null = null;
let recheckTimer: ReturnType<typeof setTimeout> | null = null;

/** Coalesces bursts of changes (e.g. a calendar sync) into one send. */
export function scheduleAutoSync() {
  if (autoTimer) clearTimeout(autoTimer);
  autoTimer = setTimeout(() => {
    autoTimer = null;
    autoSyncWatch();
  }, 400);
}

/** Puts the right gig on the watch if anything about it changed. */
export function autoSyncWatch() {
  const status = Bridge.getStatus();
  update({ status });
  if (!status.supported || !status.activated || !status.paired || !status.installed) return;
  const now = Date.now();
  const pick = pickWatchGig(listGigs(), getLive, now);
  if (recheckTimer) clearTimeout(recheckTimer);
  recheckTimer = null;
  if (pick.recheckAtMs != null) {
    // When the current set's grace time ends, the next gig takes its place.
    const wait = Math.min(pick.recheckAtMs - now + 1000, 2_000_000_000);
    recheckTimer = setTimeout(autoSyncWatch, Math.max(wait, 1000));
  }
  const state = buildState(pick.gigId, colorOverride ?? timerColor());
  const sig = JSON.stringify({ ...state, rev: 0 });
  if (sig === lastSentSig && snapshot.sent?.ok) return;
  const result = send(state);
  lastSentSig = result.ok ? sig : null;
}

/** Called when the timer color changes in Settings. */
export function syncColor(hex: string) {
  colorOverride = hex;
  scheduleAutoSync();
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
  Bridge.addStatusListener((status) => {
    const becameReady = status.installed && status.activated && !(snapshot.status.installed && snapshot.status.activated);
    update({ status });
    if (becameReady) scheduleAutoSync();
  });
  Bridge.addWatchStateListener(applyWatchState);
  const last = Bridge.getLastWatchState();
  if (last) applyWatchState(last);
  subscribeDbChanges(scheduleAutoSync);
  AppState.addEventListener("change", (s) => {
    if (s === "active") scheduleAutoSync();
  });
  scheduleAutoSync();
}

/** Human status line for the gig screen. */
export function describeWatch(s: SyncSnapshot, gigId: number | null): { text: string; tone: "ok" | "warn" | "muted" } {
  const st = s.status;
  if (!st.supported) return { text: "Apple Watch is not available on this device.", tone: "muted" };
  if (!st.activated) return { text: "Connecting to the Watch…", tone: "muted" };
  if (!st.paired) return { text: "No Apple Watch paired with this iPhone.", tone: "warn" };
  if (!st.installed) return { text: "SetVX is not installed on the Watch. Install it in the Watch app on this iPhone.", tone: "warn" };
  if (gigId == null || s.sent?.gigId !== gigId) {
    return { text: "Goes to the Watch automatically when it is your next gig.", tone: "muted" };
  }
  if (!s.sent.ok) return { text: `Sending failed (${s.sent.reason ?? "error"}). SetVX retries when you open it again.`, tone: "warn" };
  if (s.ackRev >= s.sent.rev) return { text: "On the Watch ✓ (confirmed)", tone: "ok" };
  return { text: "Sent. Arrives when the Watch wakes up (open SetVX on the Watch to speed it up).", tone: "muted" };
}
