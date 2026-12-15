// Firebase (Analytics) is iPhone only: see plugins/with-firebase-ios.cjs.
// Keeping it out of the Android build leaves Android exactly as it was, also
// a local build without google-services.json.
module.exports = {
  dependencies: {
    '@react-native-firebase/app': { platforms: { android: null } },
    '@react-native-firebase/analytics': { platforms: { android: null } },
  },
};
