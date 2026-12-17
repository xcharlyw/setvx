/**
 * Tempo estimate from a loudness envelope (pure). The native engine returns
 * the envelope (RMS per 10 ms); this finds the beat period by autocorrelation
 * of the onsets, then refines BPM and the first beat on a fine grid.
 * It is an estimate: electronic 4/4 works well, other music may be off by
 * half/double time, which the UI lets you flip.
 */
export const ENVELOPE_RATE_HZ = 100;

export interface BpmEstimate {
  bpm: number;
  /** Time of a beat near the start, seconds. */
  gridStartSec: number;
}

export function estimateBpm(envelope: ArrayLike<number>, rateHz = ENVELOPE_RATE_HZ, minBpm = 70, maxBpm = 180): BpmEstimate | null {
  const n = envelope.length;
  if (n < rateHz * 8) return null;
  const onset = new Float64Array(n);
  let energy = 0;
  for (let i = 1; i < n; i++) {
    const d = envelope[i] - envelope[i - 1];
    if (d > 0) {
      onset[i] = d;
      energy += d;
    }
  }
  if (!(energy > 0)) return null;

  const acf = (lag: number) => {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += onset[i] * onset[i + lag];
    return s / (n - lag);
  };
  const minLag = Math.max(2, Math.floor((60 / maxBpm) * rateHz));
  const maxLag = Math.ceil((60 / minBpm) * rateHz);
  let bestLag = -1;
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const score = acf(lag) + 0.5 * acf(lag * 2);
    if (score > best) {
      best = score;
      bestLag = lag;
    }
  }
  if (bestLag < 0) return null;

  // Fine search: BPM near the coarse value × beat offset, scored on onsets at beat times.
  const at = (t: number) => {
    const i = Math.floor(t);
    if (i < 0 || i + 1 >= n) return 0;
    const f = t - i;
    return onset[i] * (1 - f) + onset[i + 1] * f;
  };
  const coarseBpm = (60 * rateHz) / bestLag;
  let top = { bpm: coarseBpm, offset: 0, score: -1 };
  for (let bpm = Math.max(minBpm, coarseBpm - 3); bpm <= Math.min(maxBpm, coarseBpm + 3) + 1e-9; bpm += 0.05) {
    const period = (60 * rateHz) / bpm;
    const beats = Math.floor((n - 1) / period);
    for (let offset = 0; offset < period; offset += 1) {
      let s = 0;
      for (let k = 0; k < beats; k++) s += at(offset + k * period);
      if (s > top.score) top = { bpm, offset, score: s };
    }
  }
  if (top.score <= 0) return null;
  return { bpm: Math.round(top.bpm * 10) / 10, gridStartSec: Math.round((top.offset / rateHz) * 1000) / 1000 };
}

/** Half / double time, kept in a DJ-sane range. */
export function flipBpm(bpm: number, direction: "half" | "double"): number {
  const v = direction === "half" ? bpm / 2 : bpm * 2;
  return Math.round(v * 10) / 10;
}
