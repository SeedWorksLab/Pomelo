export const SEED_CLOUD_ORIGIN = 'https://qslmlcvskctvyngofipe.supabase.co';

const ALLOWED_PATHS = new Set([
  '/auth/v1/token',
  '/auth/v1/logout',
  '/auth/v1/user',
  '/rest/v1/notes',
]);

// Reserved policy for a future adapter. It does not enable or perform requests.
export function assertSeedCloudRequest(url: string, consent: boolean): void {
  if (!consent) throw new Error('Seed Cloud access is disabled.');
  const target = new URL(url);
  if (
    target.origin !== SEED_CLOUD_ORIGIN ||
    target.username || target.password || target.search || target.hash ||
    !ALLOWED_PATHS.has(target.pathname)
  ) {
    throw new Error('This request is outside the Seed Cloud boundary.');
  }
}
