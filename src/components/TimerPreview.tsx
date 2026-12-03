import { useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";

import { SegmentDigits } from "@/components/SegmentDigits";
import { timerPalette } from "@/domain/color";
import { useNow } from "@/lib/useNow";
import { useReduceMotion } from "@/lib/useReduceMotion";

/**
 * Live preview of a timer color: the last-5-minutes state, blinking between
 * full and dim exactly like the real timer (steady with Reduce Motion).
 */
export function TimerPreview({ hex }: { hex: string }) {
  const p = timerPalette(hex);
  const now = useNow(250);
  const reduceMotion = useReduceMotion();
  const [width, setWidth] = useState(0);
  const dim = !reduceMotion && now % 1000 >= 500;
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View style={{ backgroundColor: "#000", borderRadius: 16, padding: 16, gap: 8 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ color: p.label, fontSize: 12, fontWeight: "700", letterSpacing: 2 }}>PREVIEW</Text>
        <Text style={{ color: p.label, fontSize: 12, fontWeight: "700", letterSpacing: 1 }}>ENDS 23:45</Text>
      </View>
      <View onLayout={onLayout} style={{ alignItems: "center" }}>
        {width > 0 && (
          <SegmentDigits digits="04:59" backdrop="88:88" litColor={dim ? p.dim : p.full} unlitColor={p.unlit} width={width} />
        )}
      </View>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: p.track, overflow: "hidden" }}>
        <View style={{ height: 4, width: "92%", backgroundColor: p.full }} />
      </View>
    </View>
  );
}
