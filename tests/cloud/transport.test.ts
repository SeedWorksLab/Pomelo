import { TextDecoder, TextEncoder } from 'node:util';
import { fetch as expoFetch } from 'expo/fetch';
import { cloudConfigured, cloudRequest, CloudHttpError, CloudOfflineError } from '../../src/cloud/transport';
import { SEED_CLOUD_ORIGIN } from '../../src/cloud/network-policy';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
const fetchMock = jest.mocked(expoFetch);
const path = '/rest/v1/rpc/pomelo_sync_pull';
function response(chunks: Uint8Array[], extra: Record<string, unknown> = {}) {
  return {
    ok: true, status: 200, url: `${SEED_CLOUD_ORIGIN}${path}`, redirected: false,
    headers: { get: () => null },
    body: { getReader: () => ({ read: async () => chunks.length
      ? { done: false, value: chunks.shift()! } : { done: true }, releaseLock: jest.fn() }) },
    ...extra,
  } as unknown as Awaited<ReturnType<typeof expoFetch>>;
}
beforeEach(() => {
  jest.useFakeTimers();
  Object.assign(globalThis, { TextDecoder, TextEncoder });
  fetchMock.mockReset();
  process.env.EXPO_PUBLIC_SEED_CLOUD_PUBLISHABLE_KEY = 'sb_publishable_abcdefghijklmnopqrstuvwxyz';
});
afterEach(() => { delete process.env.EXPO_PUBLIC_SEED_CLOUD_PUBLISHABLE_KEY; jest.useRealTimers(); });
const request = (consent = true, signal = new AbortController().signal) => cloudRequest(path, { p_cursor: 0 }, 'test-user-token', signal, consent);
it('never starts HTTP without consent or after cancellation', async () => {
  await expect(request(false)).rejects.toThrow('disabled');
  const controller = new AbortController();
  controller.abort();
  await expect(request(true, controller.signal)).rejects.toThrow('stopped');
  expect(fetchMock).not.toHaveBeenCalled();
});
it('rejects service/secret keys and an unconfigured build', async () => {
  for (const value of ['', 'sb_secret_abcdefghijklmnopqrstuvwxyz', 'eyJ.service.role', 'sb_publishable_REPLACE_ME']) {
    process.env.EXPO_PUBLIC_SEED_CLOUD_PUBLISHABLE_KEY = value;
    expect(cloudConfigured()).toBe(false);
    await expect(request()).rejects.toThrow('not configured');
  }
  expect(fetchMock).not.toHaveBeenCalled();
});
it('uses bounded streaming, fixed schema, no cookies, and no redirects', async () => {
  const encoded = new TextEncoder().encode('{"value":"🍊"}');
  fetchMock.mockResolvedValue(response([encoded.slice(0, 13), encoded.slice(13)]));
  expect(await request()).toEqual({ value: '🍊' });
  expect(fetchMock).toHaveBeenCalledWith(`${SEED_CLOUD_ORIGIN}${path}`, expect.objectContaining({
    method: 'POST', redirect: 'error', credentials: 'omit',
    headers: expect.objectContaining({ Authorization: 'Bearer test-user-token', 'Content-Profile': 'pomelo' }),
    body: '{"p_cursor":0}',
  }));
  expect(fetchMock.mock.calls[0][0]).not.toContain('test-user-token');
});
it('targets the public schema only for the shared Seed usage report', async () => {
  const usagePath = '/rest/v1/rpc/seed_report_app_usage';
  fetchMock.mockResolvedValue(response([], { url: `${SEED_CLOUD_ORIGIN}${usagePath}` }));
  await cloudRequest(usagePath, { p_app_slug: 'pomelo' }, 'test-user-token', new AbortController().signal, true);
  expect(fetchMock).toHaveBeenCalledWith(`${SEED_CLOUD_ORIGIN}${usagePath}`, expect.objectContaining({
    headers: expect.objectContaining({ 'Content-Profile': 'public', 'Accept-Profile': 'public' }),
  }));
});
it('aborts oversized responses even if content-length is absent or dishonest', async () => {
  fetchMock.mockResolvedValue(response([new Uint8Array(1_500_000), new Uint8Array(600_000)]));
  await expect(request()).rejects.toThrow('exceeds limit');
  expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
});
it('fails closed for redirects and non-streaming responses', async () => {
  fetchMock.mockResolvedValueOnce(response([], { redirected: true }));
  await expect(request()).rejects.toThrow('redirect');
  fetchMock.mockResolvedValueOnce(response([], { body: null }));
  await expect(request()).rejects.toThrow('streaming');
});
it('keeps the status-only message for an empty HTTP error response', async () => {
  fetchMock.mockResolvedValue(response([], { ok: false, status: 401 }));
  await expect(request()).rejects.toEqual(new CloudHttpError(401));
});

it('surfaces the exact bounded server message from an HTTP error', async () => {
  const encoded = new TextEncoder().encode(JSON.stringify({
    message: 'Invalid note or revision',
    details: 'secret payload details',
    hint: 'secret hint',
  }));
  fetchMock.mockResolvedValue(response([encoded], { ok: false, status: 400 }));
  const error = await request().catch((value: unknown) => value);
  expect(error).toBeInstanceOf(CloudHttpError);
  expect(error).toEqual(new CloudHttpError(400, 'Invalid note or revision'));
  expect((error as Error).message).not.toContain('secret');
});

it('wraps host resolution failures from either the fetch or the HTTP body', async () => {
  fetchMock.mockRejectedValueOnce(new Error('Failed to resolve host proxy.internal: Temporary failure in name resolution'));
  const fetchError = await request().catch((value: unknown) => value);
  expect(fetchError).toBeInstanceOf(CloudOfflineError);
  expect((fetchError as Error).message).not.toContain('proxy.internal');

  const encoded = new TextEncoder().encode(JSON.stringify({ message: '400: Failed to resolve host seed.example.test' }));
  fetchMock.mockResolvedValue(response([encoded], { ok: false, status: 400 }));
  const httpError = await request().catch((value: unknown) => value);
  expect(httpError).toBeInstanceOf(CloudOfflineError);
  expect((httpError as Error).message).not.toContain('seed.example.test');
});

it('ignores oversized or malformed HTTP error bodies', async () => {
  fetchMock.mockResolvedValueOnce(response([new Uint8Array(4097)], { ok: false, status: 400 }));
  await expect(request()).rejects.toEqual(new CloudHttpError(400));
  fetchMock.mockResolvedValueOnce(response([new TextEncoder().encode('not json')], { ok: false, status: 400 }));
  await expect(request()).rejects.toEqual(new CloudHttpError(400));
});
it('cancels requests after the bounded timeout', async () => {
  fetchMock.mockImplementation((_url, options) => new Promise((_resolve, reject) => {
    options?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
  }));
  const result = expect(request()).rejects.toThrow('aborted');
  await jest.advanceTimersByTimeAsync(15_000);
  await result;
});

it('uses only the selected host and custom key, without falling back to the Seed key', async () => {
  const origin = 'https://self-hosted.example.test';
  const publishableKey = 'sb_publishable_custom-key-for-transport-1234567890';
  fetchMock.mockResolvedValue(response([], { url: `${origin}${path}` }));
  await cloudRequest(path, { p_cursor: 0 }, 'custom-token', new AbortController().signal, true, { origin, publishableKey });
  expect(fetchMock).toHaveBeenCalledWith(`${origin}${path}`, expect.objectContaining({
    credentials: 'omit', redirect: 'error', headers: expect.objectContaining({ apikey: publishableKey, Authorization: 'Bearer custom-token' }),
  }));
  await expect(cloudRequest('//wrong.example.test', {}, null, new AbortController().signal, true, { origin, publishableKey })).rejects.toThrow();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('uploads bounded background image bytes only to the owner storage path', async () => {
  const owner = '928d18a6-39fa-4e21-a2ab-071d493a6729';
  const storage = `/storage/v1/object/pomelo-backgrounds/${owner}/9a788c1e-361b-420c-95ec-23c3ea02bbf5.jpg`;
  fetchMock.mockResolvedValue(response([], { url: `${SEED_CLOUD_ORIGIN}${storage}`, status: 200 }));
  const bytes = new Uint8Array([1, 2, 3, 4]);
  await cloudRequest(storage, null, 'test-user-token', new AbortController().signal, true, undefined, false,
    { owner, method: 'POST', rawBody: bytes as unknown as BodyInit, contentType: 'image/jpeg', responseLimit: 4096 });
  expect(fetchMock).toHaveBeenCalledWith(`${SEED_CLOUD_ORIGIN}${storage}`, expect.objectContaining({
    method: 'POST', redirect: 'error', credentials: 'omit',
    headers: expect.objectContaining({ Authorization: 'Bearer test-user-token', 'Content-Type': 'image/jpeg' }),
    body: bytes,
  }));
});

