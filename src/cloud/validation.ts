import type { SyncNote, RemoteNote } from './sync-model';
import { noteBody } from '../services/note-service';
import { parseSharedStyle } from './shared-style';
import { parseCanvasDoc, serializeCanvas } from '../services/canvas-doc';
import { isPortableBackground, parseCloudImageBackground } from '../theme/backgrounds';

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
    || !['text', 'checklist', 'canvas'].includes(String(value.kind))
    || !isPortableBackground(String(value.background))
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
  const workspace = value.workspace === undefined ? undefined : value.workspace;
  if (workspace !== undefined && workspace !== 'personal' && workspace !== 'work') throw new Error('Invalid cloud note.');
  const projectPhaseId = value.projectPhaseId === undefined ? undefined : value.projectPhaseId;
  if (projectPhaseId !== undefined && projectPhaseId !== null && (typeof projectPhaseId !== 'string' || !UUID.test(projectPhaseId))) {
    throw new Error('Invalid cloud note.');
  }
  const projectDefault = value.projectDefault === undefined ? undefined : value.projectDefault;
  if (projectDefault !== undefined && typeof projectDefault !== 'boolean') throw new Error('Invalid cloud note.');
  const notebookSectionId = value.notebookSectionId === undefined ? undefined : value.notebookSectionId;
  if (notebookSectionId !== undefined && notebookSectionId !== null
    && (typeof notebookSectionId !== 'string' || !UUID.test(notebookSectionId))) throw new Error('Invalid cloud note.');
  const trashedAt = value.trashedAt === undefined ? null : value.trashedAt;
  if (trashedAt !== null && !timestamp(trashedAt)) throw new Error('Invalid cloud note.');
  const note: SyncNote = {
    uuid: value.uuid, title: value.title, body: value.body, pinned: value.pinned, archived: value.archived,
    createdAt: value.createdAt, updatedAt: value.updatedAt, deletedAt: value.deletedAt,
    kind: value.kind as SyncNote['kind'], background: (parseCloudImageBackground(String(value.background))?.value ?? String(value.background)), position: value.position, items,
    ...(workspace !== undefined ? { workspace } : {}),
    ...(projectPhaseId !== undefined ? { projectPhaseId } : {}),
    ...(projectDefault !== undefined ? { projectDefault } : {}),
    ...(notebookSectionId !== undefined ? { notebookSectionId } : {}),
    // A tombstone never belongs in the trash; keep that state off the wire.
    trashedAt: value.deletedAt !== null ? null : trashedAt,
  };
  if (note.kind === 'canvas') {
    const canvas = parseCanvasDoc((value as Record<string, unknown>).canvas ?? '');
    note.canvas = canvas;
    // Re-serialize to enforce canonical bounded shape.
    serializeCanvas(canvas);
  }
  if (value.sharedStyle !== undefined) note.sharedStyle = parseSharedStyle(value.sharedStyle);
  if (note.kind === 'checklist' && (note.body !== noteBody(note) || note.body.length > 100_000)) {
    throw new Error('Invalid cloud checklist body.');
  }
  if (note.kind === 'canvas' && note.body !== noteBody(note)) {
    throw new Error('Invalid cloud canvas body.');
  }
  return note;
}

export function parseRemoteNote(value: unknown): RemoteNote {
  if (!isRecord(value) || !Number.isSafeInteger(value.revision) || Number(value.revision) < 1) {
    throw new Error('Invalid cloud revision.');
  }
  return { revision: Number(value.revision), note: parseSyncNote(value.note) };
}
