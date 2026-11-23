import { getNoteGridLayout } from '../../src/services/note-grid';

it('keeps two equal card widths on phones, independent of note count', () => {
  expect(getNoteGridLayout(360, 8, 4)).toEqual({ columns: 2, cardWidth: 164 });
  expect(getNoteGridLayout(400, 8, 4)).toEqual({ columns: 2, cardWidth: 184 });
});

it('adds columns on wide screens instead of stretching previews', () => {
  for (const width of [512, 768, 1024, 1440, 2560]) {
    const { columns, cardWidth } = getNoteGridLayout(width, 8, 4);
    expect(columns).toBeGreaterThanOrEqual(2);
    expect(cardWidth).toBeLessThanOrEqual(240);
    expect((cardWidth + 8) * columns + 16).toBeCloseTo(width);
  }
});

it('reflows when the container resizes and handles unmeasured containers', () => {
  expect(getNoteGridLayout(1024, 8, 4).columns).toBe(5);
  expect(getNoteGridLayout(360, 8, 4).columns).toBe(2);
  expect(getNoteGridLayout(0, 8, 4)).toEqual({ columns: 2, cardWidth: 0 });
});
