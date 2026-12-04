/**
 * On-device settings (expo-sqlite key-value store; nothing leaves the
 * phone). Synchronous reads keep the timer screen free of loading states.
 */
import { useCallback, useSyncExternalStore } from "react";
import { Storage } from "expo-sqlite/kv-store";

import { checkColor, DEFAULT_TIMER_COLOR } from "@/domain/color";

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
const cache = new Map<string, string | null>();

function read(key: string): string | null {
  if (!cache.has(key)) cache.set(key, Storage.getItemSync(key));
  return cache.get(key) ?? null;
}

function write(key: string, value: string | null) {
  if (value == null) Storage.removeItemSync(key);
  else Storage.setItemSync(key, value);
  cache.set(key, value);
  listeners.get(key)?.forEach((l) => l());
}

function subscribe(key: string, listener: Listener) {
  if (!listeners.has(key)) listeners.set(key, new Set());
  listeners.get(key)!.add(listener);
  return () => listeners.get(key)!.delete(listener);
}

export function useStoredString(key: string): [string | null, (v: string | null) => void] {
  const value = useSyncExternalStore(
    useCallback((l: Listener) => subscribe(key, l), [key]),
    () => read(key),
  );
  const set = useCallback((v: string | null) => write(key, v), [key]);
  return [value, set];
}

/** Listen to one stored key (outside React). */
export const subscribeKey = subscribe;

export function readString(key: string): string | null {
  return read(key);
}

export function writeString(key: string, value: string | null) {
  write(key, value);
}

export function readJSON<T>(key: string): T | null {
  const raw = read(key);
  if (raw == null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeJSON(key: string, value: unknown) {
  write(key, value == null ? null : JSON.stringify(value));
}

export const KEYS = {
  timerColor: "settings.timerColor",
  phoneRun: "phoneTimer.run",
  phoneFired: "phoneTimer.fired",
  phonePresetMin: "phoneTimer.presetMin",
  watchSent: "watch.sent",
  watchAck: "watch.ackRev",
  calendarIds: "calendar.ids",
  calendarIgnored: "calendar.ignored",
  calendarStatus: "calendar.status",
  calendarFilter: "calendar.filter",
  phoneAlerts: "settings.phoneAlerts",
} as const;

/** The chosen timer color; falls back to Red if a stored value is unusable. */
export function useTimerColor(): [string, (hex: string) => void] {
  const [stored, set] = useStoredString(KEYS.timerColor);
  const hex = stored && checkColor(stored) !== "tooDark" ? stored : DEFAULT_TIMER_COLOR;
  return [hex, useCallback((h: string) => set(h.toUpperCase()), [set])];
}
