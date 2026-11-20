import { assertSeedCloudRequest, SEED_CLOUD_ORIGIN } from '../../src/cloud/network-policy';

describe('Seed Cloud boundary', () => {
  it('denies cloud access without opt-in', () => {
    expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/rest/v1/notes`, false)).toThrow();
  });

  it('permits only reserved Seed endpoints with consent', () => {
    expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/rest/v1/notes`, true)).not.toThrow();
    expect(() => assertSeedCloudRequest(`${SEED_CLOUD_ORIGIN}/auth/v1/token`, true)).not.toThrow();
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
    `${SEED_CLOUD_ORIGIN}/functions/v1/arbitrary`,
    'file:///rest/v1/notes',
    'not a URL',
  ])('rejects %s', (url) => {
    expect(() => assertSeedCloudRequest(url, true)).toThrow();
  });
});
