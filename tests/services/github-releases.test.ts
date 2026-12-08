import { TextDecoder, TextEncoder } from 'node:util';
import { fetch as expoFetch } from 'expo/fetch';
import { fetchReleaseNotes } from '../../src/integrations/github-releases';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
const fetchMock = jest.mocked(expoFetch);
const signal = new AbortController().signal;
const url = 'https://api.github.com/repos/SeedWorksLab/Grape/releases?per_page=10';
const response = (bytes: Uint8Array, redirected = false) => ({
  ok: true, url, redirected, headers: { get: () => null },
  body: { getReader: () => ({ read: jest.fn().mockResolvedValueOnce({ done: false, value: bytes }).mockResolvedValueOnce({ done: true }),
    releaseLock: jest.fn() }) },
}) as unknown as Awaited<ReturnType<typeof expoFetch>>;
beforeEach(() => {
  fetchMock.mockReset();
  Object.assign(globalThis, { TextDecoder, TextEncoder });
});

it('reads the public Grape feed without sending session data or following a redirect', async () => {
  fetchMock.mockResolvedValue(response(new TextEncoder().encode('[{"tag_name":"v1.0.0","draft":false,"body":"Hello"}]')));
  expect(await fetchReleaseNotes('Grape', signal)).toEqual([{ tag: 'v1.0.0', notes: 'Hello', preview: false }]);
  expect(fetchMock).toHaveBeenCalledWith(url, expect.objectContaining({
    credentials: 'omit', redirect: 'error', headers: { Accept: 'application/vnd.github+json' },
  }));
  fetchMock.mockResolvedValue(response(new Uint8Array(), true));
  await expect(fetchReleaseNotes('Grape', signal)).rejects.toThrow('Unexpected release endpoint');
});

it('rejects an oversized response and cancels streaming', async () => {
  fetchMock.mockResolvedValue(response(new Uint8Array(1_000_001)));
  await expect(fetchReleaseNotes('Grape', signal)).rejects.toThrow('too large');
  expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
});
