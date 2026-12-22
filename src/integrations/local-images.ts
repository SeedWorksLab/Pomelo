import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { cloudImageBackground, defaultImageOpacity } from '../theme/backgrounds';
import { localBackgroundFile, MAX_BACKGROUND_BYTES } from '../cloud/background-assets';

function randomId(): string {
  // Stable UUIDv4-shaped id for sync object naming; no network, no PII.
  const bytes = globalThis.crypto?.getRandomValues?.(new Uint8Array(16));
  const b = bytes ?? Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  const arr = Array.from(b);
  arr[6] = (arr[6] & 0x0f) | 0x40;
  arr[8] = (arr[8] & 0x3f) | 0x80;
  const hex = arr.map((n) => n.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function importBackground(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'], allowsEditing: true, quality: 0.8,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset || (asset.fileSize ?? 0) > MAX_BACKGROUND_BYTES || (asset.width * asset.height) > 40_000_000) {
    throw new Error('Choose an image smaller than 20 MB.');
  }
  const source = new File(asset.uri);
  if (source.size > MAX_BACKGROUND_BYTES) throw new Error('Choose an image smaller than 20 MB.');
  const id = randomId();
  const destination = localBackgroundFile({ assetId: id, ext: 'jpg' });
  source.copy(destination);
  // Store a stable syncable reference; file stays local and is uploaded only after explicit sync opt-in.
  return cloudImageBackground(id, 'jpg', defaultImageOpacity);
}
