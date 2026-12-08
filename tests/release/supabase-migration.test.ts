import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

it('emits the isolated Pomelo RPC migration without shared Seed tables', () => {
  const sql = execFileSync(process.execPath, [join(__dirname, '../../scripts/export-custom-supabase.js')], { encoding: 'utf8' });
  expect(sql).toContain('create function pomelo.pomelo_sync_push');
  expect(sql).toContain('create function pomelo.pomelo_sync_pull');
  expect(sql).toContain('enable row level security');
  expect(sql).toContain('revoke all on all functions in schema pomelo from public, anon, authenticated');
  expect(sql).not.toMatch(/seed_apps|seed_profiles|seed_profile_pictures|pomelo_profile/);
});
