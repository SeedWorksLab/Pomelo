import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { releaseInfo } from '../../src/config/release-info';

it('updates Expo release metadata and generated release info atomically', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pomelo-version-'));
  try {
    const file = join(dir, 'app.json');
    const script = join(dir, 'scripts', 'update-version.js');
    mkdirSync(join(dir, 'scripts'));
    copyFileSync(join(__dirname, '../../scripts/update-version.js'), script);
    const android = { package: 'lab.seedworks.pomelo', versionCode: 8, allowBackup: false };
    writeFileSync(file, JSON.stringify({ expo: { version: '0.1.0', android, plugins: ['expo-sqlite'] } }));
    const run = (version: string, code: string) => spawnSync(process.execPath, [script, version], {
      env: { ...process.env, SEED_VERSION_CODE: code }, encoding: 'utf8',
    });

    const result = run('0.2.0-beta.1', '12');
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('12');
    const saved = readFileSync(file, 'utf8');
    expect(JSON.parse(saved)).toEqual({ expo: { version: '0.2.0-beta.1',
      android: { ...android, versionCode: 12 }, plugins: ['expo-sqlite'] } });
    const savedInfo = readFileSync(join(dir, 'src', 'config', 'release-info.ts'), 'utf8');
    expect(savedInfo).toContain("version: '0.2.0-beta.1'");
    expect(savedInfo).toContain('versionCode: 12');
    expect(savedInfo).toMatch(/releasedAt: '\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z'/);
    for (const [version, code] of [['0.2.0', '12'], ['0.2.0', '2100000001'], ['patch', '13']]) {
      expect(run(version, code).status).not.toBe(0);
      expect(readFileSync(file, 'utf8')).toBe(saved);
      expect(readFileSync(join(dir, 'src', 'config', 'release-info.ts'), 'utf8')).toBe(savedInfo);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('keeps the checked-in release info aligned with app.json', () => {
  const config = JSON.parse(readFileSync(join(__dirname, '../../app.json'), 'utf8'));
  expect(releaseInfo.version).toBe(config.expo.version);
  expect(releaseInfo.versionCode).toBe(config.expo.android.versionCode);
});
