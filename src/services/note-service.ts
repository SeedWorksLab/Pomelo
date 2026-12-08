import { NOTE_LIMITS, type NoteInput } from '../models/note';

export function hasNoteContent(input: NoteInput): boolean {
  return !!input.title.trim() || (input.kind === 'checklist'
    ? !!input.items?.some((item) => item.text.trim()) : !!input.body.trim());
}

export function validateNote(input: NoteInput, allowEmpty = false): string | null {
  if (input.kind && !['text', 'checklist'].includes(input.kind)) return 'Invalid note type.';
  if (input.kind === 'checklist') {
    const items = input.items ?? [];
    if (items.length > 500) return 'Checklists can contain up to 500 items.';
    if (items.some((item) => !item.id || typeof item.text !== 'string' || item.text.length > 1000 || typeof item.done !== 'boolean')
      || new Set(items.map((item) => item.id)).size !== items.length) return 'Invalid checklist items.';
    if (noteBody(input).length > NOTE_LIMITS.body) return `Notes can contain up to ${NOTE_LIMITS.body} characters.`;
  }
  if (!allowEmpty && !hasNoteContent(input)) return 'Write something before saving.';
  if (input.title.length > NOTE_LIMITS.title) return `Titles can contain up to ${NOTE_LIMITS.title} characters.`;
  if (input.body.length > NOTE_LIMITS.body) return `Notes can contain up to ${NOTE_LIMITS.body} characters.`;
  return null;
}

export function noteBody(input: NoteInput): string {
  return input.kind === 'checklist'
    ? (input.items ?? []).map((item) => `${item.done ? '☑' : '☐'} ${item.text}`).join('\n')
    : input.body;
}

export function escapeSearchQuery(query: string): string {
  return query.trim().replace(/[\\%_]/g, '\\$&');
}
