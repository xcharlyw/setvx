/**
 * Crossfader gains (pure). Position −1 = deck A only, +1 = deck B only.
 * "smooth" is equal-power (constant loudness), "sharp" keeps both decks
 * full until close to the ends of the travel, "linear" is a plain blend.
 */
export type CrossfaderCurve = "smooth" | "sharp" | "linear";

export interface DeckGains {
  a: number;
  b: number;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function crossfaderGains(position: number, curve: CrossfaderCurve = "smooth"): DeckGains {
  const p = clamp(Number.isFinite(position) ? position : 0, -1, 1);
  const x = (p + 1) / 2; // 0 = A, 1 = B
  switch (curve) {
    case "linear":
      return { a: 1 - x, b: x };
    case "sharp":
      // Both decks full until 10 % of the travel is left, then a short fade.
      return { a: clamp((1 - x) / 0.1, 0, 1), b: clamp(x / 0.1, 0, 1) };
    default:
      return { a: Math.cos((x * Math.PI) / 2), b: Math.sin((x * Math.PI) / 2) };
  }
}
