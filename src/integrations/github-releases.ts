import { fetch as expoFetch } from 'expo/fetch';
import { findApkRelease, parseReleaseNotes, releaseEndpoint, type ReleaseRepo } from '../services/release-policy';

async function readReleases(repo: ReleaseRepo, latest: boolean, signal: AbortSignal): Promise<unknown> {
  const url = releaseEndpoint(repo, latest);
  if (signal.aborted) throw new Error('Release request cancelled.');
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, 12_000);
  try {
    const response = await expoFetch(url, {
      method: 'GET', redirect: 'error', credentials: 'omit', signal: controller.signal,
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (response.redirected || (response.url && response.url !== url)) throw new Error('Unexpected release endpoint.');
    if (latest && response.status === 404) return null;
    if (!response.ok) throw new Error('Could not load releases.');
    const limit = 1_000_000;
    const reader = response.body?.getReader();
    if (!reader || Number(response.headers.get('content-length')) > limit) throw new Error('Release response unavailable or too large.');
    const decoder = new TextDecoder();
    let bytes = 0, text = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > limit) throw new Error('Release response too large.');
        text += decoder.decode(value, { stream: true });
      }
      return JSON.parse(text + decoder.decode()) as unknown;
    } finally { reader.releaseLock(); }
  } finally {
    abort();
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}

export async function fetchReleaseNotes(repo: ReleaseRepo, signal: AbortSignal) {
  return parseReleaseNotes(await readReleases(repo, false, signal));
}
export async function checkForApk(version: string, signal: AbortSignal) {
  return findApkRelease(await readReleases('Pomelo', true, signal), version);
}
