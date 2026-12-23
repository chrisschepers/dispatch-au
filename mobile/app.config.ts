import type { ExpoConfig } from 'expo/config';
const mapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
if (
  process.env.EAS_BUILD_PROFILE === 'production' &&
  process.env.EAS_BUILD_PLATFORM === 'android' &&
  !mapsKey
) {
  throw new Error(
    'A production Android build requires GOOGLE_MAPS_ANDROID_API_KEY, restricted to the app package and signing certificate.',
  );
}
// Alerts that may break through silence (17-12-2026, src/noodalarm.ts).
// Both entitlements must also be in the signing profile, or the build fails,
// so each is only added when the build asks for it:
// - Time Sensitive Notifications: on by default since build 30 (17-12-2026),
//   when the capability was switched on for the App ID and "Dispatch App Store
//   Push" regenerated. IOS_TIME_SENSITIVE=0 leaves it out.
// - IOS_CRITICAL_ALERTS=1: Critical Alerts. Only after Apple grants the
//   entitlement for this bundle (requested separately). Also tells the app
//   (extra.iosCriticalAlerts) to ask the user for critical alerts.
const iosTimeSensitive = process.env.IOS_TIME_SENSITIVE !== '0';
const iosCriticalAlerts = process.env.IOS_CRITICAL_ALERTS === '1';
const config: ExpoConfig = {
  name: 'Dispatch Australia',
  slug: 'dispatch-australia',
  version: '1.5.2',
  scheme: 'dispatchau',
  platforms: ['ios', 'android'],
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  // Android only: the brand red as the theme's colorPrimary (the app in the
  // recents screen) instead of Expo's default blue. colorAccent comes from
  // plugins/with-android-accent.cjs.
  primaryColor: '#e5372c',
  icon: './assets/icon.png',
  ios: {
    bundleIdentifier: 'com.chrisschepers.dispatchau',
    buildNumber: '36',
    // iPhone only: App Review tests on an iPad, and an iPhone-only app runs
    // there in compatibility mode without needing an iPad layout or screenshots.
    supportsTablet: false,
    // Home screen label; the App Store name is "Emergencies Near Me: Australia".
    // `name` stays as is: it also names the native project and module.
    infoPlist: { ITSAppUsesNonExemptEncryption: false, CFBundleDisplayName: 'Emergencies' },
    // Firebase app config (iOS app in project p2000alert-38d3c, 15-12-2026).
    // Public app config like google-services.json, so it is in the repo.
    // Used for Firebase Analytics only (src/meting.ts).
    googleServicesFile: './GoogleService-Info.plist',
    entitlements: {
      ...(iosTimeSensitive ? { 'com.apple.developer.usernotifications.time-sensitive': true } : {}),
      ...(iosCriticalAlerts ? { 'com.apple.developer.usernotifications.critical-alerts': true } : {}),
    },
  },
  android: {
    package: 'com.chrisschepers.dispatchau',
    // FCM config from the Firebase project (public app config, committed like in
    // 112 Meldingen). The workflow sets GOOGLE_SERVICES_FILE when the file is
    // there; without it the build still works, just without push.
    ...(process.env.GOOGLE_SERVICES_FILE ? { googleServicesFile: process.env.GOOGLE_SERVICES_FILE } : {}),
    permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'POST_NOTIFICATIONS'],
    // No background work: keep these out of the manifest, so the Play
    // declarations stay simple. The advertising ID (AD_ID, added by the ads
    // SDK) stays in since 20-11: personalised ads in the free version
    // (src/advertenties.ts); Play's advertising ID declaration says yes.
    blockedPermissions: [
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.ACCESS_BACKGROUND_LOCATION',
      'android.permission.RECORD_AUDIO',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
    predictiveBackGestureEnabled: true,
    adaptiveIcon: {
      // White map of Australia with a cut-out "you are here" dot, on a deeper
      // red than the brand red so white passes 4.5:1 (#c8291f: 5.54:1).
      // Android 13+ themed icons use the separate monochrome glyph.
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#c8291f',
      monochromeImage: './assets/adaptive-monochrome.png',
    },
  },
  plugins: [
    './plugins/with-native-module-name.cjs',
    // Firebase Analytics on iPhone (src/meting.ts); see the plugin for why it
    // is not the stock @react-native-firebase/app plugin.
    './plugins/with-firebase-ios.cjs',
    // iOS 27 stops the app at launch without the scene-based life cycle
    // (crash 1.0.3 (11) on the iPhone Duo). Expo 57 has none; this adds a
    // SceneDelegate like Expo 58. Drop it when upgrading to Expo 58.
    './plugins/with-scene-delegate.cjs',
    './plugins/with-release-signing.cjs',
    './plugins/with-android-label.cjs',
    './plugins/with-tab-iconen.cjs',
    './plugins/with-android-accent.cjs',
    // Firebase Analytics on iPhone, so Google Ads can measure installs and
    // trials (15-12-2026, src/meting.ts). Firebase's Apple SDK only comes
    // through Swift Package Manager and needs dynamic frameworks. Those do not
    // link against the precompiled React Native core (pod install stops on
    // "statically linked binaries"), so React Native builds from source.
    '@react-native-firebase/analytics',
    ['expo-build-properties', { ios: { useFrameworks: 'dynamic', buildReactNativeFromSource: true } }],
    'expo-font',
    // Launch screen, so there is no white template flash before the first
    // screen. iOS: a plain background in the colour of the first screen
    // (PALET_LICHT/PALET_DONKER bg), no logo, as the HIG asks of a launch
    // screen. Android 12+ always shows an icon, so it gets the launcher glyph
    // on the launcher red in light and dark (older Android shows the same
    // through the compat splash). The in-app Light/Dark choice cannot reach
    // these native screens: they follow the phone. App.tsx keeps the splash
    // up until the first screen is ready.
    // iOS gets a 1x1 transparent image: only with an image does the plugin
    // point the storyboard at the SplashScreenBackground colour set (light
    // and dark). Without one the view kept systemBackgroundColor, so light
    // mode launched white and then turned #f2f2f7 grey.
    [
      'expo-splash-screen',
      {
        backgroundColor: '#f2f2f7',
        dark: { backgroundColor: '#000000' },
        ios: { image: './assets/opstart-leeg.png', imageWidth: 1 },
        android: {
          // The map glyph is narrower than its 1024 canvas (about half), so 240 dp
          // gives it the launcher's proportions; it stays well inside the 192 dp
          // circle Android 12+ masks the splash icon to.
          image: './assets/adaptive-icon.png',
          imageWidth: 240,
          backgroundColor: '#c8291f',
          dark: { backgroundColor: '#c8291f' },
        },
      },
    ],
    // No system scrim over 3-button navigation: the M3 tab bar shows through
    // and src/components/Navigatiebalk sets the button colour per theme.
    ['expo-navigation-bar', { enforceContrast: false }],
    [
      'expo-notifications',
      {
        // TestFlight and App Store builds talk to Apple's production push service.
        mode: 'production',
        // Android status bar and shade: the map of Australia with its cut-out
        // dot from the launcher icon (Tasmania left out, it vanishes at 24 dp),
        // white on transparent (96 px), tinted in the brand red. Without it
        // Android shows a grey square of the launcher icon.
        icon: './assets/notification-icon.png',
        color: '#e5372c',
        sounds: [
          './assets/sounds/zacht.wav', './assets/sounds/tik.wav', './assets/sounds/melodie.wav',
          './assets/sounds/pager.wav', './assets/sounds/bel.wav', './assets/sounds/dubbel.wav',
        ],
      },
    ],
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Your location is used to show emergency incidents near you, only while you use the app.',
        isAndroidBackgroundLocationEnabled: false,
        isAndroidForegroundServiceEnabled: false,
      },
    ],
    // Google AdMob for the ads in the free version (20-11, src/advertenties.ts).
    // App IDs are public and belong in the app; same AdMob account as
    // Alarmeringen P2000. Measurement waits until the consent step has run.
    [
      'react-native-google-mobile-ads',
      {
        iosAppId: 'ca-app-pub-8756987324755075~7168726658',
        androidAppId: 'ca-app-pub-8756987324755075~6472215945',
        delayAppMeasurementInit: true,
        // Google's own SKAdNetwork ID, for install attribution of
        // personalised ads on iOS.
        skAdNetworkItems: ['cstr6suwn9.skadnetwork'],
      },
    ],
    // Apple's tracking question (20-11, personalised ads). Asked once, after
    // Google's consent message, only to someone without Premium who gets ads.
    [
      'expo-tracking-transparency',
      {
        userTrackingPermission:
          'This lets the ads in the free version match your interests. You will not see more ads because of it, and Premium has none.',
      },
    ],
    ...(mapsKey
      ? [
          ['react-native-maps', { androidGoogleMapsApiKey: mapsKey }] as [
            string,
            Record<string, string>,
          ],
        ]
      : []),
  ],
  extra: {
    androidMapsConfigured: Boolean(mapsKey),
    // Push on Android only with the Firebase config (see googleServicesFile
    // above). Without it the app hides every push promise and never asks for
    // notification permission (src/pushBeschikbaar.ts). Gradle evaluates this
    // file again for the embedded config, so the workflow must set
    // GOOGLE_SERVICES_FILE for the bundle step too (lesson 30-10, maps flag).
    androidPushConfigured: Boolean(process.env.GOOGLE_SERVICES_FILE),
    // The build has Apple's Critical Alerts entitlement (see above).
    iosCriticalAlerts,
    feedApiUrl: 'https://incident-feed-production.up.railway.app',
  },
};
export default config;
