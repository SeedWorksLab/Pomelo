import { findApkRelease, MAX_APK_BYTES, parseReleaseNotes, releaseEndpoint } from '../../src/services/release-policy';

const digest = 'a'.repeat(64);
const apk = {
  name: 'pomelo-0.2.10.apk', size: 12_000, digest: `sha256:${digest}`,
  browser_download_url: 'https://github.com/SeedWorksLab/Pomelo/releases/download/v0.2.10/pomelo-0.2.10.apk',
};
const release = { tag_name: 'v0.2.10', prerelease: false, draft: false, assets: [apk] };

it('offers only the public Pomelo release feed', () => {
  expect(releaseEndpoint()).toBe('https://api.github.com/repos/SeedWorksLab/Pomelo/releases?per_page=10');
  expect(releaseEndpoint(true)).toBe('https://api.github.com/repos/SeedWorksLab/Pomelo/releases/latest');
  expect(parseReleaseNotes([{ draft: true, tag_name: 'v1.0.0' },
    { draft: false, tag_name: 'v0.2.10', prerelease: false, body: '<img src="https://example.test/a">' }]))
    .toEqual([{ tag: 'v0.2.10', notes: '<img src="https://example.test/a">', preview: false }]);
});

it('accepts a single newer stable official APK and rejects unsafe alternatives', () => {
  expect(findApkRelease(release, '0.2.9'))
    .toEqual({ version: '0.2.10', size: apk.size, digest, assetName: apk.name });
  const generic = { ...apk, name: 'app-release.apk',
    browser_download_url: 'https://github.com/SeedWorksLab/Pomelo/releases/download/v0.2.10/app-release.apk' };
  expect(findApkRelease({ ...release, assets: [generic] }, '0.2.9'))
    .toEqual({ version: '0.2.10', size: apk.size, digest, assetName: 'app-release.apk' });
  expect(findApkRelease(release, '0.2.10')).toBeNull();
  expect(findApkRelease(release, '1.0.0')).toBeNull();
  expect(findApkRelease({ ...release, prerelease: true }, '0.2.9')).toBeNull();
  expect(findApkRelease({ ...release, assets: [apk, apk] }, '0.2.9')).toBeNull();
  expect(findApkRelease({ ...release, assets: [apk, generic] }, '0.2.9')).toBeNull();
  for (const bad of [{ browser_download_url: apk.browser_download_url.replace('/Pomelo/', '/Other/') },
    { browser_download_url: `${apk.browser_download_url}?extra=true` }, { name: '../pomelo.apk' },
    { size: MAX_APK_BYTES }, { digest: 'bad' }]) {
    expect(findApkRelease({ ...release, assets: [{ ...apk, ...bad }] }, '0.2.9')).toBeNull();
  }
});
