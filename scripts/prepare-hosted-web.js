const { copyFileSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const dist = join(__dirname, '../dist');
const filename = join(dist, 'index.html');
const original = readFileSync(filename, 'utf8');
if (!original.includes('<head>') || !original.includes('/_expo/')) throw new Error('Expected the root Pomelo web export.');
readFileSync(join(dist, 'pomelo-isolation.js'));
// Expo starts its same-origin SQLite worker through a local blob bootstrap.
const html = original.replace('<head>', `<head><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' https://qslmlcvskctvyngofipe.supabase.co https://api.github.com; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'none'">`);
writeFileSync(filename, html);
writeFileSync(join(dist, '404.html'), html);
mkdirSync(join(dist, 'auth/callback'), { recursive: true });
copyFileSync(filename, join(dist, 'auth/callback/index.html'));
writeFileSync(join(dist, 'CNAME'), 'pomelo.seedworkslab.de\n');
writeFileSync(join(dist, '.nojekyll'), '');
