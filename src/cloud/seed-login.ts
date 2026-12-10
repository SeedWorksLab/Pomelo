import { getRandomBytesAsync, digestStringAsync, CryptoDigestAlgorithm, CryptoEncoding } from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { authorizationUrl, HOSTED_ORIGIN, NATIVE_CALLBACK, oauthClientId, readAuthorization, WEB_CALLBACK } from './oauth-policy';

const pending = 'pomelo.oauth.transaction';
const base64url = (value: string) => value.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const random = async () => base64url(btoa(String.fromCharCode(...await getRandomBytesAsync(32))));
export const hostedWeb = () => Platform.OS === 'web' && typeof window !== 'undefined' && window.location.origin === HOSTED_ORIGIN;

export async function beginSeedLogin() {
  const id = oauthClientId();
  if (!id) throw new Error('Seed sign-in is not configured in this build.');
  if (Platform.OS === 'web' && (!hostedWeb() || window.top !== window.self)) throw new Error('Use Pomelo’s official website to sign in.');
  const [verifier, state] = await Promise.all([random(), random()]);
  const challenge = base64url(await digestStringAsync(CryptoDigestAlgorithm.SHA256, verifier, { encoding: CryptoEncoding.BASE64 }));
  const attempt = { verifier, state, createdAt: Date.now() };
  if (Platform.OS === 'web') {
    window.sessionStorage.setItem(pending, JSON.stringify(attempt));
    window.location.assign(authorizationUrl(id, WEB_CALLBACK, state, challenge));
    return null;
  }
  const result = await WebBrowser.openAuthSessionAsync(authorizationUrl(id, NATIVE_CALLBACK, state, challenge), NATIVE_CALLBACK);
  return result.type === 'success' ? readAuthorization(result.url, NATIVE_CALLBACK, attempt) : null;
}

export function consumeHostedLogin() {
  if (!hostedWeb() || window.top !== window.self || window.location.pathname !== '/auth/callback/') return null;
  const url = window.location.href;
  window.history.replaceState(null, '', '/auth/callback/');
  const transaction = window.sessionStorage.getItem(pending);
  window.sessionStorage.removeItem(pending);
  return readAuthorization(url, WEB_CALLBACK, JSON.parse(transaction ?? 'null') as unknown);
}
