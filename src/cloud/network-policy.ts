export const SEED_CLOUD_ORIGIN = 'https://qslmlcvskctvyngofipe.supabase.co';

const ALLOWED_PATHS = new Set([
  '/auth/v1/token',
  '/auth/v1/logout',
  '/rest/v1/rpc/pomelo_sync_push',
  '/rest/v1/rpc/pomelo_sync_pull',
  '/rest/v1/rpc/pomelo_profile',
]);

export function assertSeedCloudRequest(url: string, consent: boolean): void {
  if (!consent) throw new Error('Seed Cloud access is disabled.');
  const target = new URL(url);
  const queryAllowed = target.pathname === '/auth/v1/token'
    ? ['?grant_type=password', '?grant_type=refresh_token'].includes(target.search)
    : target.pathname === '/auth/v1/logout'
      ? target.search === '?scope=local' : target.search === '';
  if (
    target.origin !== SEED_CLOUD_ORIGIN ||
    target.username || target.password || target.hash ||
    !queryAllowed ||
    !ALLOWED_PATHS.has(target.pathname)
  ) {
    throw new Error('This request is outside the Seed Cloud boundary.');
  }
}
