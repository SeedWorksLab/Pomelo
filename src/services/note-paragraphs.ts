import type { NoteFormats, TextFormat } from '../models/note';

export const paragraphKey = (index: number) => `paragraph:${index}`;
export const paragraphFormat = (formats: NoteFormats, index: number): TextFormat | undefined =>
  formats[paragraphKey(index)] ?? formats.body;

/** Rebase paragraph styles when a newline is inserted, pasted or removed. */
export function spliceParagraphs(formats: NoteFormats, index: number, removed: number, inserted: number): NoteFormats {
  const updated: NoteFormats = {};
  const format = paragraphFormat(formats, index);
  for (const [key, value] of Object.entries(formats)) {
    const match = /^paragraph:(\d+)$/.exec(key);
    if (!match) { updated[key] = value; continue; }
    const at = Number(match[1]);
    if (at < index) updated[key] = value;
    else if (at >= index + removed) updated[paragraphKey(at + inserted - removed)] = value;
  }
  if (format && Object.hasOwn(formats, paragraphKey(index))) {
    for (let at = index; at < index + inserted; at++) updated[paragraphKey(at)] = format;
  }
  return updated;
}
