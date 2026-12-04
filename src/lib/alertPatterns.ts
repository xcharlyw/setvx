/**
 * The two vibration patterns on the iPhone, played in the booth screen. The
 * alert SOUND comes from the iPhone notification (src/lib/phoneAlerts.ts),
 * which also rings when SetVX is closed. Same idea as the watch:
 * - "set starts soon": two double taps (da-da … da-da)
 * - "time left": three strong vibrations (buzz buzz buzz)
 */
import * as Haptics from "expo-haptics";
import { Vibration } from "react-native";

import * as Bridge from "../../modules/watch-bridge";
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
  Bridge.playAlertSound("preStart");
  await playPattern("preStart");
  await wait(1_500);
  onStep("Time left");
  Bridge.playAlertSound("timeLeft");
  await playPattern("timeLeft");
  await wait(500);
  onStep("");
}
