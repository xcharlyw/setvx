/**
 * The SetVX Apple Watch app (SwiftUI). Generated into the Xcode project by
 * @bacons/apple-targets at `expo prebuild` (on EAS — the ios/ folder is never
 * committed). Every file in this folder becomes part of the watch target,
 * including DSEG7Classic-Bold.ttf, which Info.plist registers via UIAppFonts.
 *
 * Bundle id: app.soulvx.setvx.watch. Data arrives from the iPhone over
 * WatchConnectivity (modules/watch-bridge). The only App Group is a
 * WATCH-ONLY one shared with the watch-face complication
 * (targets/watch-widget); the iPhone app has none.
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
  entitlements: {
    "com.apple.security.application-groups": ["group.app.soulvx.setvx.watch"],
    // No Time Sensitive entitlement: Apple's API (used by EAS) cannot enable
    // that capability on the App ID, which fails the build. Alerts use the
    // normal (active) level; add the user's watch to an allowed-apps Focus
    // list to get them through Focus.
  },
  colors: {
    // SoulVX lime, same as src/theme/colors.ts `accent`.
    $accent: "#d4ff1a",
  },
};
