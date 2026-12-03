/**
 * Timer model shared by the iPhone timer and (by hand, in Swift) the watch:
 * targets/watch/Core/TimerCore.swift mirrors this file. Both are checked
 * against the same golden vectors in test-vectors/ — change them together.
 *
 * Pure: no React, no Date.now(). Every instant is epoch milliseconds and is
 * passed in. Remaining time is always computed from ONE absolute end
 * instant, so the iPhone and the watch show the same time and a slow frame
 * or a blink can never delay the countdown.
 */

export const MINUTE_MS = 60_000;
export const SECOND_MS = 1_000;
/** Blinking starts when 5:00 or less is left (and continues in overtime). */
export const BLINK_THRESHOLD_MS = 5 * MINUTE_MS;
/** +5 / −5 step. */
export const ADJUST_STEP_MS = 5 * MINUTE_MS;
/** −5 never leaves less than this much time on the clock. */
export const MIN_REMAINING_AFTER_MINUS_MS = 1 * MINUTE_MS;
/** Longest set the display can show (H:MM:SS with one hour digit). */
export const MAX_SET_MS = (9 * 60 + 59) * MINUTE_MS;

export type TimerKind = "quick" | "gig";

export interface TimerRun {
  id: string;
  kind: TimerKind;
  /** Gig: planned set start (UTC instant). Quick timer: null. */
  plannedStartMs: number | null;
  /** When the set actually started (late/early start or quick timer start). */
  actualStartMs: number | null;
  /** Planned set length. */
  durationMs: number;
  /** Sum of all +5 / −5 presses (moves the end only). */
  adjustMs: number;
  /** Set ended by the DJ. */
  stoppedAtMs: number | null;
  /** Minutes before the start, e.g. [20, 10]. Ignored for quick timers. */
  preStartOffsetsMin: number[];
  /** Minutes left, e.g. [10, 5]. */
  timeLeftOffsetsMin: number[];
}

export type TimerPhase = "upcoming" | "running" | "overtime" | "stopped";

/** Instants are kept on whole seconds so digit changes line up with the clock. */
export function floorToSecond(ms: number): number {
  return Math.floor(ms / SECOND_MS) * SECOND_MS;
}

export function effectiveStartMs(run: TimerRun): number {
  const start = run.actualStartMs ?? run.plannedStartMs;
  if (start == null) throw new Error("TimerRun has neither actualStartMs nor plannedStartMs");
  return start;
}

/** Set length including +5 / −5. */
export function setLengthMs(run: TimerRun): number {
  return run.durationMs + run.adjustMs;
}

export function endMs(run: TimerRun): number {
  return effectiveStartMs(run) + setLengthMs(run);
}

export function phaseAt(run: TimerRun, nowMs: number): TimerPhase {
  if (run.stoppedAtMs != null) return "stopped";
  if (nowMs < effectiveStartMs(run)) return "upcoming";
  if (nowMs < endMs(run)) return "running";
  return "overtime";
}

// ---------------------------------------------------------------- actions

export function newQuickTimer(id: string, nowMs: number, minutes: number, timeLeftOffsetsMin: number[]): TimerRun {
  return {
    id,
    kind: "quick",
    plannedStartMs: null,
    actualStartMs: floorToSecond(nowMs),
    durationMs: clampDuration(minutes * MINUTE_MS),
    adjustMs: 0,
    stoppedAtMs: null,
    preStartOffsetsMin: [],
    timeLeftOffsetsMin: [...timeLeftOffsetsMin],
  };
}

function clampDuration(ms: number): number {
  return Math.min(Math.max(ms, MINUTE_MS), MAX_SET_MS);
}

/** Start now: an early start, or a late start after the planned time. */
export function startNow(run: TimerRun, nowMs: number): TimerRun {
  return { ...run, actualStartMs: floorToSecond(nowMs), stoppedAtMs: null };
}

export function stop(run: TimerRun, nowMs: number): TimerRun {
  return { ...run, stoppedAtMs: floorToSecond(nowMs) };
}

export function canAdjust(run: TimerRun, deltaMs: number, nowMs: number): boolean {
  const phase = phaseAt(run, nowMs);
  if (phase === "stopped") return false;
  const nextLength = setLengthMs(run) + deltaMs;
  if (nextLength > MAX_SET_MS) return false;
  if (deltaMs >= 0) return true;
  if (phase === "upcoming") {
    // Before the start only the end moves; keep a real set.
    return nextLength >= ADJUST_STEP_MS;
  }
  if (phase === "overtime") return false;
  const nextRemaining = effectiveStartMs(run) + nextLength - nowMs;
  return nextRemaining >= MIN_REMAINING_AFTER_MINUS_MS;
}

/** +5 / −5. Returns the run unchanged when the change is not allowed. */
export function adjust(run: TimerRun, deltaMs: number, nowMs: number): TimerRun {
  if (!canAdjust(run, deltaMs, nowMs)) return run;
  return { ...run, adjustMs: run.adjustMs + deltaMs };
}

// ---------------------------------------------------------------- display

export interface TimerDisplay {
  phase: TimerPhase;
  /** Lit digits, padded with DSEG's digit-wide blank "!" to the backdrop width. */
  digits: string;
  /** Unlit segments behind the digits: "88:88" or "8:88:88". */
  backdrop: string;
  /** Digits counting up after zero; shown with a small separate "+". */
  overtime: boolean;
  /** Blink phase: true = draw lit digits in the dim color. */
  dim: boolean;
  /** 0…1 elapsed share of the set (0 before the start, 1 in overtime). */
  progress: number;
  /** Whole seconds shown (remaining, time to start, or overtime). */
  shownSeconds: number;
  /** Absolute end of the set (for "ends 23:45"). */
  endMs: number;
}

/**
 * The layout is fixed per run: H:MM:SS when the set length is an hour or
 * more, otherwise MM:SS. It does not switch when an hour-long set drops
 * under 60:00 — the hour digit just goes unlit.
 */
export function usesHourLayout(run: TimerRun): boolean {
  return setLengthMs(run) >= 60 * MINUTE_MS;
}

/**
 * Countdown digits for a number of whole seconds. Leading zeros of the hour
 * digit become DSEG blanks ("!"), minutes always show two digits (05:00).
 */
export function formatDigits(totalSeconds: number, hourLayout: boolean): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const ss = String(seconds).padStart(2, "0");
  if (hourLayout || hours > 0) {
    const mm = String(minutes).padStart(2, "0");
    const h = hours === 0 ? "!" : String(Math.min(hours, 9));
    return `${h}:${mm}:${ss}`;
  }
  return `${String(minutes).padStart(2, "0")}:${ss}`;
}

export function displayAt(run: TimerRun, nowMs: number, reduceMotion: boolean): TimerDisplay {
  const phase = phaseAt(run, nowMs);
  const start = effectiveStartMs(run);
  const end = endMs(run);
  const length = setLengthMs(run);
  const at = phase === "stopped" ? (run.stoppedAtMs as number) : nowMs;
  let hourLayout = usesHourLayout(run);

  let shownSeconds: number;
  let overtime = false;
  let dim = false;
  let progress: number;

  if (phase === "upcoming") {
    // Time until the set starts.
    const untilStart = start - at;
    shownSeconds = Math.ceil(untilStart / SECOND_MS);
    if (shownSeconds >= 3600) hourLayout = true;
    progress = 0;
  } else if (at < end) {
    const remaining = end - at;
    shownSeconds = Math.ceil(remaining / SECOND_MS);
    progress = Math.min(1, Math.max(0, (at - start) / length));
    if (phase !== "stopped" && remaining <= BLINK_THRESHOLD_MS) {
      // A shown second lasts while remaining is in ((s-1)*1000, s*1000].
      // The first half after the digit changes is full color, the second dim.
      const intoSecond = shownSeconds * SECOND_MS - remaining;
      dim = intoSecond >= 500;
    }
  } else {
    const over = at - end;
    shownSeconds = Math.floor(over / SECOND_MS);
    overtime = true;
    progress = 1;
    if (phase !== "stopped") dim = over % SECOND_MS >= 500;
    if (shownSeconds >= 3600) hourLayout = true;
  }

  if (reduceMotion) dim = false;
  const digits = formatDigits(shownSeconds, hourLayout);
  return {
    phase,
    digits,
    backdrop: digits.length > 5 ? "8:88:88" : "88:88",
    overtime,
    dim,
    progress,
    shownSeconds,
    endMs: end,
  };
}
