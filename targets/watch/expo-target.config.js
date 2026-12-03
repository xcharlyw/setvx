/**
 * The SetVX Apple Watch app (SwiftUI). Generated into the Xcode project by
 * @bacons/apple-targets at `expo prebuild` (on EAS — the ios/ folder is never
 * committed). Every file in this folder becomes part of the watch target,
 * including DSEG7Classic-Bold.ttf, which Info.plist registers via UIAppFonts.
 *
 * Bundle id: app.soulvx.setvx.watch. No App Group: data arrives from the
 * iPhone over WatchConnectivity (modules/watch-bridge, step 5).
 *
 * @type {import('@bacons/apple-targets/app.plugin').Config}
 */
module.exports = {
  type: "watch",
  name: "SetVXWatch",
  displayName: "SetVX",
  bundleIdentifier: ".watch",
  deploymentTarget: "10.0",
  icon: "../../assets/icon.png",
  colors: {
    // SoulVX lime, same as src/theme/colors.ts `accent`.
    $accent: "#d4ff1a",
  },
};
