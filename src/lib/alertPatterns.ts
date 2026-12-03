/**
 * The two alert patterns on the iPhone (in-app only — the booth screen stays
 * awake while a timer runs). Same idea as the watch:
 * - "set starts soon": two double taps (da-da … da-da)
 * - "time left": three strong vibrations (buzz buzz buzz)
 */
import * as Haptics from "expo-haptics";
import { Vibration } from "react-native";

import type { AlertKind } from "@/domain/alerts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function playPattern(kind: AlertKind): Promise<void> {
  if (kind === "preStart") {
    for (const pause of [180, 700, 180, 0]) {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      if (pause) await wait(pause);
    }
  } else {
    // iOS ignores vibration durations; each entry after the first is a pause.
    Vibration.vibrate([0, 900, 900]);
    await wait(2_400);
  }
}

export async function playTestPatterns(onStep: (label: string) => void): Promise<void> {
  onStep("Set starts soon");
  await playPattern("preStart");
  await wait(1_500);
  onStep("Time left");
  await playPattern("timeLeft");
  await wait(500);
  onStep("");
}
