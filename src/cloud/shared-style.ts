import type { NoteInput, NoteFormats } from '../models/note';
import { isTextColor } from '../services/text-format';

export interface SharedStyle { formats: NoteFormats; color: string | null; indentation: string[] }
/** Checklist indentation travels on every synced note; appearance stays shared-only. */
export function hasSharedAppearance(style: SharedStyle | undefined): style is SharedStyle {
  return !!style && (style.color !== null || Object.keys(style.formats).length > 0);
}
const formatKey = /^(title|body|paragraph:\d{1,6}|item:[A-Za-z0-9._:-]{1,200})$/;
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
export function parseSharedStyle(value: unknown): SharedStyle {
  if (!isObject(value) || !isObject(value.formats) || !Array.isArray(value.indentation)
    || value.indentation.length > 500 || (value.color !== null && (typeof value.color !== 'string' || !isTextColor(value.color)))) {
    throw new Error('Invalid shared note styling.');
  }
  const entries = Object.entries(value.formats).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  if (entries.length > 500) throw new Error('This note has too many styled fields to share.');
  const formats: NoteFormats = {};
  for (const [field, format] of entries) {
    if (!formatKey.test(field) || !isObject(format)) throw new Error('Invalid shared text style.');
    const { heading, color, bold, italic, underline } = format;
    if ((heading !== undefined && heading !== 1 && heading !== 2)
      || (color !== undefined && (typeof color !== 'string' || !isTextColor(color)))
      || [bold, italic, underline].some((flag) => flag !== undefined && typeof flag !== 'boolean')) throw new Error('Invalid shared text style.');
    formats[field] = { ...(heading === 1 || heading === 2 ? { heading } : {}),
      ...(typeof color === 'string' ? { color } : {}), ...(bold === true ? { bold } : {}),
      ...(italic === true ? { italic } : {}), ...(underline === true ? { underline } : {}) };
  }
  const indentation = value.indentation.map((id: unknown) => {
    if (typeof id !== 'string' || id.length > 200 || !id) throw new Error('Invalid shared checklist style.');
    return id;
  });
  const result = { formats, color: value.color, indentation: [...new Set(indentation)].sort() };
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > 120_000) throw new Error('Shared note styling is too large.');
  return result;
}
export function buildSharedStyle(input: Partial<NoteInput>): SharedStyle {
  const color = input.background && isTextColor(input.background) ? input.background : null;
  return parseSharedStyle({
    formats: Object.fromEntries(Object.entries(input.formats ?? {}).map(([key, value]) => [key,
      Object.fromEntries(Object.entries(value).filter(([, property]) => property !== undefined))])),
    color,
    indentation: input.items?.filter((item) => item.indented).map((item) => item.id) ?? [],
  });
}
