/**
 * The SetVX Apple Watch app (SwiftUI). Generated into the Xcode project by
 * @bacons/apple-targets at `expo prebuild` (on EAS — the ios/ folder is never
 * committed). Every file in this folder becomes part of the watch target,
 * including DSEG7Classic-Bold.ttf, which Info.plist registers via UIAppFonts.
 *
 * Bundle id: app.soulvx.setvx.watch. Data arrives from the iPhone over
 * WatchConnectivity (modules/watch-bridge). No App Groups anywhere: the
 * watch-face complication (targets/watch-widget) reads its snapshot from a
 * keychain item shared on the watch.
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
    // Watch app + complication share one keychain item (the complication
    // snapshot). Keychain sharing needs no App ID capability, so EAS can sign
    // it with the App Store Connect API key (App Groups would need a manual
    // step in the Apple Developer portal). The first group is the default
    // group for new items.
    "keychain-access-groups": ["$(AppIdentifierPrefix)app.soulvx.setvx.watch.shared"],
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
