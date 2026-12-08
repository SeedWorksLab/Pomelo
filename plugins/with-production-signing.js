const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = function withProductionSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    const marker = '// Pomelo production signing';
    const gradle = mod.modResults.contents;
    if (gradle.includes(marker)) return mod;
    const debugRelease = /(\brelease\s*\{[^{}]*?)signingConfig signingConfigs\.debug/;
    if (!debugRelease.test(gradle)) throw new Error('Review the Expo release signing template before enabling Pomelo signing.');
    mod.modResults.contents = gradle.replace(debugRelease, '$1signingConfig (pomeloUseProduction ? signingConfigs.pomeloProduction : signingConfigs.debug)')
      .replace('    signingConfigs {', `    ${marker}
    def pomeloSigning = ['POMELO_RELEASE_KEYSTORE', 'POMELO_RELEASE_STORE_PASSWORD',
        'POMELO_RELEASE_KEY_ALIAS', 'POMELO_RELEASE_KEY_PASSWORD', 'POMELO_UPDATE_SIGNER_SHA256'].collect { System.getenv(it) }
    def pomeloUseProduction = pomeloSigning.any { it }
    if (pomeloUseProduction && !pomeloSigning.every { it }) {
        throw new GradleException('Set all Pomelo production signing environment variables together.')
    }
    signingConfigs {
        if (pomeloUseProduction) {
            pomeloProduction {
                storeFile file(pomeloSigning[0])
                storePassword pomeloSigning[1]
                keyAlias pomeloSigning[2]
                keyPassword pomeloSigning[3]
            }
        }`);
    return mod;
  });
};
