export const SEED_CLOUD_ORIGIN = 'https://qslmlcvskctvyngofipe.supabase.co';
export interface CustomCloud { origin: string; publishableKey: string }

export function parseCustomCloud(input: string, key: string): CustomCloud {
  const raw = input.trim();
  // User confirms exactly an HTTPS origin, never an embedded path or credentials.
  if (raw.length > 255 || !/^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?\/?$/i.test(raw)) {
    throw new Error('Enter an HTTPS origin without a path, query, or credentials.');
  }
  const url = new URL(raw);
  if (url.origin === SEED_CLOUD_ORIGIN || url.hostname === 'localhost' || !url.hostname.includes('.')) {
    throw new Error('Enter a distinct Supabase HTTPS host, or choose Seed Cloud.');
  }
  const publishableKey = key.trim();
  if (!/^sb_publishable_[A-Za-z0-9_-]{20,200}$/.test(publishableKey)) {
    throw new Error('Enter a Supabase publishable key (sb_publishable_…). Never use a secret or service-role key.');
  }
  return { origin: url.origin, publishableKey };
}

const ALLOWED_PATHS = new Set([
  '/auth/v1/token',
  '/auth/v1/logout',
  '/auth/v1/oauth/token',
  '/auth/v1/user',
  '/rest/v1/rpc/pomelo_sync_push',
  '/rest/v1/rpc/pomelo_sync_pull',
  '/rest/v1/rpc/pomelo_project_sync_push',
  '/rest/v1/rpc/pomelo_project_sync_pull',
  '/rest/v1/rpc/pomelo_notebook_sync_push',
  '/rest/v1/rpc/pomelo_notebook_sync_pull',
  '/rest/v1/rpc/pomelo_profile',
  '/rest/v1/rpc/pomelo_collaborate',
  '/rest/v1/rpc/seed_report_app_usage',
]);

const OBJECT_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/i;
function allowedStoragePath(pathname: string, owner: string | null): boolean {
  const prefix = '/storage/v1/object/pomelo-backgrounds/';
  if (!pathname.startsWith(prefix) || !owner) return false;
  const rest = pathname.slice(prefix.length);
  const parts = rest.split('/');
  return parts.length === 2 && parts[0] === owner && OBJECT_NAME.test(parts[1]);
}

export function assertSeedCloudRequest(url: string, consent: boolean, custom?: CustomCloud, oauth = false, owner: string | null = null): void {
  if (!consent) throw new Error('Seed Cloud access is disabled.');
  const target = new URL(url);
  const queryAllowed = target.pathname === '/auth/v1/token'
    ? ['?grant_type=password', '?grant_type=refresh_token'].includes(target.search)
    : target.pathname === '/auth/v1/logout'
      ? target.search === '?scope=local' : target.search === '';
  const storage = allowedStoragePath(target.pathname, owner);
  if (
    target.origin !== (custom ? parseCustomCloud(custom.origin, custom.publishableKey).origin : SEED_CLOUD_ORIGIN) ||
    target.username || target.password || target.hash || url !== `${target.origin}${target.pathname}${target.search}` ||
    !queryAllowed ||
    (['/auth/v1/user', '/auth/v1/oauth/token'].includes(target.pathname) && !oauth) ||
    (custom && !(storage || ['/auth/v1/token', '/auth/v1/logout', '/rest/v1/rpc/pomelo_sync_push', '/rest/v1/rpc/pomelo_sync_pull',
      '/rest/v1/rpc/pomelo_project_sync_push', '/rest/v1/rpc/pomelo_project_sync_pull',
      '/rest/v1/rpc/pomelo_notebook_sync_push', '/rest/v1/rpc/pomelo_notebook_sync_pull'].includes(target.pathname))) ||
    !(storage || ALLOWED_PATHS.has(target.pathname))
  ) {
    throw new Error('This request is outside the Seed Cloud boundary.');
  }
}
