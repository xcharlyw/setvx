import type { ExpoConfig } from "expo/config";

/**
 * SetVX: DJ Set Timer — dynamic Expo config.
 *
 * No secrets live here, and the app has none: no backend, no API keys, no
 * analytics. All data stays on the device.
 *
 * EAS project id: the GitHub workflow resolves it (`eas init`) and exports
 * EAS_PROJECT_ID, but EAS's build servers evaluate this file again WITHOUT
 * that variable. Paste the id printed by the first workflow run into
 * EAS_PROJECT_ID_FALLBACK below (it is not a secret) so every build has it.
 */
const EAS_PROJECT_ID_FALLBACK = "c608fe39-5370-4525-82bd-db534e66dbae";
const easProjectId = process.env.EAS_PROJECT_ID || EAS_PROJECT_ID_FALLBACK || undefined;

const config: ExpoConfig = {
  name: "SetVX",
  slug: "setvx",
  version: "1.0.0",
  scheme: "setvx",
  // Setup screens lock to portrait at runtime; the timer screen locks to
  // landscape (either way round). "default" lets iOS allow both.
  orientation: "default",
  userInterfaceStyle: "dark",
  icon: "./assets/icon.png",
  backgroundColor: "#000000",

  ios: {
    bundleIdentifier: "app.soulvx.setvx",
    // iPhone only (no iPad layout, no 13" screenshots needed).
    supportsTablet: false,
    userInterfaceStyle: "dark",
    // Privacy manifest of the iPhone app (ios/ is generated at build time, so
    // it is declared here). No tracking, no collected data. Required-reason
    // APIs used by the app, the Expo/React Native runtime and our own
    // watch-bridge module (UserDefaults: last Watch state). React Native's
    // privacy aggregation also copies this manifest into the Watch app target
    // (which uses UserDefaults too, CA92.1), so the watch folder has none.
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: [],
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults", NSPrivacyAccessedAPITypeReasons: ["CA92.1"] },
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp", NSPrivacyAccessedAPITypeReasons: ["C617.1", "0A2A.1"] },
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategorySystemBootTime", NSPrivacyAccessedAPITypeReasons: ["35F9.1"] },
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryDiskSpace", NSPrivacyAccessedAPITypeReasons: ["E174.1", "85F4.1"] },
      ],
    },
    infoPlist: {
      // No networking at all, so nothing beyond export-exempt encryption.
      ITSAppUsesNonExemptEncryption: false,
      // "Open in SetVX" for Rekordbox XML exports (Files, AirDrop, Mail).
      // iOS copies the file into the app's Inbox; it is read and deleted.
      CFBundleDocumentTypes: [
        {
          CFBundleTypeName: "Rekordbox XML",
          CFBundleTypeRole: "Viewer",
          LSHandlerRank: "Alternate",
          LSItemContentTypes: ["public.xml"],
        },
        {
          // Rekordbox playlist export (right-click a playlist › Export › .txt).
          CFBundleTypeName: "Rekordbox playlist (text)",
          CFBundleTypeRole: "Viewer",
          LSHandlerRank: "Alternate",
          LSItemContentTypes: ["public.plain-text", "public.utf16-plain-text"],
        },
        {
          // Audio for the phone mixer (share sheet › SetVX).
          CFBundleTypeName: "Audio",
          CFBundleTypeRole: "Viewer",
          LSHandlerRank: "Alternate",
          LSItemContentTypes: ["public.audio"],
        },
      ],
      LSSupportsOpeningDocumentsInPlace: false,
    },
  },

  plugins: [
    "expo-router",
    [
      "expo-build-properties",
      {
        // Minimum iOS for SetVX (Expo SDK 58 itself allows 16.4). iOS 17 pairs
        // with watchOS 10, the watch target's minimum.
        ios: { deploymentTarget: "17.0" },
      },
    ],
    [
      "expo-screen-orientation",
      {
        // The app starts in portrait; the timer screen turns landscape.
        initialOrientation: "PORTRAIT_UP",
      },
    ],
    // Watch app: generates targets/* into the Xcode project at prebuild.
    "@bacons/apple-targets",
    [
      "expo-calendar",
      {
        // Read-only: gigs from the iPhone Calendar. No reminders.
        calendarPermission: "SetVX reads the calendars you choose to turn gig events into set timers. It never changes your events.",
        remindersPermission: false,
      },
    ],
    [
      "expo-font",
      {
        // Embedded natively, so the timer digits never wait for a JS font load.
        fonts: ["./assets/fonts/DSEG7Classic-Bold.ttf"],
      },
    ],
    [
      "expo-splash-screen",
      {
        image: "./assets/splash-icon.png",
        imageWidth: 160,
        resizeMode: "contain",
        backgroundColor: "#000000",
      },
    ],
  ],

  experiments: {
    typedRoutes: true,
  },

  extra: {
    router: {},
    ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
  },
};

export default config;
