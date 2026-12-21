import { isRecord } from './validation';

export const PNG_DATA_PREFIX = 'data:image/png;base64,';

export interface SeedProfile {
  username: string | null;
  picture: string | null;
}

/** Profile data comes from the Seed RPC; never trust it before caching or rendering. */
export function parseSeedProfile(value: unknown): SeedProfile {
  if (!isRecord(value)
    || (value.username !== null && (typeof value.username !== 'string' || value.username.length > 200))
    || (value.picture !== null && (typeof value.picture !== 'string' || value.picture.length > 349_550
      || !value.picture.startsWith(PNG_DATA_PREFIX)
      || !/^[A-Za-z0-9+/=]+$/.test(value.picture.slice(PNG_DATA_PREFIX.length))))) {
    throw new Error('Invalid Seed profile.');
  }
  return {
    username: typeof value.username === 'string' && value.username ? value.username : null,
    picture: typeof value.picture === 'string' ? value.picture : null,
  };
}

export function pngBase64(picture: string): string | null {
  if (!picture.startsWith(PNG_DATA_PREFIX)) return null;
  const data = picture.slice(PNG_DATA_PREFIX.length);
  return data && /^[A-Za-z0-9+/=]+$/.test(data) ? data : null;
}
