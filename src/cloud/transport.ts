import { fetch as expoFetch } from 'expo/fetch';
import { assertSeedCloudRequest, SEED_CLOUD_ORIGIN, type CustomCloud } from './network-policy';

export class CloudHttpError extends Error {
  constructor(public readonly status: number, detail?: string) { super(detail ?? `Seed Cloud request failed (${status}).`); }
}
export class CloudResponseLimitError extends Error {
  constructor() { super('Cloud response exceeds limit.'); }
}
export class CloudOfflineError extends Error {
  constructor() { super('No network connection. Local notes are safe.'); }
}

/** Wraps host/DNS/connection failures so raw resolver text never reaches the UI. */
export function isCloudOfflineError(error: unknown): boolean {
  if (error instanceof CloudOfflineError) return true;
  const text = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return /\boffline\b|resolve host|host resolution|could not resolve|no address associated with hostname|temporary failure in name resolution|unknown host|getaddrinfo|enotfound|eai_again|network request failed|fetch failed|failed to fetch|connection (?:failed|refused|reset)/i.test(text);
}

/** Only the server's `message` is reused; details/hints can echo payloads or SQL. */
function errorDetail(text: string): string | undefined {
  if (!text || text.length > 4096) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      const message = (value as { message?: unknown }).message;
      if (typeof message === 'string' && message.length > 0 && message.length <= 1000) return message;
    }
  } catch { /* Fall back to the status-only message. */ }
  return undefined;
}

async function readBounded(response: Awaited<ReturnType<typeof expoFetch>>, limit: number, controller: AbortController): Promise<string> {
  if (Number(response.headers.get('content-length')) > limit) {
    controller.abort();
    throw new CloudResponseLimitError();
  }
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
  return text;
}
export const cloudConfigured = () => /^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(process.env.EXPO_PUBLIC_SEED_CLOUD_PUBLISHABLE_KEY ?? '');

async function readBoundedBytes(response: Awaited<ReturnType<typeof expoFetch>>, limit: number, controller: AbortController): Promise<Uint8Array> {
  if (Number(response.headers.get('content-length')) > limit) { controller.abort(); throw new CloudResponseLimitError(); }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Bounded cloud streaming is unavailable.');
  const parts: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      bytes += result.value.byteLength;
      if (bytes > limit) { controller.abort(); throw new CloudResponseLimitError(); }
      parts.push(result.value);
    }
  } finally { reader.releaseLock(); }
  const out = new Uint8Array(bytes);
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.byteLength; }
  return out;
}

async function readResponse(response: Awaited<ReturnType<typeof expoFetch>>, limit: number, controller: AbortController): Promise<string> {
  try { return await readBounded(response, limit, controller); }
  catch (error) {
    if (error instanceof CloudResponseLimitError) throw error;
    if (isCloudOfflineError(error)) throw new CloudOfflineError();
    throw error;
  }
}

async function readResponseBytes(response: Awaited<ReturnType<typeof expoFetch>>, limit: number, controller: AbortController): Promise<Uint8Array> {
  try { return await readBoundedBytes(response, limit, controller); }
  catch (error) {
    if (error instanceof CloudResponseLimitError) throw error;
    if (isCloudOfflineError(error)) throw new CloudOfflineError();
    throw error;
  }
}

/** This is the only sync HTTP transport. Credentials never enter URLs or error text. */
export async function cloudRequest(
  path: string, body: unknown, token: string | null, signal: AbortSignal, consent: boolean, custom?: CustomCloud, oauth = false,
  options: { owner?: string | null; method?: 'GET' | 'POST'; contentType?: string; rawBody?: BodyInit; accept?: string; responseLimit?: number; binary?: boolean } = {},
): Promise<unknown> {
  if (!custom && !cloudConfigured()) throw new Error('Seed Cloud is not configured in this build.');
  const url = `${custom?.origin ?? SEED_CLOUD_ORIGIN}${path}`;
  assertSeedCloudRequest(url, consent, custom, oauth, options.owner ?? null);
  if (signal.aborted) throw new Error('Cloud access stopped.');
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 15_000);
  try {
    const form = body instanceof URLSearchParams;
    const user = path === '/auth/v1/user';
    const profile = path === '/rest/v1/rpc/seed_report_app_usage' ? 'public' : 'pomelo';
    const method = options.method ?? (user ? 'GET' : 'POST');
    const raw = options.rawBody;
    let response: Awaited<ReturnType<typeof expoFetch>>;
    try {
      response = await expoFetch(url, {
        method, redirect: 'error', credentials: 'omit',
        signal: controller.signal,
        headers: {
          apikey: custom?.publishableKey ?? process.env.EXPO_PUBLIC_SEED_CLOUD_PUBLISHABLE_KEY!,
          ...(method !== 'GET' ? { 'Content-Type': options.contentType ?? (form ? 'application/x-www-form-urlencoded' : 'application/json') } : {}),
          'Cache-Control': 'no-store',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(options.accept ? { Accept: options.accept } : {}),
          ...(path.startsWith('/rest/') ? { 'Content-Profile': profile, 'Accept-Profile': profile } : {}),
        },
        body: method === 'GET' ? undefined : raw ?? (form ? body.toString() : JSON.stringify(body)),
      });
    } catch (error) {
      if (signal.aborted) throw new Error('Cloud access stopped.');
      if (isCloudOfflineError(error)) throw new CloudOfflineError();
      throw error;
    }
    // Read bounded error bodies too, so Account settings can show the server's
    // exact message (for example, a rejected note revision) without rewordings.
    if (!response.ok) {
      let detail: string | undefined;
      try { detail = errorDetail(await readResponse(response, 4096, controller)); }
      catch {
        if (signal.aborted) throw new Error('Cloud access stopped.');
        // Keep the bounded status-only error if the body is malformed or oversized.
      }
      if (detail && isCloudOfflineError(detail)) throw new CloudOfflineError();
      throw new CloudHttpError(response.status, detail);
    }
    if (response.redirected || (response.url && response.url !== url)) throw new Error('Cloud redirect rejected.');
    if (response.status === 204) return null;
    if (options.binary) return await readResponseBytes(response, options.responseLimit ?? 2_000_000, controller);
    const text = await readResponse(response, options.responseLimit ?? 2_000_000, controller);
    if (options.accept && options.accept !== 'application/json') return text;
    return text ? JSON.parse(text) as unknown : null;
  } finally {
    controller.abort();
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
