// Render the standalone migration from the same SQL contract used by Seed Cloud.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const source = readFileSync(join(__dirname, '../release-plans/seed-cloud-backend.md'), 'utf8');
const block = /```sql\s*\n([\s\S]*?)\n```/.exec(source);
if (!block) throw new Error('Could not locate the canonical Pomelo RPC migration.');
const exclusions = [
  /insert into public\.seed_apps\([^;]+;\n\n/,
  /create (?:or replace )?function pomelo\.pomelo_profile\(\)[\s\S]*?\n\$\$;\n\n/,
  /grant execute on function pomelo\.pomelo_profile\(\) to authenticated;\n/,
];
let sql = block[1];
for (const block of exclusions) {
  if (!block.test(sql)) throw new Error('Review the standalone migration after changes to the Seed Cloud backend contract.');
  sql = sql.replace(block, '');
}
sql = sql.replace('Seed native authentication required', 'Native account authentication required');
if (/\bseed_apps\b|\bseed_profiles\b|\bseed_profile_pictures\b|\bpomelo_profile\b/.test(sql)) {
  throw new Error('Unexpected shared Seed Cloud dependency in the standalone migration.');
}
process.stdout.write(`${sql}\n`);
