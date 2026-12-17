/** Horizontal fader (no extra native dependency). Double-tap the label area to reset via `onReset`. */
import { useState } from "react";
import { View } from "react-native";

import { colors } from "@/theme/colors";

export function Fader({
  value,
  min = 0,
  max = 1,
  onChange,
  label,
  center,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
  label: string;
  /** Draw a centre mark (pitch, EQ). */
  center?: boolean;
}) {
  const [width, setWidth] = useState(1);
  const set = (x: number) => onChange(min + Math.min(1, Math.max(0, x / width)) * (max - min));
  const f = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  return (
    <View
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => set(e.nativeEvent.locationX)}
      onResponderMove={(e) => set(e.nativeEvent.locationX)}
      onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => {
        const step = (max - min) / 20;
        onChange(Math.min(max, Math.max(min, value + (e.nativeEvent.actionName === "increment" ? step : -step))));
      }}
      className="h-10 justify-center"
    >
      <View className="h-1.5 rounded-full bg-surface-2" pointerEvents="none" />
      {center ? <View pointerEvents="none" style={{ position: "absolute", left: "50%", width: 1, height: 18, backgroundColor: colors.line }} /> : null}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: `${f * 100}%`,
          marginLeft: -9,
          width: 18,
          height: 30,
          borderRadius: 6,
          backgroundColor: colors.fg,
          borderWidth: 2,
          borderColor: colors.accent,
        }}
      />
    </View>
  );
}
