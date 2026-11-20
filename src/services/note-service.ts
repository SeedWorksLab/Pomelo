import { NOTE_LIMITS, type NoteInput } from '../models/note';

export function validateNote(input: NoteInput): string | null {
  if (!input.title.trim() && !input.body.trim()) return 'Write something before saving.';
  if (input.title.length > NOTE_LIMITS.title) return `Titles can contain up to ${NOTE_LIMITS.title} characters.`;
  if (input.body.length > NOTE_LIMITS.body) return `Notes can contain up to ${NOTE_LIMITS.body} characters.`;
  return null;
}

export function escapeSearchQuery(query: string): string {
  return query.trim().replace(/[\\%_]/g, '\\$&');
}
