export type ProjectSyncKind = 'project' | 'phase' | 'requirement';

export interface SyncProject {
  kind: 'project';
  uuid: string;
  name: string;
  status: 'active' | 'parked' | 'finished';
  parentId: string | null;
  position: number;
  archived: boolean;
  trashedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface SyncPhase {
  kind: 'phase';
  uuid: string;
  projectId: string;
  name: string;
  prerequisites: string;
  budgetEur: number;
  spendEur: number;
  position: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface SyncRequirement {
  kind: 'requirement';
  uuid: string;
  projectId: string;
  title: string;
  done: boolean;
  value: number;
  difficulty: number;
  priceEur: number;
  position: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export type SyncEntity = SyncProject | SyncPhase | SyncRequirement;
export interface RemoteEntity { revision: number; entity: SyncEntity }
export interface PendingEntity { kind: ProjectSyncKind; uuid: string; version: number; baseRevision: number; entity: SyncEntity }

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const newer = (a: string, b: string) => (a >= b ? a : b);

export function mergeEntities(base: SyncEntity | null, local: SyncEntity, remote: SyncEntity): { entity: SyncEntity; conflict: SyncEntity | null } {
  if (local.kind !== remote.kind || local.uuid !== remote.uuid) return { entity: remote, conflict: null };
  if (equal(local, remote)) return { entity: remote, conflict: null };
  if (base && equal(local, base)) return { entity: remote, conflict: null };
  if (base && equal(remote, base)) return { entity: local, conflict: null };
  if (local.deletedAt && remote.deletedAt) return { entity: remote.updatedAt >= local.updatedAt ? remote : local, conflict: null };
  // delete-vs-edit: prefer the live edit to avoid silent data loss.
  if ((local.deletedAt && !remote.deletedAt) || (!local.deletedAt && remote.deletedAt)) {
    const live = local.deletedAt ? remote : local;
    return { entity: { ...live, deletedAt: null, updatedAt: newer(local.updatedAt, remote.updatedAt) } as SyncEntity, conflict: null };
  }
  if (!base) return { entity: remote.updatedAt >= local.updatedAt ? remote : local, conflict: local.updatedAt === remote.updatedAt ? null : local };

  const pick = <T>(bk: T, lv: T, rv: T) => (equal(lv, rv) ? rv : !equal(lv, bk) && equal(rv, bk) ? lv : !equal(rv, bk) && equal(lv, bk) ? rv : rv);
  const updatedAt = newer(local.updatedAt, remote.updatedAt);
  if (local.kind === 'project' && remote.kind === 'project' && base.kind === 'project') {
    return { entity: { ...remote, name: pick(base.name, local.name, remote.name), status: pick(base.status, local.status, remote.status), parentId: pick(base.parentId, local.parentId, remote.parentId), position: pick(base.position, local.position, remote.position), archived: pick(base.archived, local.archived, remote.archived), trashedAt: pick(base.trashedAt, local.trashedAt, remote.trashedAt), deletedAt: pick(base.deletedAt, local.deletedAt, remote.deletedAt), updatedAt }, conflict: null };
  }
  if (local.kind === 'phase' && remote.kind === 'phase' && base.kind === 'phase') {
    return { entity: { ...remote, projectId: pick(base.projectId, local.projectId, remote.projectId), name: pick(base.name, local.name, remote.name), prerequisites: pick(base.prerequisites, local.prerequisites, remote.prerequisites), budgetEur: pick(base.budgetEur, local.budgetEur, remote.budgetEur), spendEur: pick(base.spendEur, local.spendEur, remote.spendEur), position: pick(base.position, local.position, remote.position), deletedAt: pick(base.deletedAt, local.deletedAt, remote.deletedAt), updatedAt }, conflict: null };
  }
  if (local.kind === 'requirement' && remote.kind === 'requirement' && base.kind === 'requirement') {
    return { entity: { ...remote, projectId: pick(base.projectId, local.projectId, remote.projectId), title: pick(base.title, local.title, remote.title), done: pick(base.done, local.done, remote.done), value: pick(base.value, local.value, remote.value), difficulty: pick(base.difficulty, local.difficulty, remote.difficulty), priceEur: pick(base.priceEur, local.priceEur, remote.priceEur), position: pick(base.position, local.position, remote.position), deletedAt: pick(base.deletedAt, local.deletedAt, remote.deletedAt), updatedAt }, conflict: null };
  }
  return { entity: { ...remote, updatedAt }, conflict: null };
}
