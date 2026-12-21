import { parseSeedProfile, pngBase64, PNG_DATA_PREFIX } from '../../src/cloud/profile-validation';

it('accepts only bounded PNG data profiles', () => {
  const picture = `${PNG_DATA_PREFIX}iVBORw0KGgo=`;
  expect(parseSeedProfile({ username: 'Citrus', picture })).toEqual({ username: 'Citrus', picture });
  expect(pngBase64(picture)).toBe('iVBORw0KGgo=');
});

it('rejects remote asset URLs, oversized images, and malformed payloads', () => {
  expect(() => parseSeedProfile({ username: null, picture: 'https://example.test/avatar.png' })).toThrow('Invalid Seed profile.');
  expect(() => parseSeedProfile({ username: 'x'.repeat(201), picture: null })).toThrow('Invalid Seed profile.');
  expect(() => parseSeedProfile({ username: null, picture: PNG_DATA_PREFIX + 'x'.repeat(349_550) })).toThrow('Invalid Seed profile.');
  expect(() => parseSeedProfile({ username: null, picture: PNG_DATA_PREFIX + 'not base64!' })).toThrow('Invalid Seed profile.');
  expect(pngBase64('https://example.test/avatar.png')).toBeNull();
});
