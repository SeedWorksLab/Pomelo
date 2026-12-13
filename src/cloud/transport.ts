import { fetch as expoFetch } from 'expo/fetch';
import { assertSeedCloudRequest, SEED_CLOUD_ORIGIN, type CustomCloud } from './network-policy';

export class CloudHttpError extends Error {
  constructor(public readonly status: number) { super(`Seed Cloud request failed (${status}).`); }
}
export class CloudResponseLimitError extends Error {
  constructor() { super('Cloud response exceeds limit.'); }
}
export const cloudConfigured = () => /^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(process.env.EXPO_PUBLIC_SEED_CLOUD_PUBLISHABLE_KEY ?? '');

/** This is the only sync HTTP transport. Credentials never enter URLs or error text. */
export async function cloudRequest(
  path: string, body: unknown, token: string | null, signal: AbortSignal, consent: boolean, custom?: CustomCloud, oauth = false,
): Promise<unknown> {
  if (!custom && !cloudConfigured()) throw new Error('Seed Cloud is not configured in this build.');
  const url = `${custom?.origin ?? SEED_CLOUD_ORIGIN}${path}`;
  assertSeedCloudRequest(url, consent, custom, oauth);
  if (signal.aborted) throw new Error('Cloud access stopped.');
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 15_000);
  try {
    const form = body instanceof URLSearchParams;
    const user = path === '/auth/v1/user';
    const profile = path === '/rest/v1/rpc/seed_report_app_usage' ? 'public' : 'pomelo';
    const response = await expoFetch(url, {
      method: user ? 'GET' : 'POST', redirect: 'error', credentials: 'omit',
      signal: controller.signal,
      headers: {
        apikey: custom?.publishableKey ?? process.env.EXPO_PUBLIC_SEED_CLOUD_PUBLISHABLE_KEY!,
        'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json',
        'Cache-Control': 'no-store',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(path.startsWith('/rest/') ? { 'Content-Profile': profile, 'Accept-Profile': profile } : {}),
      },
      body: user ? undefined : form ? body.toString() : JSON.stringify(body),
    });
    if (!response.ok) throw new CloudHttpError(response.status);
    if (response.redirected || (response.url && response.url !== url)) throw new Error('Cloud redirect rejected.');
    if (response.status === 204) return null;
    const limit = 2_000_000;
    if (Number(response.headers.get('content-length')) > limit) throw new CloudResponseLimitError();
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Bounded cloud streaming is unavailable.');
    const decoder = new TextDecoder();
    let bytes = 0, text = '';
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        bytes += result.value.byteLength;
        if (bytes > limit) { controller.abort(); throw new CloudResponseLimitError(); }
        text += decoder.decode(result.value, { stream: true });
      }
      text += decoder.decode();
    } finally { reader.releaseLock(); }
    return text ? JSON.parse(text) as unknown : null;
  } finally {
    controller.abort();
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
