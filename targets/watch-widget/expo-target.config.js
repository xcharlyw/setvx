/**
 * SetVX watch-face complication (WidgetKit, watchOS 10+). Embedded in the
 * watch app by @bacons/apple-targets. Shows the running countdown (or the
 * next synced gig) on the watch face; tapping it opens SetVX.
 *
 * Data comes from the watch app through a keychain item shared on the watch
 * (keychain group <team>.app.soulvx.setvx.watch.shared). The iPhone ↔ Watch
 * link stays WatchConnectivity only; there are no App Groups.
 *
 * @type {import('@bacons/apple-targets/app.plugin').Config}
 */
module.exports = {
  type: "watch-widget",
  name: "SetVXComplication",
  displayName: "SetVX",
  // Must start with the watch app's bundle id.
  bundleIdentifier: "app.soulvx.setvx.watch.widgets",
  deploymentTarget: "10.0",
  colors: {
    $accent: "#d4ff1a",
    $widgetBackground: "#000000",
  },
  entitlements: {
    // Watch app + complication share one keychain item (the complication
    // snapshot). Keychain sharing needs no App ID capability, so EAS can sign
    // it with the App Store Connect API key (App Groups would need a manual
    // step in the Apple Developer portal). The first group is the default
    // group for new items.
    "keychain-access-groups": ["$(AppIdentifierPrefix)app.soulvx.setvx.watch.shared"],
  },
};
