/**
 * SetVX ↔ Apple Watch (WatchConnectivity). iOS only; elsewhere (web export,
 * unit tests) every call reports "unsupported".
 */
import { requireOptionalNativeModule, type EventSubscription } from "expo";

export interface WatchStatus {
  supported: boolean;
  activated: boolean;
  paired: boolean;
  installed: boolean;
  reachable: boolean;
  complicationEnabled?: boolean;
}

export type AlertPermission = "granted" | "denied" | "undetermined" | "unsupported";

export type SendReason = "unsupported" | "notActivated" | "notPaired" | "notInstalled" | "error";

export interface SendResult {
  ok: boolean;
  reason?: SendReason;
  message?: string;
}

interface NativeBridge {
  getStatus(): WatchStatus;
  getLastWatchState(): string | null;
  sendState(json: string): SendResult;
  sendMessage(json: string): Promise<string>;
  requestAlertPermission(): Promise<boolean>;
  getAlertPermission(): Promise<AlertPermission>;
  scheduleAlerts(json: string): void;
  playAlertSound(kind: string): void;
  addListener(event: "onStatus", listener: (s: WatchStatus) => void): EventSubscription;
  addListener(event: "onWatchState", listener: (e: { json: string }) => void): EventSubscription;
}

const native = requireOptionalNativeModule<NativeBridge>("SetVXWatchBridge");

const UNSUPPORTED: WatchStatus = { supported: false, activated: false, paired: false, installed: false, reachable: false };

export function getStatus(): WatchStatus {
  return native?.getStatus() ?? UNSUPPORTED;
}

export function getLastWatchState(): string | null {
  return native?.getLastWatchState() ?? null;
}

export function sendState(json: string): SendResult {
  return native?.sendState(json) ?? { ok: false, reason: "unsupported" };
}

export function sendMessage(json: string): Promise<string> {
  if (!native) return Promise.reject(new Error("WatchConnectivity is not available on this device."));
  return native.sendMessage(json);
}

export function addStatusListener(listener: (s: WatchStatus) => void): EventSubscription | null {
  return native?.addListener("onStatus", listener) ?? null;
}

export function addWatchStateListener(listener: (json: string) => void): EventSubscription | null {
  return native?.addListener("onWatchState", (e) => listener(e.json)) ?? null;
}

// ---- iPhone set alerts (local notifications, PhoneAlerts.swift) ----

export interface PhoneAlertItem {
  id: string;
  fireAtMs: number;
  title: string;
  body: string;
}

export function requestAlertPermission(): Promise<boolean> {
  return native?.requestAlertPermission() ?? Promise.resolve(false);
}

export function getAlertPermission(): Promise<AlertPermission> {
  return native?.getAlertPermission() ?? Promise.resolve("unsupported");
}

/** Replaces all pending iPhone set alerts. */
export function scheduleAlerts(items: PhoneAlertItem[]): void {
  native?.scheduleAlerts(JSON.stringify(items));
}

export function playAlertSound(kind: "preStart" | "timeLeft"): void {
  native?.playAlertSound(kind);
}
