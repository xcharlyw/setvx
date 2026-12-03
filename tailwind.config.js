/**
 * SetVX setup-screen palette (iPhone). Dark UI with the SoulVX lime accent.
 * Mirrored in src/theme/colors.ts — keep the two in sync.
 * Timer screens do NOT use these: they derive everything from the chosen
 * timer color on pure black (src/theme/timer.ts, step 3).
 *
 * NativeWind 4 requires Tailwind 3.4.x — never upgrade tailwindcss to 4.x.
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        base: "#0c0c0e",
        surface: "#151518",
        "surface-2": "#19191d",
        line: "#2e2e35",
        fg: "#f3f3ee",
        muted: "#9a9a94",
        // SoulVX lime — exact value from the SoulVX theme (accent token).
        accent: "#d4ff1a",
        "on-accent": "#0c0c0e",
        danger: "#ff6674",
      },
      fontFamily: {
        // PostScript name of the embedded font (expo-font config plugin).
        seg: ["DSEG7Classic-Bold"],
      },
    },
  },
  plugins: [],
};
