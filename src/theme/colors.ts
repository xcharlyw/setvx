/**
 * Plain values for places NativeWind class names can't reach (status bar,
 * navigator options). Mirrors tailwind.config.js — keep the two in sync.
 */
export const colors = {
  base: "#0c0c0e",
  surface: "#151518",
  surface2: "#19191d",
  line: "#2e2e35",
  fg: "#f3f3ee",
  muted: "#9a9a94",
  /** SoulVX lime — exact value from the SoulVX theme. */
  accent: "#d4ff1a",
  onAccent: "#0c0c0e",
  danger: "#ff6674",
  /** Timer screens: pure black, never the UI near-black. */
  timerBackground: "#000000",
} as const;

/** PostScript name of DSEG7 Classic Bold, embedded via the expo-font plugin. */
export const SEGMENT_FONT = "DSEG7Classic-Bold";
