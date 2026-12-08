import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

it('updates only Expo release metadata and leaves it intact after a rejected bump', () => {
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
    for (const [version, code] of [['0.2.0', '12'], ['0.2.0', '2100000001'], ['patch', '13']]) {
      expect(run(version, code).status).not.toBe(0);
      expect(readFileSync(file, 'utf8')).toBe(saved);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
