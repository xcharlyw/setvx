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
