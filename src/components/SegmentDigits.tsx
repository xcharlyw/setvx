import { Text, View } from "react-native";

import { SEGMENT_FONT } from "@/theme/colors";

/** DSEG7 advance widths in em: digit and blank "!" 0.816, colon 0.2. */
export function emWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += ch === ":" ? 0.2 : 0.816;
  return w;
}

interface Props {
  digits: string;
  backdrop: string;
  litColor: string;
  unlitColor: string;
  /** Width the backdrop should fill. */
  width: number;
  /** Optional cap on the font size (e.g. from the available height). */
  maxFontSize?: number;
}

/**
 * The big digits: faint unlit "88:88" / "8:88:88" behind the lit digits.
 * Same glyph count and a monospaced font, so digit positions never move.
 */
export function SegmentDigits({ digits, backdrop, litColor, unlitColor, width, maxFontSize }: Props) {
  const fontSize = Math.min(width / emWidth(backdrop), maxFontSize ?? Infinity);
  const style = { fontFamily: SEGMENT_FONT, fontSize, includeFontPadding: false } as const;
  return (
    <View accessible accessibilityLabel={digits.replaceAll("!", "")}>
      <Text style={[style, { color: unlitColor }]} allowFontScaling={false}>
        {backdrop}
      </Text>
      <Text
        style={[style, { color: litColor, position: "absolute", left: 0, top: 0 }]}
        allowFontScaling={false}
      >
        {digits}
      </Text>
    </View>
  );
}
