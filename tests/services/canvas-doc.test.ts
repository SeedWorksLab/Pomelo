import { canvasBody, emptyCanvas, hasCanvasContent, parseCanvasDoc, serializeCanvas, simplifyPoints } from '../../src/services/canvas-doc';

describe('canvas doc', () => {
  it('round-trips a bounded canvas document', () => {
    const doc = {
      version: 1 as const,
      strokes: [{ id: 's1', tool: 'pen' as const, color: '#2F332B', width: 4, points: [{ x: 0, y: 0, p: 0.5 }, { x: 10, y: 0, p: 0.5 }] }],
      texts: [{ id: 't1', x: 5, y: 5, width: 200, text: 'Hello', color: '#2F332B', fontSize: 22 }],
      pattern: 'dotted-large' as const,
    };
    expect(parseCanvasDoc(serializeCanvas(doc))).toEqual(doc);
    expect(canvasBody(doc)).toBe('Hello');
    expect(hasCanvasContent(doc)).toBe(true);
  });

  it('accepts background patterns and rejects invalid values', () => {
    const oldDoc = { version: 1 as const, strokes: [], texts: [] };
    expect(parseCanvasDoc(oldDoc)).toEqual(oldDoc);
    expect(() => parseCanvasDoc({ ...oldDoc, pattern: 'checkered-ultra' })).toThrow('Invalid canvas background.');
    for (const pattern of ['plain', 'grid-small', 'grid-medium', 'grid-large', 'lined-small', 'lined-medium', 'lined-large', 'dotted-small', 'dotted-medium', 'dotted-large']) {
      expect(parseCanvasDoc({ ...oldDoc, pattern })).toEqual({ ...oldDoc, pattern });
    }
  });

  it('accepts shapes and rejects invalid shape values', () => {
    const doc = {
      version: 1 as const,
      strokes: [],
      texts: [],
      shapes: [{ id: 'sh1', kind: 'pentagon' as const, x: 10, y: 20, width: 100, height: 80, color: '#2F332B', strokeWidth: 4 }],
    };
    expect(parseCanvasDoc(doc)).toEqual(doc);
    expect(() => parseCanvasDoc({ ...doc, shapes: [{ ...doc.shapes[0], kind: 'hexagon' }] })).toThrow('Invalid canvas shape.');
  });

  it('rejects invalid canvas payloads', () => {
    expect(() => parseCanvasDoc({ version: 1, strokes: [{}], texts: [] })).toThrow('Invalid canvas stroke.');
  });

  it('simplifies near-collinear points', () => {
    const points = [{ x: 0, y: 0, p: 0.5 }, { x: 1, y: 0.1, p: 0.5 }, { x: 2, y: 0, p: 0.5 }];
    expect(simplifyPoints(points, 0.2).length).toBe(2);
  });

  it('treats empty as no content', () => {
    expect(hasCanvasContent(emptyCanvas())).toBe(false);
  });
});
