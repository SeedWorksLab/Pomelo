import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { parseCustomCloud, type CustomCloud } from './network-policy';
import { isRecord } from './validation';

const key = 'pomelo.seed-cloud.refresh';
const customKey = 'pomelo.custom-cloud.session';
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
export async function readCustomSession(): Promise<(CustomCloud & { refreshToken: string }) | null> {
  if (Platform.OS === 'web') return null;
  const value = await SecureStore.getItemAsync(customKey, options);
  if (!value) return null;
  const data: unknown = JSON.parse(value);
  if (!isRecord(data) || typeof data.origin !== 'string' || typeof data.publishableKey !== 'string'
    || typeof data.refreshToken !== 'string' || !data.refreshToken || data.refreshToken.length > 1800) return null;
  return { ...parseCustomCloud(data.origin, data.publishableKey), refreshToken: data.refreshToken };
}
export async function storeCustomSession(config: CustomCloud, refreshToken: string): Promise<void> {
  if (Platform.OS !== 'web') await SecureStore.setItemAsync(customKey, JSON.stringify({ ...config, refreshToken }), options);
}
export async function removeCustomSession(): Promise<void> {
  if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(customKey, options);
}
