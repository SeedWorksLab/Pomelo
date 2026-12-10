import { SEED_CLOUD_ORIGIN } from './network-policy';
import { isRecord, UUID } from './validation';

export const HOSTED_ORIGIN = 'https://pomelo.seedworkslab.de';
export const WEB_CALLBACK = `${HOSTED_ORIGIN}/auth/callback/`;
export const NATIVE_CALLBACK = 'pomelo://auth/callback';
export const CENTRAL_ACCOUNT = 'https://seedworkslab.de/account.html';
export const oauthClientId = () => {
  const id = process.env.EXPO_PUBLIC_POMELO_OAUTH_CLIENT_ID ?? '';
  return UUID.test(id) ? id : null;
};
export interface OAuthAttempt { state: string; verifier: string; createdAt: number }
const verifierPattern = /^[A-Za-z0-9_-]{43}$/;
const failure = () => new Error('Seed sign-in could not be verified. Start sign-in again.');

export function authorizationUrl(clientId: string, callback: string, state: string, challenge: string) {
  if (!UUID.test(clientId) || ![WEB_CALLBACK, NATIVE_CALLBACK].includes(callback)
    || !verifierPattern.test(state) || !verifierPattern.test(challenge)) throw failure();
  const params = new URLSearchParams({ client_id: clientId, redirect_uri: callback, response_type: 'code',
    state, code_challenge: challenge, code_challenge_method: 'S256', scope: 'email' });
  return `${SEED_CLOUD_ORIGIN}/auth/v1/oauth/authorize?${params}`;
}

export function readAuthorization(raw: string, callback: string, attempt: unknown, now = Date.now()) {
  const url = new URL(raw);
  if (![WEB_CALLBACK, NATIVE_CALLBACK].includes(callback) || !raw.startsWith(`${callback}?`)
    || url.hash || url.username || url.password || !isRecord(attempt)
    || typeof attempt.state !== 'string' || !verifierPattern.test(attempt.state)
    || typeof attempt.verifier !== 'string' || !verifierPattern.test(attempt.verifier)
    || typeof attempt.createdAt !== 'number' || !Number.isFinite(attempt.createdAt)
    || now - attempt.createdAt < 0 || now - attempt.createdAt > 600_000) throw failure();
  const code = url.searchParams.get('code');
  if (url.searchParams.getAll('code').length !== 1 || url.searchParams.getAll('state').length !== 1
    || url.searchParams.has('error') || url.searchParams.get('state') !== attempt.state
    || !code || !/^[A-Za-z0-9._~-]{1,4096}$/.test(code)) throw failure();
  return { grant_type: 'authorization_code', code, code_verifier: attempt.verifier, redirect_uri: callback };
}

export function verifyOAuthClaims(token: string, clientId: string, owner: string, now = Date.now()) {
  const part = token.split('.')[1];
  if (!part || !/^[A-Za-z0-9_-]+$/.test(part)) throw failure();
  const claims: unknown = JSON.parse(atob(part.replaceAll('-', '+').replaceAll('_', '/')));
  if (!isRecord(claims) || claims.iss !== `${SEED_CLOUD_ORIGIN}/auth/v1` || claims.aud !== 'authenticated'
    || claims.client_id !== clientId || claims.role !== 'authenticated' || claims.sub !== owner
    || typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) || claims.exp * 1000 <= now) throw failure();
}
