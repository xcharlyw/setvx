/**
 * Cue model: one main cue (the CUE button) and up to 8 hotcues per track.
 * Positions are seconds from track start, rounded to milliseconds.
 */
export const HOTCUE_SLOTS = 8;

export interface Cue {
  /** 0..7 hotcue slot, or -1 for the main cue. */
  slot: number;
  positionSec: number;
  label: string;
}

export const MAIN_CUE_SLOT = -1;

const roundMs = (s: number) => Math.round(s * 1000) / 1000;

/** Clamp into the track and round to a millisecond. */
export function clampPosition(positionSec: number, durationSec: number | null): number {
  let p = Number.isFinite(positionSec) ? Math.max(0, positionSec) : 0;
  if (durationSec != null && durationSec > 0) p = Math.min(p, durationSec);
  return roundMs(p);
}

/** Snap to the nearest beat of a grid starting at `gridStartSec`. */
export function snapToBeat(positionSec: number, bpm: number | null, gridStartSec = 0): number {
  if (!bpm || bpm <= 0) return roundMs(positionSec);
  const beat = 60 / bpm;
  return roundMs(gridStartSec + Math.round((positionSec - gridStartSec) / beat) * beat);
}

function sorted(cues: readonly Cue[]): Cue[] {
  return [...cues].sort((a, b) => a.slot - b.slot);
}

/** Sets (or replaces) the cue in a slot. Returns a new list sorted by slot. */
export function setCue(cues: readonly Cue[], slot: number, positionSec: number, durationSec: number | null, label = ""): Cue[] {
  if (!Number.isInteger(slot) || slot < MAIN_CUE_SLOT || slot >= HOTCUE_SLOTS) throw new RangeError(`Invalid cue slot ${slot}`);
  const next = cues.filter((c) => c.slot !== slot);
  next.push({ slot, positionSec: clampPosition(positionSec, durationSec), label: label.trim().slice(0, 32) });
  return sorted(next);
}

export function removeCue(cues: readonly Cue[], slot: number): Cue[] {
  return sorted(cues.filter((c) => c.slot !== slot));
}

export function hotcues(cues: readonly Cue[]): Cue[] {
  return sorted(cues.filter((c) => c.slot >= 0));
}

export function mainCue(cues: readonly Cue[]): Cue | null {
  return cues.find((c) => c.slot === MAIN_CUE_SLOT) ?? null;
}

/** First free hotcue slot, or null when all 8 are used. */
export function nextFreeSlot(cues: readonly Cue[]): number | null {
  for (let s = 0; s < HOTCUE_SLOTS; s++) if (!cues.some((c) => c.slot === s)) return s;
  return null;
}

/** "1:05.250" */
export function formatCuePosition(sec: number): string {
  const ms = Math.round(sec * 1000);
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${m}:${String(s).padStart(2, "0")}.${String(r).padStart(3, "0")}`;
}

/** "1:05.25", "1:05", "65.25", "65" → seconds, or null. */
export function parseCuePosition(text: string): number | null {
  const t = text.trim().replace(",", ".");
  const m = /^(?:(\d{1,3}):)?(\d{1,5})(?:\.(\d{1,3}))?$/.exec(t);
  if (!m) return null;
  const min = m[1] ? Number(m[1]) : 0;
  const sec = Number(m[2]);
  if (m[1] && sec > 59) return null;
  const frac = m[3] ? Number(`0.${m[3]}`) : 0;
  return roundMs(min * 60 + sec + frac);
}
