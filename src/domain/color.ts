/**
 * Timer colors. Every color on a timer screen derives from ONE chosen color
 * on pure black. Mirrored in targets/watch/Core/ColorCore.swift and checked
 * against test-vectors/colors.json — change both together.
 */

export interface TimerColorPreset {
  id: string;
  name: string;
  hex: string;
}

export const TIMER_COLOR_PRESETS: TimerColorPreset[] = [
  { id: "red", name: "Red", hex: "#FF3B30" },
  // SoulVX lime — exact value from the SoulVX theme (accent token).
  { id: "lime", name: "SoulVX Lime", hex: "#D4FF1A" },
  { id: "white", name: "White", hex: "#FFFFFF" },
  { id: "lightBlue", name: "Light Blue", hex: "#5AC8FA" },
  { id: "amber", name: "Amber", hex: "#FFB000" },
  { id: "pink", name: "Pink", hex: "#FF5FA2" },
  { id: "purple", name: "Purple", hex: "#B05CFF" },
];

export const DEFAULT_TIMER_COLOR = TIMER_COLOR_PRESETS[0].hex;

/** Shares of the full color, mixed toward black. */
export const DIM_FACTOR = 0.4; // blink "off" state: still readable
export const UNLIT_FACTOR = 0.14; // faint 88:88 segments
export const LABEL_FACTOR = 0.75; // small labels
export const TRACK_FACTOR = 0.22; // progress bar background

/** Contrast against black: below this the color is refused. */
export const MIN_CONTRAST = 3.0;
/** Below this the color is allowed with a warning. */
export const WARN_CONTRAST = 4.5;

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export function parseHex(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function toHex({ r, g, b }: Rgb): string {
  const c = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

export function scale(rgb: Rgb, factor: number): Rgb {
  return { r: rgb.r * factor, g: rgb.g * factor, b: rgb.b * factor };
}

/** WCAG relative luminance (0…1). */
export function luminance({ r, g, b }: Rgb): number {
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

/** Contrast ratio of the color on pure black (1…21). */
export function contrastOnBlack(rgb: Rgb): number {
  return (luminance(rgb) + 0.05) / 0.05;
}

export type ColorCheck = "ok" | "warn" | "tooDark";

export function checkColor(hex: string): ColorCheck {
  const rgb = parseHex(hex);
  if (!rgb) return "tooDark";
  const c = contrastOnBlack(rgb);
  if (c < MIN_CONTRAST) return "tooDark";
  if (c < WARN_CONTRAST) return "warn";
  return "ok";
}

export interface TimerPalette {
  full: string;
  dim: string;
  unlit: string;
  label: string;
  track: string;
  background: "#000000";
}

export function timerPalette(hex: string): TimerPalette {
  const rgb = parseHex(hex) ?? (parseHex(DEFAULT_TIMER_COLOR) as Rgb);
  return {
    full: toHex(rgb),
    dim: toHex(scale(rgb, DIM_FACTOR)),
    unlit: toHex(scale(rgb, UNLIT_FACTOR)),
    label: toHex(scale(rgb, LABEL_FACTOR)),
    track: toHex(scale(rgb, TRACK_FACTOR)),
    background: "#000000",
  };
}

/** HSV (h 0…360, s/v 0…1) → hex, for the custom color picker. */
export function hsvToHex(h: number, s: number, v: number): string {
  const hh = (((h % 360) + 360) % 360) / 60;
  const c = v * s;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  const m = v - c;
  const [r, g, b] =
    hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x];
  return toHex({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 });
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const rgb = parseHex(hex) ?? { r: 255, g: 0, b: 0 };
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: max === 0 ? 0 : d / max, v: max };
}
