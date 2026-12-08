const { withGradleProperties } = require('expo/config-plugins');

// Match the SeedWorks release optimizations without enabling per-ABI APK splits.
const properties = {
  'android.enableMinifyInReleaseBuilds': 'true',
  'android.enableShrinkResourcesInReleaseBuilds': 'true',
  'expo.useLegacyPackaging': 'true',
};

module.exports = function withSmallApks(config) {
  return withGradleProperties(config, (mod) => {
    for (const [key, value] of Object.entries(properties)) {
      mod.modResults = mod.modResults.filter((item) => item.key !== key);
      mod.modResults.push({ type: 'property', key, value });
    }
    return mod;
  });
};
