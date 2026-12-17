import { getNoteGridLayout } from '../../src/services/note-grid';

it('keeps two equal card widths on phones, independent of note count', () => {
  expect(getNoteGridLayout(360, 8, 4)).toEqual({ columns: 2, cardWidth: 164, masonry: true });
  expect(getNoteGridLayout(400, 8, 4)).toEqual({ columns: 2, cardWidth: 184, masonry: true });
});

it('adds columns on wide screens instead of stretching previews', () => {
  for (const width of [512, 768, 1024, 1440, 2560]) {
    const { columns, cardWidth, masonry } = getNoteGridLayout(width, 8, 4);
    expect(columns).toBeGreaterThanOrEqual(2);
    expect(cardWidth).toBeLessThanOrEqual(240);
    expect(masonry).toBe(true);
    expect((cardWidth + 8) * columns + 16).toBeCloseTo(width);
  }
});

it('reflows when the container resizes and handles unmeasured containers', () => {
  expect(getNoteGridLayout(1024, 8, 4).columns).toBe(5);
  expect(getNoteGridLayout(360, 8, 4).columns).toBe(2);
  expect(getNoteGridLayout(0, 8, 4)).toEqual({ columns: 2, cardWidth: 0, masonry: true });
});

it('fills one full-width row in compact and super-compact modes', () => {
  const compact = { columns: 1, cardWidth: 336, masonry: false };
  expect(getNoteGridLayout(360, 8, 4, 'compact')).toEqual(compact);
  expect(getNoteGridLayout(360, 8, 4, 'super-compact')).toEqual(compact);
  expect(getNoteGridLayout(1024, 8, 4, 'compact')).toEqual({ columns: 1, cardWidth: 1000, masonry: false });
  expect(getNoteGridLayout(0, 8, 4, 'compact')).toEqual({ columns: 1, cardWidth: 0, masonry: false });
});
