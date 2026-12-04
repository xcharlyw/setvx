/**
 * iPhone set alerts: the same alert instants as the Watch (planAlerts), as
 * local notifications on the iPhone for every upcoming gig and a running
 * iPhone quick timer. iOS keeps at most 64 pending notifications per app;
 * SetVX uses up to 60, earliest first.
 */
import { alertTitle, planAlerts, type AlertKind } from "./alerts";
import type { TimerRun } from "./timer";

export const MAX_PHONE_ALERTS = 60;

export interface AlertSource {
  /** Stable per run, e.g. "gig-12" or "quick". */
  key: string;
  /** Notification body: club name or "Quick timer". */
  title: string;
  run: TimerRun;
}

export interface PhoneAlert {
  id: string;
  fireAtMs: number;
  title: string;
  body: string;
  kind: AlertKind;
}

export function planPhoneAlerts(sources: AlertSource[], nowMs: number, max = MAX_PHONE_ALERTS): PhoneAlert[] {
  return sources
    .flatMap((s) =>
      planAlerts(s.run, nowMs).map((a) => ({ id: `${s.key}.${a.id}`, fireAtMs: a.fireAtMs, title: alertTitle(a), body: s.title, kind: a.kind })),
    )
    .sort((a, b) => a.fireAtMs - b.fireAtMs || a.id.localeCompare(b.id))
    .slice(0, max);
}
