import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

it('allows the SQLite blob worker without permitting blob scripts on Pages', () => {
  const stage = mkdtempSync(join(tmpdir(), 'pomelo-hosted-web-'));
  try {
    const scripts = join(stage, 'scripts');
    const dist = join(stage, 'dist');
    mkdirSync(scripts);
    mkdirSync(dist);
    const script = join(scripts, 'prepare-hosted-web.js');
    copyFileSync(join(__dirname, '../../scripts/prepare-hosted-web.js'), script);
    writeFileSync(join(dist, 'index.html'), '<html><head></head><body><script src="/_expo/entry.js"></script></body></html>');
    writeFileSync(join(dist, 'pomelo-isolation.js'), '');
    execFileSync(process.execPath, [script]);
    for (const page of ['index.html', '404.html', 'auth/callback/index.html']) {
      const html = readFileSync(join(dist, page), 'utf8');
      expect(html).toContain("worker-src 'self' blob:;");
      expect(html).toContain("script-src 'self' 'wasm-unsafe-eval';");
    }
  } finally { rmSync(stage, { recursive: true }); }
});
