import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const key = 'pomelo.seed-cloud.refresh';
const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
// Browser credentials are deliberately memory-only, not localStorage/SQLite.
export async function readRefreshToken(): Promise<string | null> {
  return Platform.OS === 'web' ? null : SecureStore.getItemAsync(key, options);
}
export async function storeRefreshToken(token: string): Promise<void> {
  if (Platform.OS !== 'web') await SecureStore.setItemAsync(key, token, options);
}
export async function removeRefreshToken(): Promise<void> {
  if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(key, options);
}
