export type NotebookSyncKind = 'notebook' | 'notebook_section';

export interface SyncNotebook {
  kind: 'notebook';
  uuid: string;
  name: string;
  parentId: string | null;
  position: number;
  archived: boolean;
  trashedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface SyncNotebookSection {
  kind: 'notebook_section';
  uuid: string;
  notebookId: string;
  name: string;
  color: string;
  position: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export type SyncNotebookEntity = SyncNotebook | SyncNotebookSection;
export interface RemoteNotebookEntity { revision: number; entity: SyncNotebookEntity }
export interface PendingNotebookEntity {
  kind: NotebookSyncKind; uuid: string; version: number; baseRevision: number; entity: SyncNotebookEntity;
}

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const newer = (a: string, b: string) => (a >= b ? a : b);

/** Same conservative entity merge as projects: independent fields, no clock-based text merge. */
export function mergeNotebookEntities(base: SyncNotebookEntity | null, local: SyncNotebookEntity, remote: SyncNotebookEntity): {
  entity: SyncNotebookEntity; conflict: SyncNotebookEntity | null;
} {
  if (local.kind !== remote.kind || local.uuid !== remote.uuid) return { entity: remote, conflict: null };
  if (equal(local, remote)) return { entity: remote, conflict: null };
  if (base && equal(local, base)) return { entity: remote, conflict: null };
  if (base && equal(remote, base)) return { entity: local, conflict: null };
  if (local.deletedAt && remote.deletedAt) {
    return { entity: remote.updatedAt >= local.updatedAt ? remote : local, conflict: null };
  }
  if ((local.deletedAt && !remote.deletedAt) || (!local.deletedAt && remote.deletedAt)) {
    const live = local.deletedAt ? remote : local;
    return { entity: { ...live, deletedAt: null, updatedAt: newer(local.updatedAt, remote.updatedAt) } as SyncNotebookEntity, conflict: null };
  }
  if (!base) {
    return { entity: remote.updatedAt >= local.updatedAt ? remote : local, conflict: local.updatedAt === remote.updatedAt ? null : local };
  }
  const pick = <T,>(before: T, ours: T, theirs: T) =>
    equal(ours, theirs) ? theirs : !equal(ours, before) && equal(theirs, before) ? ours : theirs;
  const updatedAt = newer(local.updatedAt, remote.updatedAt);
  if (local.kind === 'notebook' && remote.kind === 'notebook' && base.kind === 'notebook') {
    return { entity: {
      ...remote,
      name: pick(base.name, local.name, remote.name),
      parentId: pick(base.parentId, local.parentId, remote.parentId),
      position: pick(base.position, local.position, remote.position),
      archived: pick(base.archived, local.archived, remote.archived),
      trashedAt: pick(base.trashedAt, local.trashedAt, remote.trashedAt),
      deletedAt: pick(base.deletedAt, local.deletedAt, remote.deletedAt),
      updatedAt,
    }, conflict: null };
  }
  if (local.kind === 'notebook_section' && remote.kind === 'notebook_section' && base.kind === 'notebook_section') {
    return { entity: {
      ...remote,
      notebookId: pick(base.notebookId, local.notebookId, remote.notebookId),
      name: pick(base.name, local.name, remote.name),
      color: pick(base.color, local.color, remote.color),
      position: pick(base.position, local.position, remote.position),
      deletedAt: pick(base.deletedAt, local.deletedAt, remote.deletedAt),
      updatedAt,
    }, conflict: null };
  }
  return { entity: { ...remote, updatedAt }, conflict: null };
}
