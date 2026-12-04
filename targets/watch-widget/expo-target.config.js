/**
 * SetVX watch-face complication (WidgetKit, watchOS 10+). Embedded in the
 * watch app by @bacons/apple-targets. Shows the running countdown (or the
 * next synced gig) on the watch face; tapping it opens SetVX.
 *
 * Data comes from the watch app through a WATCH-ONLY App Group
 * (group.app.soulvx.setvx.watch): the complication and the watch app both
 * run on the watch. The iPhone ↔ Watch link stays WatchConnectivity only;
 * the iPhone app has no App Group.
 *
 * @type {import('@bacons/apple-targets/app.plugin').Config}
 */
module.exports = {
  type: "watch-widget",
  name: "SetVXComplication",
  displayName: "SetVX",
  // Must start with the watch app's bundle id.
  bundleIdentifier: "app.soulvx.setvx.watch.complication",
  deploymentTarget: "10.0",
  colors: {
    $accent: "#d4ff1a",
    $widgetBackground: "#000000",
  },
  entitlements: {
    "com.apple.security.application-groups": ["group.app.soulvx.setvx.watch"],
  },
};
