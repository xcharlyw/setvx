/**
 * Alert planning. Mirrored in targets/watch/Core/AlertCore.swift and checked
 * against test-vectors/alerts.json — change both together.
 *
 * Rules:
 * - "Set starts soon" (preStart): gigs only, relative to the PLANNED start,
 *   and only while the set has not started yet (an early or late start
 *   cancels the remaining ones).
 * - "Time left" (timeLeft): relative to the absolute end (start + length +
 *   all +5/−5). Skipped when the offset is not shorter than the set itself.
 * - Alerts at or before `now` are never planned (they are past, not late).
 * - A stopped set has no alerts.
 *
 * Ids are stable ("pre-20", "left-10"): rescheduling replaces a pending
 * notification instead of adding a second one, so an alert can never repeat
 * by accident. When +5 moves the set back above a threshold that already
 * fired, the same id simply becomes future again and may fire at its new
 * time (`dueAlerts` keys the fired log by id AND instant).
 */
import { effectiveStartMs, endMs, MINUTE_MS, setLengthMs, type TimerRun } from "./timer";

export type AlertKind = "preStart" | "timeLeft";

export interface PlannedAlert {
  id: string;
  kind: AlertKind;
  offsetMin: number;
  fireAtMs: number;
}

export function alertId(kind: AlertKind, offsetMin: number): string {
  return `${kind === "preStart" ? "pre" : "left"}-${offsetMin}`;
}

function uniqueSortedDesc(offsets: number[]): number[] {
  return [...new Set(offsets.filter((o) => Number.isInteger(o) && o > 0))].sort((a, b) => b - a);
}

export function planAlerts(run: TimerRun, nowMs: number): PlannedAlert[] {
  if (run.stoppedAtMs != null) return [];
  const alerts: PlannedAlert[] = [];

  if (run.kind === "gig" && run.plannedStartMs != null && run.actualStartMs == null) {
    for (const offsetMin of uniqueSortedDesc(run.preStartOffsetsMin)) {
      const fireAtMs = run.plannedStartMs - offsetMin * MINUTE_MS;
      if (fireAtMs > nowMs) {
        alerts.push({ id: alertId("preStart", offsetMin), kind: "preStart", offsetMin, fireAtMs });
      }
    }
  }

  const start = effectiveStartMs(run);
  const length = setLengthMs(run);
  const end = endMs(run);
  for (const offsetMin of uniqueSortedDesc(run.timeLeftOffsetsMin)) {
    if (offsetMin * MINUTE_MS >= length) continue; // longer than the set
    const fireAtMs = end - offsetMin * MINUTE_MS;
    if (fireAtMs <= start) continue;
    if (fireAtMs > nowMs) {
      alerts.push({ id: alertId("timeLeft", offsetMin), kind: "timeLeft", offsetMin, fireAtMs });
    }
  }

  return alerts.sort((a, b) => a.fireAtMs - b.fireAtMs || a.id.localeCompare(b.id));
}

/** id -> the fireAt instant it last fired for. */
export type FiredLog = Record<string, number>;

/** How late an in-app alert may still fire (e.g. after a slow frame). */
export const ALERT_GRACE_MS = 5_000;

/**
 * Alerts to fire in the app right now. `plan` must be planned for an earlier
 * instant (e.g. kept from the last schedule), because planAlerts drops
 * alerts that are already due. An alert fires once per (id, instant).
 */
export function dueAlerts(plan: PlannedAlert[], nowMs: number, fired: FiredLog): PlannedAlert[] {
  return plan.filter(
    (a) => a.fireAtMs <= nowMs && nowMs - a.fireAtMs <= ALERT_GRACE_MS && fired[a.id] !== a.fireAtMs,
  );
}

export function markFired(fired: FiredLog, alerts: PlannedAlert[]): FiredLog {
  const next = { ...fired };
  for (const a of alerts) next[a.id] = a.fireAtMs;
  return next;
}

/** Notification text (also used by the watch notifications, in Swift). */
export function alertTitle(a: Pick<PlannedAlert, "kind" | "offsetMin">): string {
  return a.kind === "preStart" ? `Set starts in ${a.offsetMin} min` : `${a.offsetMin} min left`;
}
