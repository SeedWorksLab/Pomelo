import { isRecord, UUID } from './validation';
import type { RemoteNotebookEntity, SyncNotebookEntity } from './notebook-sync-model';

const timestamp = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 32
  && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(value)
  && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString().slice(0, 19) === value.slice(0, 19);
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const deleted = (value: unknown) => value === null || timestamp(value);

export function parseSyncNotebookEntity(value: unknown): SyncNotebookEntity {
  if (!isRecord(value) || typeof value.uuid !== 'string' || !UUID.test(value.uuid)
    || !timestamp(value.createdAt) || !timestamp(value.updatedAt)) throw new Error('Invalid cloud notebook entity.');
  if (value.kind === 'notebook') {
    if (typeof value.name !== 'string' || value.name.length > 120
      || (value.parentId !== null && (typeof value.parentId !== 'string' || !UUID.test(value.parentId)))
      || typeof value.position !== 'number' || !Number.isFinite(value.position) || Math.abs(value.position) > 1e300
      || typeof value.archived !== 'boolean'
      || (value.trashedAt !== null && !timestamp(value.trashedAt))
      || !deleted(value.deletedAt)) throw new Error('Invalid cloud notebook.');
    return { kind: 'notebook', uuid: value.uuid, name: value.name, parentId: value.parentId as string | null,
      position: value.position, archived: value.archived, trashedAt: value.trashedAt as string | null,
      deletedAt: value.deletedAt as string | null, createdAt: value.createdAt, updatedAt: value.updatedAt };
  }
  if (value.kind === 'notebook_section') {
    if (typeof value.notebookId !== 'string' || !UUID.test(value.notebookId)
      || typeof value.name !== 'string' || value.name.length > 80
      || typeof value.color !== 'string' || !HEX_COLOR.test(value.color)
      || typeof value.position !== 'number' || !Number.isFinite(value.position) || Math.abs(value.position) > 1e300
      || !deleted(value.deletedAt)) throw new Error('Invalid cloud notebook section.');
    return { kind: 'notebook_section', uuid: value.uuid, notebookId: value.notebookId, name: value.name, color: value.color,
      position: value.position, deletedAt: value.deletedAt as string | null, createdAt: value.createdAt, updatedAt: value.updatedAt };
  }
  throw new Error('Invalid cloud notebook entity.');
}

export function parseRemoteNotebookEntity(value: unknown): RemoteNotebookEntity {
  if (!isRecord(value) || !Number.isSafeInteger(value.revision) || Number(value.revision) < 1) {
    throw new Error('Invalid cloud revision.');
  }
  return { revision: Number(value.revision), entity: parseSyncNotebookEntity(value.entity) };
}
