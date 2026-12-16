/**
 * Playlist ordering (pure, deterministic; ties keep the current order).
 * "energy" is the user's own 1–10 rating, there is no automatic analysis.
 */
import { keyDistance, parseKey, type CamelotKey } from "./camelot";

export interface OrderTrack {
  id: number;
  bpm: number | null;
  key: string | null;
  energy: number | null;
}

export type OrderMode = "bpm" | "key" | "energy" | "flow";

const unknownLast = <T,>(a: T | null, b: T | null, cmp: (x: T, y: T) => number): number => {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return cmp(a, b);
};

function keyOrder(k: CamelotKey): number {
  return k.number * 2 + (k.letter === "B" ? 1 : 0);
}

function stableSort(tracks: readonly OrderTrack[], cmp: (a: OrderTrack, b: OrderTrack) => number): OrderTrack[] {
  return tracks
    .map((t, i) => ({ t, i }))
    .sort((x, y) => cmp(x.t, y.t) || x.i - y.i)
    .map((x) => x.t);
}

/** Cost of mixing `a` into `b`: lower is smoother. */
export function transitionCost(a: OrderTrack, b: OrderTrack): number {
  let cost = 0;
  if (a.bpm && b.bpm) {
    // Half/double time counts as a match.
    const r = Math.max(a.bpm, b.bpm) / Math.min(a.bpm, b.bpm);
    const pct = Math.min(Math.abs(r - 1), Math.abs(r / 2 - 1)) * 100;
    cost += pct;
  } else cost += 8;
  const d = keyDistance(parseKey(a.key), parseKey(b.key));
  cost += d == null ? 3 : d * 2;
  if (a.energy != null && b.energy != null) cost += Math.abs(b.energy - a.energy) * 0.5;
  return cost;
}

/**
 * "flow": start with the track with the lowest energy (else lowest BPM) and
 * always continue with the cheapest transition from the track before.
 */
function flowOrder(all: readonly OrderTrack[]): OrderTrack[] {
  // Tracks without any data cannot be placed; they go last in their order.
  const blank = all.filter((t) => t.bpm == null && parseKey(t.key) == null && t.energy == null);
  const tracks = all.filter((t) => !blank.includes(t));
  if (tracks.length < 3) return [...tracks, ...blank];
  const rest = [...tracks];
  const startIdx = rest.reduce((best, t, i) => {
    const b = rest[best];
    const c = unknownLast(t.energy, b.energy, (x, y) => x - y) || unknownLast(t.bpm, b.bpm, (x, y) => x - y);
    return c < 0 ? i : best;
  }, 0);
  const out = [rest.splice(startIdx, 1)[0]];
  while (rest.length) {
    const last = out[out.length - 1];
    let bi = 0;
    let bc = Infinity;
    rest.forEach((t, i) => {
      const c = transitionCost(last, t);
      if (c < bc - 1e-9) {
        bc = c;
        bi = i;
      }
    });
    out.push(rest.splice(bi, 1)[0]);
  }
  return [...out, ...blank];
}

export function orderTracks(tracks: readonly OrderTrack[], mode: OrderMode): OrderTrack[] {
  switch (mode) {
    case "bpm":
      return stableSort(tracks, (a, b) => unknownLast(a.bpm, b.bpm, (x, y) => x - y));
    case "key":
      return stableSort(tracks, (a, b) =>
        unknownLast(parseKey(a.key), parseKey(b.key), (x, y) => keyOrder(x) - keyOrder(y)) || unknownLast(a.bpm, b.bpm, (x, y) => x - y),
      );
    case "energy":
      return stableSort(tracks, (a, b) => unknownLast(a.energy, b.energy, (x, y) => x - y) || unknownLast(a.bpm, b.bpm, (x, y) => x - y));
    default:
      return flowOrder(tracks);
  }
}

/** Valid energy rating or null. */
export function parseEnergy(text: string): number | null {
  const n = Number(text.trim());
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : null;
}
