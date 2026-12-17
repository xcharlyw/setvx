/** Waveform drawing helpers (pure). Peaks are 0…1 amplitudes over the whole track. */

/** Max-pools `peaks` down (or repeats them up) to `bins` columns, so peaks never vanish. */
export function resamplePeaks(peaks: ArrayLike<number>, bins: number): number[] {
  const out: number[] = [];
  const n = peaks.length;
  if (bins <= 0) return out;
  for (let b = 0; b < bins; b++) {
    if (n === 0) {
      out.push(0);
      continue;
    }
    const from = Math.floor((b * n) / bins);
    const to = Math.max(from + 1, Math.ceil(((b + 1) * n) / bins));
    let m = 0;
    for (let i = from; i < Math.min(to, n); i++) m = Math.max(m, peaks[i]);
    out.push(Math.min(1, Math.max(0, m)));
  }
  return out;
}

/** Scales so the loudest peak is 1 (silent tracks stay flat). */
export function normalizePeaks(peaks: ArrayLike<number>): number[] {
  let max = 0;
  for (let i = 0; i < peaks.length; i++) max = Math.max(max, peaks[i]);
  return Array.from({ length: peaks.length }, (_, i) => (max > 0 ? peaks[i] / max : 0));
}

/** Playhead column for a position. */
export function playheadIndex(positionSec: number, durationSec: number | null, bins: number): number {
  if (!durationSec || durationSec <= 0 || bins <= 0) return 0;
  return Math.min(bins - 1, Math.max(0, Math.floor((positionSec / durationSec) * bins)));
}
