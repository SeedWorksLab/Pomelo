import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

export async function importBackground(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'], allowsEditing: true, quality: 0.8,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset || (asset.fileSize ?? 0) > 20 * 1024 * 1024 || (asset.width * asset.height) > 40_000_000) {
    throw new Error('Choose an image smaller than 20 MB.');
  }
  const source = new File(asset.uri);
  if (source.size > 20 * 1024 * 1024) throw new Error('Choose an image smaller than 20 MB.');
  const destination = new File(Paths.document, `background-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`);
  source.copy(destination);
  return destination.uri;
}
