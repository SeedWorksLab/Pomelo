import { EDITOR_TEXT_SCALE, editorTextStyle } from '../../src/services/editor-text-scale';

describe('editor text scale', () => {
  it('shrinks note text by 10%', () => {
    expect(EDITOR_TEXT_SCALE).toBe(0.9);
    expect(editorTextStyle({ fontSize: 20 })).toEqual({ fontSize: 18 });
  });

  it('uses the last font size in a style list, including formatting overrides', () => {
    expect(editorTextStyle([{ fontSize: 16, color: 'red' }, { fontSize: 28 }])).toEqual({ fontSize: 25.2 });
  });

  it('falls back to the default text size', () => {
    expect(editorTextStyle(undefined)).toEqual({ fontSize: 14.4 });
  });
});
