import { authorizationUrl, NATIVE_CALLBACK, readAuthorization, verifyOAuthClaims, WEB_CALLBACK } from '../../src/cloud/oauth-policy';
import { SEED_CLOUD_ORIGIN } from '../../src/cloud/network-policy';

const client = '928d18a6-39fa-4e21-a2ab-071d493a6729';
const owner = '9a788c1e-361b-420c-95ec-23c3ea02bbf5';
const state = 'a'.repeat(43), verifier = 'b'.repeat(43);
const now = 1_000_000;

it('uses only the official authorization host and an exact PKCE callback', () => {
  const url = new URL(authorizationUrl(client, WEB_CALLBACK, state, 'c'.repeat(43)));
  expect(url.origin).toBe(SEED_CLOUD_ORIGIN);
  expect(url.pathname).toBe('/auth/v1/oauth/authorize');
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(url.searchParams.get('redirect_uri')).toBe(WEB_CALLBACK);
  expect(() => authorizationUrl(client, 'https://other.invalid/', state, verifier)).toThrow();
});
it('rejects mismatched, repeated, expired, or wrong-origin callback parameters', () => {
  const valid = `${NATIVE_CALLBACK}?code=test-code&state=${state}`;
  const attempt = { state, verifier, createdAt: now };
  expect(readAuthorization(valid, NATIVE_CALLBACK, attempt, now)).toMatchObject({ code_verifier: verifier });
  for (const raw of [`${valid}&code=extra`, `${valid}#token`, valid.replace('pomelo://', 'other://'), valid.replace(state, verifier)]) {
    expect(() => readAuthorization(raw, NATIVE_CALLBACK, attempt, now)).toThrow();
  }
  expect(() => readAuthorization(valid, NATIVE_CALLBACK, attempt, now + 600_001)).toThrow();
});
it('verifies issuer, audience, binding and expiry after /user validation', () => {
  const claims = { iss: `${SEED_CLOUD_ORIGIN}/auth/v1`, aud: 'authenticated', role: 'authenticated', client_id: client, sub: owner, exp: 9999 };
  const encode = (value: object) => `header.${Buffer.from(JSON.stringify(value)).toString('base64url')}.signature`;
  expect(() => verifyOAuthClaims(encode(claims), client, owner, now)).not.toThrow();
  expect(() => verifyOAuthClaims(encode({ ...claims, client_id: owner }), client, owner, now)).toThrow();
  expect(() => verifyOAuthClaims(encode({ ...claims, exp: 0 }), client, owner, now)).toThrow();
});
