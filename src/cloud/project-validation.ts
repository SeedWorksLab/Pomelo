import { isRecord, UUID } from './validation';
import type { RemoteEntity, SyncEntity } from './project-sync-model';

const timestamp = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 32
  && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(value)
  && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString().slice(0, 19) === value.slice(0, 19);

export function parseSyncEntity(value: unknown): SyncEntity {
  if (!isRecord(value) || typeof value.kind !== 'string' || typeof value.uuid !== 'string' || !UUID.test(value.uuid)
    || !timestamp(value.createdAt) || !timestamp(value.updatedAt)) throw new Error('Invalid cloud project entity.');
  if (value.kind === 'project') {
    if (typeof value.name !== 'string' || value.name.length > 200
      || !['active', 'parked', 'finished'].includes(String(value.status))
      || (value.parentId !== null && (typeof value.parentId !== 'string' || !UUID.test(value.parentId)))
      || typeof value.position !== 'number' || !Number.isFinite(value.position) || Math.abs(value.position) > 1e300
      || typeof value.archived !== 'boolean'
      || (value.trashedAt !== null && !timestamp(value.trashedAt))
      || (value.deletedAt !== null && !timestamp(value.deletedAt))) throw new Error('Invalid cloud project.');
    return { kind: 'project', uuid: value.uuid, name: value.name, status: value.status as any, parentId: value.parentId as string | null, position: value.position, archived: value.archived, trashedAt: value.trashedAt as string | null, deletedAt: value.deletedAt as string | null, createdAt: value.createdAt, updatedAt: value.updatedAt };
  }
  if (value.kind === 'phase') {
    if (typeof value.projectId !== 'string' || !UUID.test(value.projectId)
      || typeof value.name !== 'string' || value.name.length > 200
      || typeof value.prerequisites !== 'string' || value.prerequisites.length > 2000
      || typeof value.budgetEur !== 'number' || !Number.isFinite(value.budgetEur) || value.budgetEur < 0 || value.budgetEur > 1_000_000_000
      || typeof value.spendEur !== 'number' || !Number.isFinite(value.spendEur) || value.spendEur < 0 || value.spendEur > 1_000_000_000
      || typeof value.position !== 'number' || !Number.isFinite(value.position) || Math.abs(value.position) > 1e300
      || (value.deletedAt !== null && !timestamp(value.deletedAt))) throw new Error('Invalid cloud project phase.');
    return { kind: 'phase', uuid: value.uuid, projectId: value.projectId, name: value.name, prerequisites: value.prerequisites, budgetEur: value.budgetEur, spendEur: value.spendEur, position: value.position, deletedAt: value.deletedAt as string | null, createdAt: value.createdAt, updatedAt: value.updatedAt };
  }
  if (value.kind === 'requirement') {
    if (typeof value.projectId !== 'string' || !UUID.test(value.projectId)
      || typeof value.title !== 'string' || value.title.length > 200
      || typeof value.done !== 'boolean'
      || typeof value.value !== 'number' || !Number.isInteger(value.value) || value.value < 1 || value.value > 10
      || typeof value.difficulty !== 'number' || !Number.isInteger(value.difficulty) || value.difficulty < 1 || value.difficulty > 10
      || typeof value.priceEur !== 'number' || !Number.isFinite(value.priceEur) || value.priceEur < 0 || value.priceEur > 1_000_000_000
      || typeof value.position !== 'number' || !Number.isFinite(value.position) || Math.abs(value.position) > 1e300
      || (value.deletedAt !== null && !timestamp(value.deletedAt))) throw new Error('Invalid cloud project requirement.');
    return { kind: 'requirement', uuid: value.uuid, projectId: value.projectId, title: value.title, done: value.done, value: value.value, difficulty: value.difficulty, priceEur: value.priceEur, position: value.position, deletedAt: value.deletedAt as string | null, createdAt: value.createdAt, updatedAt: value.updatedAt };
  }
  throw new Error('Invalid cloud project entity.');
}

export function parseRemoteEntity(value: unknown): RemoteEntity {
  if (!isRecord(value) || !Number.isSafeInteger(value.revision) || Number(value.revision) < 1) throw new Error('Invalid cloud revision.');
  return { revision: Number(value.revision), entity: parseSyncEntity(value.entity) };
}
