import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { pngBase64, type SeedProfile } from './profile-validation';
import { isRecord, UUID } from './validation';

const metaKey = 'pomelo.seed-cloud.profile';
const pictureName = 'seed-profile.png';
const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

interface CachedMeta {
  owner: string;
  username: string | null;
  hasPicture: boolean;
}

function parseMeta(value: unknown): CachedMeta | null {
  if (!isRecord(value) || typeof value.owner !== 'string' || !UUID.test(value.owner)
    || (value.username !== null && (typeof value.username !== 'string' || value.username.length > 200))
    || typeof value.hasPicture !== 'boolean') return null;
  return {
    owner: value.owner,
    username: typeof value.username === 'string' && value.username ? value.username : null,
    hasPicture: value.hasPicture,
  };
}

/** The profile picture is local app data, never a remote asset URL. */
export async function readCachedProfile(owner: string): Promise<SeedProfile | null> {
  if (Platform.OS === 'web') return null;
  const raw = await SecureStore.getItemAsync(metaKey, options);
  if (!raw) return null;
  const meta = parseMeta(JSON.parse(raw));
  if (!meta || meta.owner !== owner) return null;
  const file = new File(Paths.document, pictureName);
  return { username: meta.username, picture: meta.hasPicture && file.exists ? file.uri : null };
}

/** Returns the displayable profile (local picture URI where available). */
export async function storeCachedProfile(owner: string, profile: SeedProfile): Promise<SeedProfile> {
  if (Platform.OS === 'web') return profile;
  const file = new File(Paths.document, pictureName);
  if (profile.picture) {
    const data = pngBase64(profile.picture);
    if (!data) throw new Error('Invalid Seed profile picture.');
    file.write(data, { encoding: 'base64' });
  } else if (file.exists) {
    file.delete();
  }
  const meta: CachedMeta = { owner, username: profile.username, hasPicture: !!profile.picture };
  await SecureStore.setItemAsync(metaKey, JSON.stringify(meta), options);
  return { username: profile.username, picture: profile.picture ? file.uri : null };
}

export async function removeCachedProfile(): Promise<void> {
  if (Platform.OS === 'web') return;
  const file = new File(Paths.document, pictureName);
  if (file.exists) file.delete();
  await SecureStore.deleteItemAsync(metaKey, options);
}
