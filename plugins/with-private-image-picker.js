const { withAndroidManifest } = require('expo/config-plugins');

// Use Android's picker/fallback without asking Play Services to install a backport.
module.exports = function withPrivateImagePicker(config) {
  return withAndroidManifest(config, (result) => {
    const manifest = result.modResults.manifest;
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    const application = manifest.application[0];
    const services = application.service ?? [];
    application.service = [
      ...services.filter((service) => service.$['android:name'] !== 'com.google.android.gms.metadata.ModuleDependencies'),
      { $: { 'android:name': 'com.google.android.gms.metadata.ModuleDependencies', 'tools:node': 'remove' } },
    ];
    return result;
  });
};
