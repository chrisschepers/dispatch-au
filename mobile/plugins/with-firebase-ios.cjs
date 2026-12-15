const path = require('path');
const { withAppDelegate, withPodfile, withPlugins, createRunOncePlugin } = require('expo/config-plugins');

// Firebase Analytics on iPhone only (15-12-2026, keuze Chris): Google Ads
// needs it to see which ad led to an install (first_open) and a trial
// (src/meting.ts).
//
// This is the iOS half of the @react-native-firebase/app config plugin,
// without two of its parts:
// - Android: it insists on a google-services.json at prebuild, while ours
//   only exists in the Android workflow (GOOGLE_SERVICES_FILE, push); a local
//   Android build without it must keep working. Android is also left out of
//   autolinking (react-native.config.js), so the Android app is unchanged.
// - Its AppDelegate edit: it puts FirebaseApp.configure() inside the window
//   block that with-scene-delegate.cjs moves to the SceneDelegate, and then
//   that plugin no longer recognises the block. Here the call goes at the top
//   of didFinishLaunching instead, before the React Native factory.

// The package only exports its whole plugin, so the iOS parts by file path.
const { withIosGoogleServicesFile, withIosDisableSPM } = require(path.join(
  path.dirname(require.resolve('@react-native-firebase/app/package.json')),
  'plugin/build/ios',
));

const ANKER = /\n(\s*)let delegate = ReactNativeDelegate\(\)\n/;

function voegConfigureToe(contents) {
  if (contents.includes('FirebaseApp.configure()')) return contents;
  if (!ANKER.test(contents)) {
    throw new Error(
      'with-firebase-ios: "let delegate = ReactNativeDelegate()" not found in AppDelegate.swift. ' +
        'The Expo template changed; put FirebaseApp.configure() at the start of didFinishLaunching.',
    );
  }
  return contents
    .replace(/^(internal import Expo\n)/m, '$1import FirebaseCore\n')
    .replace(ANKER, (m, inspring) =>
      `\n${inspring}// Firebase Analytics (plugins/with-firebase-ios.cjs, src/meting.ts).\n` +
      `${inspring}FirebaseApp.configure()\n` +
      `\n${inspring}let delegate = ReactNativeDelegate()\n`,
    );
}

const withFirebaseAppDelegate = (config) =>
  withAppDelegate(config, (mod) => {
    if (mod.modResults.language !== 'swift') {
      throw new Error('with-firebase-ios expects a Swift AppDelegate.');
    }
    mod.modResults.contents = voegConfigureToe(mod.modResults.contents);
    return mod;
  });

// Firebase needs dynamic frameworks (app.config.ts). Google Mobile Ads then
// stops pod install: its React Native module would become a dynamic framework
// around Google's static UserMessagingPlatform binary ("transitive
// dependencies that include statically linked binaries"). Its podspec has a
// switch to build it as a static framework instead.
const ADS_STATISCH = '$RNGoogleMobileAdsAsStaticFramework = true';

function adsStatisch(contents) {
  if (contents.includes(ADS_STATISCH)) return contents;
  return (
    '# plugins/with-firebase-ios.cjs: Google Mobile Ads as a static framework\n' +
    '# next to the dynamic frameworks Firebase needs.\n' +
    ADS_STATISCH +
    '\n\n' +
    contents
  );
}

const withAdsStatisch = (config) =>
  withPodfile(config, (mod) => {
    mod.modResults.contents = adsStatisch(mod.modResults.contents);
    return mod;
  });

const withFirebaseIos = (config) =>
  withPlugins(config, [
    withFirebaseAppDelegate,
    withIosGoogleServicesFile,
    [withIosDisableSPM, {}],
    withAdsStatisch,
  ]);

module.exports = createRunOncePlugin(withFirebaseIos, 'with-firebase-ios', '1.0.0');
module.exports.voegConfigureToe = voegConfigureToe;
module.exports.adsStatisch = adsStatisch;
