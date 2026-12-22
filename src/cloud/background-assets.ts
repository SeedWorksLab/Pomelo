import { File, Paths } from 'expo-file-system';
import { parseCloudImageBackground, type CloudBackgroundRef } from '../theme/backgrounds';

export const BACKGROUND_BUCKET = 'pomelo-backgrounds';
export const MAX_BACKGROUND_BYTES = 20 * 1024 * 1024;
export const ALLOWED_BACKGROUND_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;
export type BackgroundContentType = keyof typeof ALLOWED_BACKGROUND_TYPES;

export function extForContentType(type: string): CloudBackgroundRef['ext'] | null {
  return (ALLOWED_BACKGROUND_TYPES as Record<string, CloudBackgroundRef['ext'] | undefined>)[type] ?? null;
}

export function contentTypeForExt(ext: string): BackgroundContentType | null {
  const entry = Object.entries(ALLOWED_BACKGROUND_TYPES).find(([, value]) => value === ext.toLowerCase());
  return (entry?.[0] as BackgroundContentType | undefined) ?? null;
}

export function backgroundAssetObjectName(asset: Pick<CloudBackgroundRef, 'assetId' | 'ext'>): string {
  return `${asset.assetId}.${asset.ext}`;
}

export function backgroundAssetPath(owner: string, asset: Pick<CloudBackgroundRef, 'assetId' | 'ext'>): string {
  return `${owner}/${backgroundAssetObjectName(asset)}`;
}

export function localBackgroundFile(asset: Pick<CloudBackgroundRef, 'assetId' | 'ext'>): File {
  return new File(Paths.document, `pomelo-background-${asset.assetId}.${asset.ext}`);
}

export function parseBackgroundAssetRef(value: string): CloudBackgroundRef | undefined {
  return parseCloudImageBackground(value);
}

export function isBackgroundAssetCached(value: string): boolean {
  const asset = parseBackgroundAssetRef(value);
  return !!asset && localBackgroundFile(asset).exists;
}

export function localUriForBackgroundAsset(value: string): string | undefined {
  const asset = parseBackgroundAssetRef(value);
  if (!asset) return undefined;
  const file = localBackgroundFile(asset);
  return file.exists ? file.uri : undefined;
}

export function cacheBackgroundAssetFromUri(value: string, sourceUri: string): string | undefined {
  const asset = parseBackgroundAssetRef(value);
  if (!asset) return undefined;
  const destination = localBackgroundFile(asset);
  if (!destination.exists) new File(sourceUri).copy(destination);
  return destination.uri;
}

export async function readBackgroundAssetBytes(value: string): Promise<{ bytes: Uint8Array; contentType: BackgroundContentType; asset: CloudBackgroundRef } | null> {
  const asset = parseBackgroundAssetRef(value);
  if (!asset) return null;
  const file = localBackgroundFile(asset);
  if (!file.exists) return null;
  const contentType = contentTypeForExt(asset.ext);
  if (!contentType) return null;
  const bytes = await file.bytes();
  if (!bytes.byteLength || bytes.byteLength > MAX_BACKGROUND_BYTES) throw new Error('Background image is too large to sync.');
  return { bytes, contentType, asset };
}
