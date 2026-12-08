import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const withSmallApks = require('../../plugins/with-small-apks');

it('enables SeedWorks shrinking and compression idempotently without changing ABIs or splits', async () => {
  const config = withSmallApks({ name: 'Pomelo', slug: 'pomelo' });
  const mod = config.mods.android.gradleProperties;
  const initial = [
    { type: 'comment', value: 'Keep existing configuration' },
    { type: 'property', key: 'reactNativeArchitectures', value: 'armeabi-v7a,arm64-v8a,x86,x86_64' },
    { type: 'property', key: 'expo.useLegacyPackaging', value: 'false' },
  ];
  const result = await mod({ modResults: initial });
  expect(result.modResults).toEqual([
    ...initial.slice(0, 2),
    { type: 'property', key: 'android.enableMinifyInReleaseBuilds', value: 'true' },
    { type: 'property', key: 'android.enableShrinkResourcesInReleaseBuilds', value: 'true' },
    { type: 'property', key: 'expo.useLegacyPackaging', value: 'true' },
  ]);
  expect((await mod({ modResults: result.modResults })).modResults).toEqual(result.modResults);
  expect(config.mods.android.appBuildGradle).toBeUndefined();
});

it('rejects missing APKs and APKs at or above 100 MB', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pomelo-apk-'));
  try {
    mkdirSync(join(dir, 'scripts'));
    const script = join(dir, 'scripts/check-apk-size.js');
    copyFileSync(join(__dirname, '../../scripts/check-apk-size.js'), script);
    const run = () => spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(run().status).toBe(1);
    const output = join(dir, 'android/app/build/outputs/apk/release');
    mkdirSync(output, { recursive: true });
    const apk = join(output, 'app-release.apk');
    writeFileSync(apk, '');
    truncateSync(apk, 99_999_999);
    expect(run().status).toBe(0);
    for (const size of [100_000_000, 100_000_001]) {
      truncateSync(apk, size);
      const result = run();
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('must be smaller than');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
