interface GradleMod { modResults: { contents: string } }

jest.mock('expo/config-plugins', () => ({
  withAppBuildGradle: (input: GradleMod, update: (mod: GradleMod) => GradleMod) => update(input),
}));

const apply = require('../../plugins/with-production-signing') as (input: GradleMod) => GradleMod;

it('preserves debug signing, configures production release signing, and is idempotent', () => {
  const mod = { modResults: { contents: `android {
    signingConfigs {
        debug { storeFile file('debug.keystore') }
    }
    buildTypes {
        debug { signingConfig signingConfigs.debug }
        release {
            signingConfig signingConfigs.debug
        }
    }
}` } };
  const result = apply(mod).modResults.contents;
  expect(result).toContain('debug { signingConfig signingConfigs.debug }');
  expect(result).toContain('signingConfig (pomeloUseProduction ? signingConfigs.pomeloProduction : signingConfigs.debug)');
  expect(result).toContain('POMELO_RELEASE_KEYSTORE');
  expect(apply(mod).modResults.contents).toBe(result);
});
