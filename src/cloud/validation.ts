import type { SyncNote, RemoteNote } from './sync-model';
import { noteBody } from '../services/note-service';
import { parseSharedStyle } from './shared-style';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const timestamp = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 32
  && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(value)
  && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString().slice(0, 19) === value.slice(0, 19);
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function parseSyncNote(value: unknown): SyncNote {
  if (!isRecord(value) || typeof value.uuid !== 'string' || !UUID.test(value.uuid)
    || typeof value.title !== 'string' || value.title.length > 200
    || typeof value.body !== 'string' || value.body.length > 100_000
    || typeof value.pinned !== 'boolean' || typeof value.archived !== 'boolean'
    || !timestamp(value.createdAt) || !timestamp(value.updatedAt)
    || (value.deletedAt !== null && !timestamp(value.deletedAt))
    || !['text', 'checklist'].includes(String(value.kind))
    || !['default', 'peach', 'mint', 'lavender', 'lemon', 'pomelo', 'citrus'].includes(String(value.background))
    || typeof value.position !== 'number' || !Number.isFinite(value.position) || Math.abs(value.position) > 1e300
    || !Array.isArray(value.items) || value.items.length > 500) throw new Error('Invalid cloud note.');
  const ids = new Set<string>();
  const items = value.items.map((item: unknown) => {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id || item.id.length > 200
      || typeof item.text !== 'string' || item.text.length > 1000 || typeof item.done !== 'boolean'
      || ids.has(item.id)) throw new Error('Invalid cloud checklist.');
    ids.add(item.id);
    return { id: item.id, text: item.text, done: item.done };
  });
  const note: SyncNote = {
    uuid: value.uuid, title: value.title, body: value.body, pinned: value.pinned, archived: value.archived,
    createdAt: value.createdAt, updatedAt: value.updatedAt, deletedAt: value.deletedAt,
    kind: value.kind as SyncNote['kind'], background: value.background as string, position: value.position, items,
  };
  if (value.sharedStyle !== undefined) note.sharedStyle = parseSharedStyle(value.sharedStyle);
  if (note.kind === 'checklist' && (note.body !== noteBody(note) || note.body.length > 100_000)) {
    throw new Error('Invalid cloud checklist body.');
  }
  return note;
}

export function parseRemoteNote(value: unknown): RemoteNote {
  if (!isRecord(value) || !Number.isSafeInteger(value.revision) || Number(value.revision) < 1) {
    throw new Error('Invalid cloud revision.');
  }
  return { revision: Number(value.revision), note: parseSyncNote(value.note) };
}
