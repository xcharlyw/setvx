/**
 * Two-deck phone mixer maths (pure): channel gain, EQ, pitch fader and the
 * CUE / hotcue button behaviour. The audio engine itself is native
 * (modules/deck-audio); it only receives the numbers computed here.
 */
import { crossfaderGains, type CrossfaderCurve } from "./crossfader";
import { clampPosition, mainCue, setCue, snapToBeat, MAIN_CUE_SLOT, type Cue } from "./cues";

export type DeckId = "A" | "B";

/** Hotcue buttons on the phone: A–D = slots 0–3. */
export const MIXER_HOTCUES = 4;
export const HOTCUE_NAMES = ["A", "B", "C", "D"] as const;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(x) ? x : 0));

/** Final gain of both decks: channel volume (0..1) × crossfader gain. */
export function deckGains(
  volumeA: number,
  volumeB: number,
  crossfader: number,
  curve: CrossfaderCurve = "smooth",
): { a: number; b: number } {
  const xf = crossfaderGains(crossfader, curve);
  return { a: clamp(volumeA, 0, 1) * xf.a, b: clamp(volumeB, 0, 1) * xf.b };
}

// ---------- EQ ----------

export const EQ_MIN_DB = -26;
export const EQ_MAX_DB = 6;

/** Knob −1…+1 (0 = flat) → dB. Full left is a near-kill, full right a modest boost. */
export function eqDb(knob: number): number {
  const k = clamp(knob, -1, 1);
  const db = k < 0 ? -k * EQ_MIN_DB : k * EQ_MAX_DB;
  return Math.round(db * 100) / 100;
}

export interface EqKnobs {
  low: number;
  mid: number;
  high: number;
}

export const FLAT_EQ: EqKnobs = { low: 0, mid: 0, high: 0 };

/** Band layout shared with the native engine: low shelf, mid peak, high shelf. */
export const EQ_BANDS = [
  { name: "low", freq: 120, kind: "lowShelf" },
  { name: "mid", freq: 1000, kind: "peak", bandwidth: 1.5 },
  { name: "high", freq: 8000, kind: "highShelf" },
] as const;

// ---------- Pitch / tempo ----------

export const PITCH_RANGES = [6, 8, 16] as const;

/** Pitch fader −1…+1 → percent within the range. Up = faster, like a deck. */
export function pitchPercentFromFader(fader: number, rangePercent: number): number {
  return Math.round(clamp(fader, -1, 1) * rangePercent * 100) / 100;
}

export function faderFromPitchPercent(percent: number, rangePercent: number): number {
  return rangePercent > 0 ? clamp(percent / rangePercent, -1, 1) : 0;
}

export const rateFromPitch = (percent: number) => 1 + percent / 100;

/** The BPM you hear: the track's BPM times the playback rate. */
export function effectiveBpm(trackBpm: number | null, rate: number): number | null {
  return trackBpm && trackBpm > 0 ? trackBpm * rate : null;
}

// ---------- CUE / hotcue buttons ----------

export interface TransportInput {
  playing: boolean;
  positionSec: number;
  durationSec: number | null;
  cues: readonly Cue[];
  bpm: number | null;
  gridStartSec: number;
}

export interface TransportResult {
  cues: Cue[];
  /** Jump here (seconds). */
  seekTo?: number;
  /** Stop playback after the jump. */
  pause?: boolean;
}

const NEAR_SEC = 0.05;

/**
 * CUE button, CDJ style: while playing, jump back to the cue and stop; while
 * stopped away from the cue, set the cue here (snapped to the beat grid);
 * while stopped on the cue, nothing changes. With no cue yet, playing → the
 * cue is set at the current spot.
 */
export function pressCue(s: TransportInput): TransportResult {
  const cue = mainCue(s.cues);
  const here = clampPosition(snapToBeat(s.positionSec, s.bpm, s.gridStartSec), s.durationSec);
  if (s.playing && cue) return { cues: [...s.cues], seekTo: cue.positionSec, pause: true };
  if (!s.playing && cue && Math.abs(cue.positionSec - s.positionSec) <= NEAR_SEC) return { cues: [...s.cues], seekTo: cue.positionSec };
  return { cues: setCue(s.cues, MAIN_CUE_SLOT, here, s.durationSec), seekTo: undefined };
}

/** Hotcue button: empty slot → set it here; set slot → jump there (play state is kept). */
export function pressHotcue(s: TransportInput, slot: number): TransportResult {
  if (!Number.isInteger(slot) || slot < 0 || slot >= MIXER_HOTCUES) throw new RangeError(`Invalid hotcue ${slot}`);
  const cue = s.cues.find((c) => c.slot === slot);
  if (cue) return { cues: [...s.cues], seekTo: cue.positionSec };
  const here = clampPosition(snapToBeat(s.positionSec, s.bpm, s.gridStartSec), s.durationSec);
  return { cues: setCue(s.cues, slot, here, s.durationSec) };
}

/** Where PLAY starts from when the track ended (or never started). */
export function playStart(positionSec: number, durationSec: number | null): number {
  return durationSec != null && positionSec >= durationSec - 0.05 ? 0 : positionSec;
}
