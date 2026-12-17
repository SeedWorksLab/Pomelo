import {
  NOTE_DISPLAY_MODES, type NoteDisplayMode, type NoteDisplayModes, type NoteViewKey,
} from '../models/note';

const BUILT_IN_VIEWS = ['notes', 'archive', 'trash'] as const;
const ID_PREFIXES = ['label:', 'project:', 'notebook:'] as const;

export function isNoteDisplayMode(value: unknown): value is NoteDisplayMode {
  return typeof value === 'string' && (NOTE_DISPLAY_MODES as readonly string[]).includes(value);
}

export function nextNoteDisplayMode(mode: NoteDisplayMode): NoteDisplayMode {
  const index = NOTE_DISPLAY_MODES.indexOf(mode);
  return NOTE_DISPLAY_MODES[(index + 1) % NOTE_DISPLAY_MODES.length];
}

export function isNoteViewKey(value: unknown): value is NoteViewKey {
  if (typeof value !== 'string') return false;
  if ((BUILT_IN_VIEWS as readonly string[]).includes(value)) return true;
  return ID_PREFIXES.some((prefix) => value.startsWith(prefix) && value.length > prefix.length);
}

export function getNoteDisplayMode(
  modes: Readonly<NoteDisplayModes>, viewKey: NoteViewKey,
): NoteDisplayMode {
  const saved = modes[viewKey];
  return isNoteDisplayMode(saved) ? saved : 'comfortable';
}
