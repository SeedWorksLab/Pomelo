import { isRecord } from '../cloud/validation';

export interface ReleaseEntry { tag: string; notes: string; preview: boolean }
export interface ApkRelease { version: string; size: number; digest: string | null; assetName: string }
export const MAX_APK_BYTES = 100_000_000;
const stable = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;
const apkName = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.apk$/;

export function releaseEndpoint(latest = false) {
  return `https://api.github.com/repos/SeedWorksLab/Pomelo/releases${latest ? '/latest' : '?per_page=10'}`;
}

export function parseReleaseNotes(value: unknown): ReleaseEntry[] {
  if (!Array.isArray(value) || value.length > 10) throw new Error('Invalid release list.');
  return value.flatMap((entry: unknown) => isRecord(entry) && entry.draft === false && typeof entry.tag_name === 'string'
    && /^v?[0-9][A-Za-z0-9.+-]{0,62}$/.test(entry.tag_name)
    ? [{ tag: entry.tag_name, notes: typeof entry.body === 'string' ? entry.body.slice(0, 12_000) : '', preview: entry.prerelease === true }]
    : []);
}

export function findApkRelease(value: unknown, installed: string): ApkRelease | null {
  if (!isRecord(value) || value.draft !== false || value.prerelease !== false || typeof value.tag_name !== 'string') return null;
  const version = value.tag_name.slice(1);
  if (!value.tag_name.startsWith('v') || !stable.test(version) || !stable.test(installed) || !Array.isArray(value.assets)) return null;
  const current = installed.split('.').map(Number);
  const next = version.split('.').map(Number);
  const firstDifference = next.findIndex((part, i) => part !== current[i]);
  if (firstDifference < 0 || next[firstDifference] < current[firstDifference]) return null;
  const apks = value.assets.filter((asset: unknown): asset is { name: string } & Record<string, unknown> =>
    isRecord(asset) && typeof asset.name === 'string' && apkName.test(asset.name));
  if (apks.length !== 1) return null;
  const asset = apks[0];
  const path = `https://github.com/SeedWorksLab/Pomelo/releases/download/v${version}/${asset.name}`;
  if (asset.browser_download_url !== path || typeof asset.size !== 'number'
    || !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size >= MAX_APK_BYTES) return null;
  const digest = asset.digest;
  if (digest != null && (typeof digest !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(digest))) return null;
  return { version, size: asset.size, digest: typeof digest === 'string' ? digest.slice(7) : null, assetName: asset.name };
}
