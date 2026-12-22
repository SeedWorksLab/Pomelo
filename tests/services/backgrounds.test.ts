import { cloudImageBackground, isPortableBackground, localImageOptions, parseCloudImageBackground, sanitizeBackgroundForSync, withImageOpacity } from '../../src/theme/backgrounds';

describe('cloud background references', () => {
  it('parses and normalizes a bounded cloud image reference', () => {
    expect(parseCloudImageBackground('cloud-image:14:9A788C1E-361B-420C-95EC-23C3EA02BBF5.JPG')).toEqual({
      assetId: '9a788c1e-361b-420c-95ec-23c3ea02bbf5',
      ext: 'jpg',
      opacity: 0.14,
      value: 'cloud-image:14:9a788c1e-361b-420c-95ec-23c3ea02bbf5.jpg',
    });
  });

  it('rejects traversal, wrong extensions, and non-uuid names', () => {
    expect(parseCloudImageBackground('cloud-image:14:../evil.jpg')).toBeUndefined();
    expect(parseCloudImageBackground('cloud-image:14:9a788c1e-361b-420c-95ec-23c3ea02bbf5.exe')).toBeUndefined();
    expect(parseCloudImageBackground('cloud-image:101:9a788c1e-361b-420c-95ec-23c3ea02bbf5.jpg')).toBeUndefined();
  });

  it('treats cloud image refs as portable sync values but not local file leaks', () => {
    const ref = cloudImageBackground('9a788c1e-361b-420c-95ec-23c3ea02bbf5', 'png', 0.33);
    expect(isPortableBackground(ref)).toBe(true);
    expect(sanitizeBackgroundForSync(ref)).toBe('cloud-image:33:9a788c1e-361b-420c-95ec-23c3ea02bbf5.png');
    expect(sanitizeBackgroundForSync('file:///private/photo.jpg')).toBe('default');
  });

  it('changes opacity without turning cloud refs into local-image refs', () => {
    const ref = cloudImageBackground('9a788c1e-361b-420c-95ec-23c3ea02bbf5', 'webp', 0.14);
    expect(withImageOpacity(ref, 55)).toBe('cloud-image:55:9a788c1e-361b-420c-95ec-23c3ea02bbf5.webp');
    expect(localImageOptions(withImageOpacity(ref, 55), 'file:///cache/bg.webp')).toEqual({
      uri: 'file:///cache/bg.webp', opacity: 0.55, pending: false,
    });
  });
});
