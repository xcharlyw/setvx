/**
 * Two-deck tempo sync maths (pure). The master deck keeps its tempo; the
 * other deck is rate-adjusted to match, using half/double time when that
 * needs a much smaller change (e.g. 70 vs 140 BPM).
 */
export interface SyncResult {
  /** Playback rate for the follower deck (1 = unchanged). */
  rate: number;
  /** Pitch fader equivalent in percent, e.g. +2.34. */
  pitchPercent: number;
  /** Which multiple of the follower's BPM was matched. */
  multiple: 0.5 | 1 | 2;
  /** Follower BPM after the rate change. */
  resultingBpm: number;
  /** Within the pitch range of the deck (default ±8 %). */
  withinRange: boolean;
}

export const DEFAULT_PITCH_RANGE_PERCENT = 8;

export function syncRate(masterBpm: number, followerBpm: number, rangePercent = DEFAULT_PITCH_RANGE_PERCENT): SyncResult | null {
  if (!(masterBpm > 0) || !(followerBpm > 0)) return null;
  const options: (0.5 | 1 | 2)[] = [1, 0.5, 2];
  let best: { m: 0.5 | 1 | 2; rate: number } | null = null;
  for (const m of options) {
    const rate = masterBpm / (followerBpm * m);
    if (!best || Math.abs(rate - 1) < Math.abs(best.rate - 1) - 1e-12) best = { m, rate };
  }
  const { m, rate } = best!;
  const pitchPercent = Math.round((rate - 1) * 10000) / 100;
  return {
    rate,
    pitchPercent,
    multiple: m,
    resultingBpm: followerBpm * m * rate,
    withinRange: Math.abs(pitchPercent) <= rangePercent + 1e-9,
  };
}

/** Seconds → bpm-aware beat phase in [0, 1). */
export function beatPhase(positionSec: number, bpm: number, gridStartSec = 0): number {
  const beats = ((positionSec - gridStartSec) * bpm) / 60;
  return beats - Math.floor(beats);
}

/**
 * How far (in seconds of the follower's own timeline) to move the follower so
 * its beats line up with the master's. Result is the shortest move, within
 * half a beat either way.
 */
export function phaseNudgeSec(
  master: { positionSec: number; bpm: number; gridStartSec?: number },
  follower: { positionSec: number; bpm: number; gridStartSec?: number; rate?: number },
): number {
  const pm = beatPhase(master.positionSec, master.bpm, master.gridStartSec ?? 0);
  const pf = beatPhase(follower.positionSec, follower.bpm, follower.gridStartSec ?? 0);
  let d = pm - pf;
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  const beatSec = 60 / follower.bpm;
  return Math.round(d * beatSec * 1e6) / 1e6;
}

/** "+2.3%" / "−1.0%" */
export function formatPitch(percent: number): string {
  const sign = percent > 0 ? "+" : percent < 0 ? "−" : "±";
  return `${sign}${Math.abs(percent).toFixed(1)}%`;
}
