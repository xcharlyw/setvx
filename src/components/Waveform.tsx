/** Overview waveform with playhead and cue ticks; tap to jump. */
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import type { Cue } from "@/domain/cues";
import { playheadIndex, resamplePeaks } from "@/domain/waveform";
import { colors } from "@/theme/colors";

const HEIGHT = 56;

export function Waveform({
  peaks,
  positionSec,
  durationSec,
  cues,
  onSeek,
}: {
  peaks: readonly number[];
  positionSec: number;
  durationSec: number | null;
  cues: readonly Cue[];
  onSeek: (fraction: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const bins = Math.max(1, Math.floor(width / 3));
  const bars = useMemo(() => resamplePeaks(peaks, bins), [peaks, bins]);
  const head = playheadIndex(positionSec, durationSec, bins);
  return (
    <Pressable
      accessibilityRole="adjustable"
      accessibilityLabel="Waveform, tap to jump"
      onPress={(e) => width > 0 && onSeek(e.nativeEvent.locationX / width)}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height: HEIGHT, backgroundColor: "#000", borderRadius: 8, overflow: "hidden", flexDirection: "row", alignItems: "center" }}
    >
      {bars.map((p, i) => (
        <View
          key={i}
          style={{ width: 3, height: Math.max(2, p * HEIGHT), backgroundColor: i < head ? colors.accent : i === head ? colors.fg : colors.line }}
        />
      ))}
      {durationSec
        ? cues.map((c) => (
            <View
              key={c.slot}
              pointerEvents="none"
              style={{ position: "absolute", top: 0, bottom: 0, left: (c.positionSec / durationSec) * width, width: 2, backgroundColor: c.slot < 0 ? colors.fg : colors.danger }}
            />
          ))
        : null}
    </Pressable>
  );
}
