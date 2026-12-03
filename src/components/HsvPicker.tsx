import { useState } from "react";
import { View, type LayoutChangeEvent } from "react-native";

import { hsvToHex } from "@/domain/color";

const SEGMENTS = 36;

interface BarProps {
  value: number; // 0…1
  colorAt: (f: number) => string;
  onChange: (f: number) => void;
  label: string;
}

/** A horizontal gradient bar made of solid segments, with a draggable thumb. */
function Bar({ value, colorAt, onChange, label }: BarProps) {
  const [width, setWidth] = useState(0);

  const update = (x: number) => {
    if (width <= 0) return;
    onChange(Math.min(1, Math.max(0, x / width)));
  };
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      onAccessibilityAction={(e) => {
        const step = e.nativeEvent.actionName === "increment" ? 0.05 : -0.05;
        onChange(Math.min(1, Math.max(0, value + step)));
      }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      style={{ height: 36, justifyContent: "center" }}
      onLayout={onLayout}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => update(e.nativeEvent.locationX)}
      onResponderMove={(e) => update(e.nativeEvent.locationX)}
    >
      <View pointerEvents="none" style={{ height: 22, flexDirection: "row", borderRadius: 11, overflow: "hidden" }}>
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <View key={i} style={{ flex: 1, backgroundColor: colorAt((i + 0.5) / SEGMENTS) }} />
        ))}
      </View>
      {width > 0 && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: Math.min(width - 14, Math.max(0, value * width - 7)),
            width: 14,
            height: 32,
            borderRadius: 7,
            borderWidth: 3,
            borderColor: "#ffffff",
            backgroundColor: colorAt(value),
          }}
        />
      )}
    </View>
  );
}

interface Props {
  h: number;
  s: number;
  v: number;
  onChange: (hsv: { h: number; s: number; v: number }) => void;
}

/** Hue / saturation / brightness bars for the custom timer color. */
export function HsvPicker({ h, s, v, onChange }: Props) {
  return (
    <View style={{ gap: 6 }}>
      <Bar label="Hue" value={h / 360} colorAt={(f) => hsvToHex(f * 360, 1, 1)} onChange={(f) => onChange({ h: f * 360, s, v })} />
      <Bar label="Saturation" value={s} colorAt={(f) => hsvToHex(h, f, v)} onChange={(f) => onChange({ h, s: f, v })} />
      <Bar label="Brightness" value={v} colorAt={(f) => hsvToHex(h, s, f)} onChange={(f) => onChange({ h, s, v: f })} />
    </View>
  );
}
