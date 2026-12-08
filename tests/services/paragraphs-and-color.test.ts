import { paragraphFormat, spliceParagraphs } from '../../src/services/note-paragraphs';
import { prefersLightInk, rgbAt, wheelPosition } from '../../src/services/color-picker';

it('keeps old note formatting and rebases individual styles on split and merge', () => {
  const old = { body: { italic: true }, 'paragraph:1': { bold: true }, 'paragraph:2': { underline: true } };
  expect(paragraphFormat(old, 0)).toEqual({ italic: true });
  const split = spliceParagraphs(old, 1, 1, 2);
  expect(paragraphFormat(split, 1)).toEqual({ bold: true });
  expect(paragraphFormat(split, 2)).toEqual({ bold: true });
  expect(paragraphFormat(split, 3)).toEqual({ underline: true });
  expect(spliceParagraphs(split, 1, 2, 1)).toEqual(old);
});

it('maps the wheel center and edges to RGB and chooses ink for dark and light fills', () => {
  const edge = wheelPosition(120, 60, 120);
  expect(rgbAt(edge.hue, edge.saturation, 1)).toBe('#ff0000');
  const center = wheelPosition(60, 60, 120);
  expect(rgbAt(center.hue, center.saturation, 0.5)).toBe('#808080');
  expect(prefersLightInk('#000000')).toBe(true);
  expect(prefersLightInk('#ffffff')).toBe(false);
});
