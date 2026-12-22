import { assertSeedCloudRequest, parseCustomCloud, SEED_CLOUD_ORIGIN } from '../../src/cloud/network-policy';

describe('Seed Cloud boundary', () => {
  it('denies cloud access without opt-in', () => {
    expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/rest/v1/notes`, false)).toThrow();
  });

  it('permits only implemented Seed endpoints with consent', () => {
    expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/rest/v1/rpc/pomelo_sync_push`, true)).not.toThrow();
    expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/rest/v1/rpc/pomelo_project_sync_push`, true)).not.toThrow();
    expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/rest/v1/rpc/pomelo_project_sync_pull`, true)).not.toThrow();
    expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/rest/v1/rpc/pomelo_notebook_sync_push`, true)).not.toThrow();
    expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/rest/v1/rpc/pomelo_notebook_sync_pull`, true)).not.toThrow();
    expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/rest/v1/rpc/seed_report_app_usage`, true)).not.toThrow();
    expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/auth/v1/token?grant_type=password`, true)).not.toThrow();
    expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/auth/v1/token?grant_type=refresh_token`, true)).not.toThrow();
    expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/auth/v1/logout?scope=local`, true)).not.toThrow();
  });

  it('permits only the owner’s bounded background image storage paths', () => {
    const owner = '928d18a6-39fa-4e21-a2ab-071d493a6729';
    const ok = `${SEED_CLOUD_ORIGIN}/storage/v1/object/pomelo-backgrounds/${owner}/9a788c1e-361b-420c-95ec-23c3ea02bbf5.jpg`;
    expect(() => assertSeedCloudRequest(ok, true, undefined, false, owner)).not.toThrow();
    expect(() => assertSeedCloudRequest(ok, true, undefined, false, null)).toThrow();
    expect(() => assertSeedCloudRequest(ok, true, undefined, false, '11111111-1111-4111-8111-111111111111')).toThrow();
  });

  it.each([
    'https://google.com/rest/v1/notes',
    'http://qslmlcvskctvyngofipe.supabase.co/rest/v1/notes',
    'https://qslmlcvskctvyngofipe.supabase.co.evil.example/rest/v1/notes',
    'https://qslmlcvskctvyngofipe.supabase.co:444/rest/v1/notes',
    'https://secret@qslmlcvskctvyngofipe.supabase.co/rest/v1/notes',
    `${SEED_CLOUD_ORIGIN}/rest/v1/notes?redirect=https://example.com`,
    `${SEED_CLOUD_ORIGIN}/rest/v1/notes#fragment`,
    `${SEED_CLOUD_ORIGIN}/storage/v1/object/secret`,
    `${SEED_CLOUD_ORIGIN}/storage/v1/object/pomelo-backgrounds/928d18a6-39fa-4e21-a2ab-071d493a6729/not-a-uuid.jpg`,
    `${SEED_CLOUD_ORIGIN}/storage/v1/object/pomelo-backgrounds/928d18a6-39fa-4e21-a2ab-071d493a6729/9a788c1e-361b-420c-95ec-23c3ea02bbf5.exe`,
    `${SEED_CLOUD_ORIGIN}/storage/v1/object/other-bucket/928d18a6-39fa-4e21-a2ab-071d493a6729/9a788c1e-361b-420c-95ec-23c3ea02bbf5.jpg`,
    `${SEED_CLOUD_ORIGIN}/functions/v1/arbitrary`,
    `${SEED_CLOUD_ORIGIN}/rest/v1/notes`,
    `${SEED_CLOUD_ORIGIN}/rest/v1/rpc/pomelo_sync_pull?user_id=someone`,
    `${SEED_CLOUD_ORIGIN}/auth/v1/token?grant_type=password&redirect=https://example.com`,
    `${SEED_CLOUD_ORIGIN}/auth/v1/logout?scope=global`,
    `${SEED_CLOUD_ORIGIN}/auth/v1/logout`,
    `${SEED_CLOUD_ORIGIN}/auth/v1/token`,
    `${SEED_CLOUD_ORIGIN}/auth/v1/user`,
    'file:///rest/v1/notes',
    'not a URL',
  ])('rejects %s', (url) => {
    expect(() => assertSeedCloudRequest(url, true, undefined, false, '928d18a6-39fa-4e21-a2ab-071d493a6729')).toThrow();
  });
});

it('confirms an exact custom HTTPS origin and rejects secret keys or arbitrary paths', () => {
  const key = 'sb_publishable_abcdefghijklmnopqrstuvwxyz';
  const custom = parseCustomCloud('https://Custom.Example.test:8443/', key);
  expect(custom.origin).toBe('https://custom.example.test:8443');
  expect(() => assertSeedCloudRequest(`${custom.origin}/rest/v1/rpc/pomelo_sync_pull`, true, custom)).not.toThrow();
  expect(() => assertSeedCloudRequest(`${custom.origin}/rest/v1/rpc/pomelo_project_sync_pull`, true, custom)).not.toThrow();
  expect(() => assertSeedCloudRequest(`${custom.origin}/rest/v1/rpc/pomelo_project_sync_push`, true, custom)).not.toThrow();
  expect(() => assertSeedCloudRequest(`${custom.origin}/rest/v1/rpc/pomelo_notebook_sync_pull`, true, custom)).not.toThrow();
  expect(() => assertSeedCloudRequest(`${custom.origin}/rest/v1/rpc/pomelo_notebook_sync_push`, true, custom)).not.toThrow();
  expect(() => assertSeedCloudRequest(`${custom.origin}/rest/v1/rpc/seed_report_app_usage`, true, custom)).toThrow();
  expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/rest/v1/rpc/pomelo_sync_pull`, true, custom)).toThrow();
  for (const value of ['http://custom.example.test', 'https://custom.example.test/path', 'https://user@custom.example.test', SEED_CLOUD_ORIGIN]) {
    expect(() => parseCustomCloud(value, key)).toThrow();
  }
  expect(() => parseCustomCloud(custom.origin, 'sb_secret_abcdefghijklmnopqrstuvwxyz')).toThrow();
});
