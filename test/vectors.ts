/// <reference types="node" />
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { MINUTE_MS, type TimerRun } from "../src/domain/timer";

export interface VectorRun {
  kind: "quick" | "gig";
  plannedStart: string | null;
  actualStart: string | null;
  durationMin: number;
  adjustMin: number;
  stoppedAt: string | null;
  preStartOffsetsMin: number[];
  timeLeftOffsetsMin: number[];
}

export const ms = (iso: string | null): number | null => (iso == null ? null : Date.parse(iso));

export function toRun(v: VectorRun): TimerRun {
  return {
    id: "vector",
    kind: v.kind,
    plannedStartMs: ms(v.plannedStart),
    actualStartMs: ms(v.actualStart),
    durationMs: v.durationMin * MINUTE_MS,
    adjustMs: v.adjustMin * MINUTE_MS,
    stoppedAtMs: ms(v.stoppedAt),
    preStartOffsetsMin: v.preStartOffsetsMin,
    timeLeftOffsetsMin: v.timeLeftOffsetsMin,
  };
}

export function loadVectors<T>(file: string): T[] {
  const raw = JSON.parse(readFileSync(join(__dirname, "..", "test-vectors", file), "utf8"));
  return raw.cases as T[];
}
