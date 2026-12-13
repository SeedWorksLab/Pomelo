import { utf8ByteLength } from '../../src/services/text-bytes';

it('counts ASCII, accented and astral UTF-8 bytes', () => {
  expect(utf8ByteLength('')).toBe(0);
  expect(utf8ByteLength('Pomelo')).toBe(6);
  expect(utf8ByteLength('Grüße')).toBe(7);
  expect(utf8ByteLength('notebook 📔')).toBe(13);
});
