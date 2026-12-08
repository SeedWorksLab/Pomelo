import { isRecord } from '../cloud/validation';

export type ReleaseRepo = 'Pomelo' | 'Grape';
export interface ReleaseEntry { tag: string; notes: string; preview: boolean }
export interface ApkRelease { version: string; size: number; digest: string | null }
export const MAX_APK_BYTES = 100_000_000;
const stable = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;

export function releaseEndpoint(repo: ReleaseRepo, latest = false) {
  if (repo !== 'Pomelo' && repo !== 'Grape') throw new Error('Unsupported release repository.');
  if (latest && repo !== 'Pomelo') throw new Error('Only Pomelo can provide updates.');
  return `https://api.github.com/repos/SeedWorksLab/${repo}/releases${latest ? '/latest' : '?per_page=10'}`;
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
  const path = `https://github.com/SeedWorksLab/Pomelo/releases/download/v${version}/pomelo-${version}.apk`;
  const matches = value.assets.filter((asset: unknown) => isRecord(asset) && asset.name === `pomelo-${version}.apk`);
  const asset: unknown = matches.length === 1 ? matches[0] : null;
  if (!isRecord(asset) || asset.browser_download_url !== path || typeof asset.size !== 'number'
    || !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size >= MAX_APK_BYTES) return null;
  const digest = asset.digest;
  if (digest != null && (typeof digest !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(digest))) return null;
  return { version, size: asset.size, digest: typeof digest === 'string' ? digest.slice(7) : null };
}
