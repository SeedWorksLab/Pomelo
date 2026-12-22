import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import config from '../../app.json';

jest.mock('expo/config-plugins', () => ({
  withAndroidManifest: (_config: unknown, modify: (value: unknown) => unknown) => modify({
    modResults: { manifest: {
      $: {},
      application: [{ service: [
        { $: { 'android:name': 'com.google.android.gms.metadata.ModuleDependencies', 'android:enabled': 'false' } },
        { $: { 'android:name': 'example.local.Service' } },
      ] }],
    } },
  }),
}));

it('uses supplied local branding and disables Android automatic backups and runtime updates', () => {
  expect(config.expo.icon).toBe('./assets/pomelo-icon-new.png');
  expect(existsSync(resolve(config.expo.icon))).toBe(true);
  expect(existsSync(resolve('assets/pomelo-new-banner.jpg'))).toBe(true);
  expect(config.expo.web.favicon).toBe('./assets/pomelo-icon-new.png');
  expect(config.expo.plugins).toContainEqual(['expo-splash-screen', expect.objectContaining({ image: './assets/pomelo-splash-new.png' })]);
  expect(existsSync(resolve('assets/pomelo-splash-new.png'))).toBe(true);
  expect(config.expo.android.softwareKeyboardLayoutMode).toBe('resize');
  expect(config.expo.android.allowBackup).toBe(false);
  expect(config.expo.updates.enabled).toBe(false);
  expect(config.expo.android.blockedPermissions).toEqual(expect.arrayContaining([
    'android.permission.CAMERA', 'android.permission.RECORD_AUDIO',
    'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE',
  ]));
});

it('removes only the optional Play Services image picker backport declaration', () => {
  const plugin = require('../../plugins/with-private-image-picker') as (input: unknown) => {
    modResults: { manifest: { $: Record<string, string>; application: { service: { $: Record<string, string> }[] }[] } };
  };
  const result = plugin({});
  expect(result.modResults.manifest.application[0].service).toEqual([
    { $: { 'android:name': 'example.local.Service' } },
    { $: { 'android:name': 'com.google.android.gms.metadata.ModuleDependencies', 'tools:node': 'remove' } },
  ]);
  expect(result.modResults.manifest.$['xmlns:tools']).toBe('http://schemas.android.com/tools');
});
