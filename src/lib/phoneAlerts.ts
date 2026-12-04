/**
 * iPhone set alerts: keeps local notifications scheduled for every upcoming
 * gig (and a running iPhone quick timer), at the same instants as the Watch.
 * They ring with sound + vibration even when SetVX is closed or the phone is
 * locked. Rescheduled on every change: gigs, calendar sync, late start, ±5,
 * stop. Native side: modules/watch-bridge/ios/PhoneAlerts.swift.
 */
import { AppState } from "react-native";

import * as Bridge from "../../modules/watch-bridge";
import { planPhoneAlerts, type AlertSource } from "@/domain/phoneAlerts";
import { gigRunId, runForGig, syncGigFrom } from "@/domain/sync";
import type { TimerRun } from "@/domain/timer";
import { subscribeDbChanges } from "@/db/db";
import { listGigs } from "@/db/repo";
import { KEYS, readJSON, readString, subscribeKey } from "@/lib/settings";
import { getLive, subscribeLive } from "@/lib/watchSync";

export function phoneAlertsEnabled(): boolean {
  return readString(KEYS.phoneAlerts) !== "off";
}

function sources(): AlertSource[] {
  const out: AlertSource[] = listGigs().map((g) => {
    const sync = syncGigFrom(g, []);
    return { key: sync.id, title: g.club, run: runForGig(sync, getLive(gigRunId(g.id))) };
  });
  const quick = readJSON<TimerRun>(KEYS.phoneRun);
  if (quick && quick.kind === "quick") out.push({ key: "quick", title: "Quick timer", run: quick });
  return out;
}

let asked = false;

async function reschedule() {
  if (!phoneAlertsEnabled()) {
    Bridge.scheduleAlerts([]);
    return;
  }
  const alerts = planPhoneAlerts(sources(), Date.now());
  if (alerts.length && !asked) {
    asked = true;
    if ((await Bridge.getAlertPermission()) === "undetermined") await Bridge.requestAlertPermission();
  }
  Bridge.scheduleAlerts(alerts.map(({ id, fireAtMs, title, body }) => ({ id, fireAtMs, title, body })));
}

let timer: ReturnType<typeof setTimeout> | null = null;

export function schedulePhoneAlerts() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void reschedule();
  }, 500);
}

let started = false;

/** Call once at app start. */
export function startPhoneAlerts() {
  if (started) return;
  started = true;
  subscribeDbChanges(schedulePhoneAlerts);
  subscribeLive(schedulePhoneAlerts);
  subscribeKey(KEYS.phoneRun, schedulePhoneAlerts);
  subscribeKey(KEYS.phoneAlerts, schedulePhoneAlerts);
  AppState.addEventListener("change", (s) => {
    if (s === "active") schedulePhoneAlerts();
  });
  schedulePhoneAlerts();
}
