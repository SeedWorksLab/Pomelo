import { NOTE_LIMITS, type CanvasDoc, type CanvasPattern, type CanvasPoint, type CanvasShape, type CanvasShapeKind, type CanvasStroke, type CanvasTextBox, type NoteInput } from '../models/note';
import { isTextColor } from './text-format';
import { utf8ByteLength } from './text-bytes';

export const CANVAS_COLORS = ['#2F332B', '#5D7A43', '#B8624A', '#4D6E9A', '#8A5A3A', '#6A5A8A'] as const;
export const DEFAULT_CANVAS_COLOR = CANVAS_COLORS[0];
export const CANVAS_WIDTHS = [2, 4, 7, 12] as const;
export const DEFAULT_CANVAS_WIDTH = 4;
export const DEFAULT_TEXT_COLOR = '#2F332B';
export const DEFAULT_TEXT_SIZE = 22;
export const CANVAS_PATTERNS = ['plain', 'grid-small', 'grid-medium', 'grid-large', 'lined-small', 'lined-medium', 'lined-large', 'dotted-small', 'dotted-medium', 'dotted-large'] as const satisfies readonly CanvasPattern[];
export const DEFAULT_CANVAS_PATTERN: CanvasPattern = 'grid-medium';
export const CANVAS_SHAPE_KINDS = ['triangle', 'circle', 'square', 'pentagon'] as const satisfies readonly CanvasShapeKind[];
export const DEFAULT_CANVAS_SHAPE: CanvasShapeKind = 'square';

export function isCanvasPattern(value: unknown): value is CanvasPattern {
  return typeof value === 'string' && (CANVAS_PATTERNS as readonly string[]).includes(value);
}

export function isCanvasShapeKind(value: unknown): value is CanvasShapeKind {
  return typeof value === 'string' && (CANVAS_SHAPE_KINDS as readonly string[]).includes(value);
}

export function canvasPattern(doc: CanvasDoc): CanvasPattern {
  return isCanvasPattern(doc.pattern) ? doc.pattern : DEFAULT_CANVAS_PATTERN;
}

export function patternBaseSize(pattern: CanvasPattern): number {
  return pattern.endsWith('small') ? 16 : pattern.endsWith('large') ? 36 : 24;
}

export function emptyCanvas(): CanvasDoc {
  return { version: 1, strokes: [], texts: [] };
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 200;
}

export function parseCanvasDoc(value: unknown): CanvasDoc {
  if (value === '' || value === null || value === undefined) return emptyCanvas();
  let raw: unknown = value;
  if (typeof value === 'string') {
    if (!value) return emptyCanvas();
    try { raw = JSON.parse(value); } catch { throw new Error('Invalid canvas note.'); }
  }
  if (raw === null) return emptyCanvas();
  if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.strokes) || !Array.isArray(raw.texts)) {
    throw new Error('Invalid canvas note.');
  }
  if (raw.pattern !== undefined && !isCanvasPattern(raw.pattern)) {
    throw new Error('Invalid canvas background.');
  }
  if (raw.shapes !== undefined && !Array.isArray(raw.shapes)) throw new Error('Invalid canvas shape.');
  if (raw.strokes.length > NOTE_LIMITS.canvasStrokes) throw new Error('This drawing has too many strokes.');
  if (raw.texts.length > NOTE_LIMITS.canvasTexts) throw new Error('This drawing has too many text boxes.');
  if (Array.isArray(raw.shapes) && raw.shapes.length > NOTE_LIMITS.canvasShapes) throw new Error('This drawing has too many shapes.');
  let pointCount = 0;
  const strokes: CanvasStroke[] = raw.strokes.map((stroke) => {
    if (!isRecord(stroke) || !validId(stroke.id) || (stroke.tool !== 'pen' && stroke.tool !== 'marker')
      || typeof stroke.color !== 'string' || !isTextColor(stroke.color)
      || typeof stroke.width !== 'number' || !Number.isFinite(stroke.width) || stroke.width < 1 || stroke.width > 40
      || !Array.isArray(stroke.points) || stroke.points.length < 1 || stroke.points.length > 20_000) {
      throw new Error('Invalid canvas stroke.');
    }
    pointCount += stroke.points.length;
    const points: CanvasPoint[] = stroke.points.map((point) => {
      if (!isRecord(point) || typeof point.x !== 'number' || typeof point.y !== 'number' || typeof point.p !== 'number'
        || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.p)
        || Math.abs(point.x) > 1_000_000 || Math.abs(point.y) > 1_000_000) throw new Error('Invalid canvas stroke.');
      return { x: round(point.x), y: round(point.y), p: round(clamp(point.p, 0, 1)) };
    });
    return { id: stroke.id, tool: stroke.tool, color: stroke.color, width: round(stroke.width), points };
  });
  if (pointCount > NOTE_LIMITS.canvasPoints) throw new Error('This drawing is too detailed.');
  const texts: CanvasTextBox[] = raw.texts.map((box) => {
    if (!isRecord(box) || !validId(box.id) || typeof box.text !== 'string' || box.text.length > 2000
      || typeof box.x !== 'number' || typeof box.y !== 'number' || typeof box.width !== 'number'
      || !Number.isFinite(box.x) || !Number.isFinite(box.y) || !Number.isFinite(box.width)
      || Math.abs(box.x) > 1_000_000 || Math.abs(box.y) > 1_000_000 || box.width < 40 || box.width > 4000
      || typeof box.color !== 'string' || !isTextColor(box.color)
      || typeof box.fontSize !== 'number' || !Number.isFinite(box.fontSize) || box.fontSize < 10 || box.fontSize > 96) {
      throw new Error('Invalid canvas text box.');
    }
    return { id: box.id, x: round(box.x), y: round(box.y), width: round(box.width), text: box.text, color: box.color, fontSize: round(box.fontSize) };
  });
  const shapes: CanvasShape[] = Array.isArray(raw.shapes) ? raw.shapes.map((shape) => {
    if (!isRecord(shape) || !validId(shape.id) || !isCanvasShapeKind(shape.kind)
      || typeof shape.color !== 'string' || !isTextColor(shape.color)
      || typeof shape.x !== 'number' || typeof shape.y !== 'number'
      || typeof shape.width !== 'number' || typeof shape.height !== 'number'
      || typeof shape.strokeWidth !== 'number'
      || !Number.isFinite(shape.x) || !Number.isFinite(shape.y)
      || !Number.isFinite(shape.width) || !Number.isFinite(shape.height) || !Number.isFinite(shape.strokeWidth)
      || Math.abs(shape.x) > 1_000_000 || Math.abs(shape.y) > 1_000_000
      || shape.width < 1 || shape.width > 100_000 || shape.height < 1 || shape.height > 100_000
      || shape.strokeWidth < 1 || shape.strokeWidth > 40) {
      throw new Error('Invalid canvas shape.');
    }
    return { id: shape.id, kind: shape.kind, x: round(shape.x), y: round(shape.y), width: round(shape.width),
      height: round(shape.height), color: shape.color, strokeWidth: round(shape.strokeWidth) };
  }) : [];
  const doc: CanvasDoc = { version: 1 as const, strokes, texts };
  if (shapes.length > 0) doc.shapes = shapes;
  if (isCanvasPattern(raw.pattern)) doc.pattern = raw.pattern;
  if (utf8ByteLength(JSON.stringify(doc)) > NOTE_LIMITS.canvasBytes) throw new Error('This drawing is too large to save.');
  return doc;
}

export function canvasBody(doc: CanvasDoc): string {
  return doc.texts.map((box) => box.text.trim()).filter(Boolean).join('\n');
}

export function canvasPreview(doc: CanvasDoc, limit = NOTE_LIMITS.preview): string {
  const text = canvasBody(doc);
  if (text) return text.slice(0, limit);
  return doc.strokes.length > 0 || (doc.shapes?.length ?? 0) > 0 ? 'Drawing' : '';
}

export function hasCanvasContent(doc: CanvasDoc): boolean {
  return doc.strokes.length > 0 || (doc.shapes?.length ?? 0) > 0 || doc.texts.some((box) => box.text.trim().length > 0);
}

export function safeCanvasDoc(value: unknown): CanvasDoc {
  try { return parseCanvasDoc(value); } catch { return emptyCanvas(); }
}

export function normalizeCanvas(input: NoteInput): CanvasDoc {
  return parseCanvasDoc(input.canvas ?? emptyCanvas());
}

export function serializeCanvas(doc: CanvasDoc): string {
  const json = JSON.stringify(doc);
  if (utf8ByteLength(json) > NOTE_LIMITS.canvasBytes) throw new Error('This drawing is too large to save.');
  return json;
}

export function simplifyPoints(points: CanvasPoint[], epsilon = 1.2): CanvasPoint[] {
  if (points.length <= 2) return points;
  let max = 0;
  let index = 0;
  const end = points.length - 1;
  for (let i = 1; i < end; i++) {
    const d = perpendicular(points[i], points[0], points[end]);
    if (d > max) { max = d; index = i; }
  }
  if (max <= epsilon) return [points[0], points[end]];
  const left = simplifyPoints(points.slice(0, index + 1), epsilon);
  const right = simplifyPoints(points.slice(index), epsilon);
  return left.slice(0, -1).concat(right);
}

function perpendicular(point: CanvasPoint, start: CanvasPoint, end: CanvasPoint): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx === 0 && dy === 0) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy);
  const px = start.x + t * dx;
  const py = start.y + t * dy;
  return Math.hypot(point.x - px, point.y - py);
}

export function strokeBounds(stroke: CanvasStroke) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const point of stroke.points) {
    if (point.x < minX) minX = point.x;
    if (point.y < minY) minY = point.y;
    if (point.x > maxX) maxX = point.x;
    if (point.y > maxY) maxY = point.y;
  }
  const pad = stroke.width / 2 + 2;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export function hitStroke(stroke: CanvasStroke, x: number, y: number, radius: number): boolean {
  const b = strokeBounds(stroke);
  if (x < b.minX - radius || x > b.maxX + radius || y < b.minY - radius || y > b.maxY + radius) return false;
  const r = radius + stroke.width / 2;
  for (let i = 1; i < stroke.points.length; i++) {
    if (distanceToSegment(x, y, stroke.points[i - 1], stroke.points[i]) <= r) return true;
  }
  return stroke.points.some((point) => Math.hypot(point.x - x, point.y - y) <= r);
}

function distanceToSegment(x: number, y: number, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return Math.hypot(x - a.x, y - a.y);
  const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
}

export function shapePolygonPoints(kind: CanvasShapeKind, width: number, height: number): { x: number; y: number }[] {
  const cx = width / 2;
  const cy = height / 2;
  if (kind === 'square') return [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
  if (kind === 'triangle') return [{ x: cx, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
  if (kind === 'circle') return [];
  return Array.from({ length: 5 }, (_, index) => {
    const angle = -Math.PI / 2 + index * 2 * Math.PI / 5;
    return { x: cx + Math.cos(angle) * cx, y: cy + Math.sin(angle) * cy };
  });
}

export function hitShape(shape: CanvasShape, x: number, y: number, radius: number): boolean {
  const r = radius + shape.strokeWidth / 2;
  if (x < shape.x - r || x > shape.x + shape.width + r || y < shape.y - r || y > shape.y + shape.height + r) return false;
  if (shape.kind === 'circle') {
    const cx = shape.x + shape.width / 2;
    const cy = shape.y + shape.height / 2;
    const rx = shape.width / 2;
    const ry = shape.height / 2;
    const outer = ((x - cx) / (rx + r)) ** 2 + ((y - cy) / (ry + r)) ** 2 <= 1;
    if (!outer) return false;
    if (rx <= r || ry <= r) return true;
    return ((x - cx) / (rx - r)) ** 2 + ((y - cy) / (ry - r)) ** 2 >= 1;
  }
  const points = shapePolygonPoints(shape.kind, shape.width, shape.height)
    .map((point) => ({ x: point.x + shape.x, y: point.y + shape.y }));
  for (let index = 0; index < points.length; index++) {
    if (distanceToSegment(x, y, points[index], points[(index + 1) % points.length]) <= r) return true;
  }
  return false;
}

export function gridStep(scale: number, pattern: CanvasPattern = DEFAULT_CANVAS_PATTERN): number {
  const base = patternBaseSize(pattern);
  const raw = base * scale;
  if (raw >= 16) return raw;
  if (raw >= 8) return raw * 2;
  return raw * 4;
}

export function makeStrokeId(): string {
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function makeShapeId(): string {
  return `sh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
