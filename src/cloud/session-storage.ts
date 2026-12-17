import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { parseCustomCloud, type CustomCloud } from './network-policy';
import { isRecord } from './validation';
import { HOSTED_ORIGIN } from './oauth-policy';

const key = 'pomelo.seed-cloud.refresh';
const customKey = 'pomelo.custom-cloud.session';
const oauthKey = 'pomelo.seed-oauth.refresh';
const oauthCacheKey = 'pomelo.seed-oauth.tab';
const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
// Browser OAuth refresh tokens are persisted in hosted-origin localStorage so a web session
// survives tab closes (like native SecureStore). Access-token cache stays session-only.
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
function hostedStorage() {
  return Platform.OS === 'web' && typeof window !== 'undefined' && window.location.origin === HOSTED_ORIGIN
    ? window.localStorage : null;
}
function hostedSessionStorage() {
  return Platform.OS === 'web' && typeof window !== 'undefined' && window.location.origin === HOSTED_ORIGIN
    ? window.sessionStorage : null;
}
export async function readOAuthRefresh(clientId: string): Promise<string | null> {
  const raw = Platform.OS === 'web' ? hostedStorage()?.getItem(oauthKey) : await SecureStore.getItemAsync(oauthKey, options);
  if (!raw?.startsWith(`${clientId}:`)) return null;
  const token = raw.slice(clientId.length + 1);
  return token && token.length <= 1800 && !/[\r\n]/.test(token) ? token : null;
}
export async function writeOAuthRefresh(clientId: string, token: string): Promise<void> {
  const value = `${clientId}:${token}`;
  if (Platform.OS === 'web') hostedStorage()?.setItem(oauthKey, value);
  else await SecureStore.setItemAsync(oauthKey, value, options);
}
export async function removeOAuthRefresh(): Promise<void> {
  if (Platform.OS === 'web') {
    const storage = hostedStorage();
    const session = hostedSessionStorage();
    storage?.removeItem(oauthKey);
    storage?.removeItem(oauthCacheKey);
    session?.removeItem(oauthKey);
    session?.removeItem(oauthCacheKey);
  }
  else await SecureStore.deleteItemAsync(oauthKey, options);
}
export function cacheOAuthAccess(clientId: string, value: { accessToken: string; owner: string; expiresAt: number }) {
  const { accessToken, owner, expiresAt } = value;
  try { hostedSessionStorage()?.setItem(oauthCacheKey, JSON.stringify({ clientId, accessToken, owner, expiresAt })); }
  catch { /* Cached startup is optional; the verified session is still usable. */ }
}
export function readOAuthAccess(clientId: string, owner: string) {
  const raw = hostedSessionStorage()?.getItem(oauthCacheKey);
  if (!raw) return null;
  const data: unknown = JSON.parse(raw);
  if (!isRecord(data) || data.clientId !== clientId || data.owner !== owner
    || typeof data.accessToken !== 'string' || typeof data.expiresAt !== 'number'
    || !Number.isFinite(data.expiresAt) || data.expiresAt <= Date.now() + 60_000
    || data.expiresAt > Date.now() + 86_400_000 || data.accessToken.length > 16_000 || /[\r\n]/.test(data.accessToken)) return null;
  return { accessToken: data.accessToken, expiresAt: data.expiresAt, owner };
}
