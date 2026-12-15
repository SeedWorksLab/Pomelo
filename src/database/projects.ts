import type { SQLiteDatabase } from 'expo-sqlite';
import { getDatabase } from './database';
import { serializeWrite } from './write-queue';
import { notifyNotesChanged } from '../services/note-events';
import type { Project, ProjectPhase, ProjectRequirement, ProjectStats, ProjectStatus } from '../models/project';

const pCols = "id, name, status, parent_id AS parentId, position, archived, trashed_at AS trashedAt, deleted_at AS deletedAt, created_at AS createdAt, updated_at AS updatedAt";
const rCols = "id, project_id AS projectId, title, done, value, difficulty, price_eur AS priceEur, position, created_at AS createdAt, updated_at AS updatedAt";
const phCols = "id, project_id AS projectId, name, prerequisites, budget_eur AS budgetEur, spend_eur AS spendEur, position, created_at AS createdAt, updated_at AS updatedAt";

function uidExpr() {
  return "lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',(abs(random())%4)+1,1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6)))";
}
function now() { return new Date().toISOString(); }

async function local<T>(work: (db: SQLiteDatabase) => Promise<T>): Promise<T> {
  const value = await serializeWrite(async () => work(await getDatabase()));
  notifyNotesChanged();
  return value;
}

const mapProject = (r: any): Project => ({ ...r, archived: r.archived === 1, parentId: r.parentId ?? null, trashedAt: r.trashedAt ?? null, deletedAt: r.deletedAt ?? null });
const mapReq = (r: any): ProjectRequirement => ({ ...r, done: r.done === 1 });
const mapPhase = (r: any): ProjectPhase => r;

export async function getProjects(db?: SQLiteDatabase): Promise<Project[]> {
  if (!db) return serializeWrite(async () => getProjects(await getDatabase()));
  const rows = await db.getAllAsync<any>(`SELECT ${pCols} FROM projects WHERE deleted_at IS NULL AND trashed_at IS NULL AND archived = 0 ORDER BY position ASC, updated_at DESC, id ASC`);
  return rows.map(mapProject);
}
export async function getArchivedProjects(db?: SQLiteDatabase): Promise<Project[]> {
  if (!db) return serializeWrite(async () => getArchivedProjects(await getDatabase()));
  const rows = await db.getAllAsync<any>(`SELECT ${pCols} FROM projects WHERE deleted_at IS NULL AND trashed_at IS NULL AND archived = 1 ORDER BY updated_at DESC`);
  return rows.map(mapProject);
}
export async function getTrashedProjects(db?: SQLiteDatabase): Promise<Project[]> {
  if (!db) return serializeWrite(async () => getTrashedProjects(await getDatabase()));
  const rows = await db.getAllAsync<any>(`SELECT ${pCols} FROM projects WHERE deleted_at IS NULL AND trashed_at IS NOT NULL ORDER BY trashed_at DESC`);
  return rows.map(mapProject);
}
export async function getProject(id: string, db?: SQLiteDatabase): Promise<Project | null> {
  if (!db) return serializeWrite(async () => getProject(id, await getDatabase()));
  const r = await db.getFirstAsync<any>(`SELECT ${pCols} FROM projects WHERE id = ? AND deleted_at IS NULL`, id);
  return r ? mapProject(r) : null;
}

async function createPhaseInternal(db: SQLiteDatabase, projectId: string, name: string, position: number): Promise<string> {
  const t = now();
  const row = await db.getFirstAsync<{ id: string }>(`INSERT INTO project_phases(id,project_id,name,prerequisites,budget_eur,spend_eur,position,created_at,updated_at)
    VALUES (${uidExpr()}, ?, ?, '', 0, 0, ?, ?, ?) RETURNING id`, projectId, name, position, t, t);
  if (!row) throw new Error('Could not create phase.');
  return row.id;
}
async function createDefaultPhaseNote(db: SQLiteDatabase, phaseId: string) {
  const t = now();
  await db.runAsync(`INSERT INTO notes (uuid,title,body,created_at,updated_at,kind,items_json,background,label_id,format_json,position,workspace,project_phase_id,project_default)
    VALUES (${uidExpr()}, 'To-do', '', ?, ?, 'checklist', '[]', 'default', NULL, '{}',
      (SELECT COALESCE(MIN(position),0)-1 FROM notes WHERE project_phase_id = ?), 'work', ?, 1)`, t, t, phaseId, phaseId);
}

export async function createProject(name: string, parentId: string | null = null): Promise<string> {
  return local(async (db) => {
    if (parentId) {
      const parent = await getProject(parentId, db);
      if (!parent || parent.parentId) throw new Error('A project can only be nested one level deep.');
    }
    const t = now();
    const row = await db.getFirstAsync<{ id: string }>(`INSERT INTO projects(id,name,status,parent_id,position,created_at,updated_at)
      VALUES (${uidExpr()}, ?, 'active', ?, (SELECT COALESCE(MAX(position),0)+1 FROM projects WHERE deleted_at IS NULL AND parent_id IS ?), ?, ?) RETURNING id`,
      name.trim() || 'New project', parentId, parentId, t, t);
    if (!row) throw new Error('Could not create project.');
    const phaseId = await createPhaseInternal(db, row.id, 'Phase 1', 1);
    await createDefaultPhaseNote(db, phaseId);
    return row.id;
  });
}

export async function renameProject(id: string, name: string): Promise<void> {
  return local(async (db) => {
    await db.runAsync('UPDATE projects SET name = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', name.trim() || 'Untitled project', now(), id);
  });
}
export async function setProjectStatus(id: string, status: ProjectStatus): Promise<void> {
  return local(async (db) => { await db.runAsync('UPDATE projects SET status = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', status, now(), id); });
}

export async function setProjectParent(id: string, parentId: string | null): Promise<void> {
  return local(async (db) => {
    if (id === parentId) return;
    const project = await getProject(id, db);
    if (!project) throw new Error('Project not found.');
    const child = await db.getFirstAsync<{ id: string }>('SELECT id FROM projects WHERE parent_id = ? AND deleted_at IS NULL LIMIT 1', id);
    if (parentId && child) throw new Error('A project with sub-projects cannot be nested.');
    if (parentId) {
      const parent = await getProject(parentId, db);
      if (!parent || parent.parentId) throw new Error('A project can only be nested one level deep.');
    }
    await db.runAsync('UPDATE projects SET parent_id = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', parentId, now(), id);
  });
}

export async function reorderProject(id: string, targetId: string): Promise<void> {
  return local(async (db) => {
    if (id === targetId) return;
    const a = await getProject(id, db); const b = await getProject(targetId, db);
    if (!a || !b || (a.parentId ?? null) !== (b.parentId ?? null)) return;
    const rows = await db.getAllAsync<{ id: string }>(`SELECT id FROM projects WHERE deleted_at IS NULL AND trashed_at IS NULL AND archived = 0 AND ((parent_id IS NULL AND ? IS NULL) OR parent_id = ?) ORDER BY position ASC, updated_at DESC, id ASC`, a.parentId ?? null, a.parentId ?? null);
    const ids = rows.map(r => r.id).filter(x => x !== id);
    const to = ids.indexOf(targetId);
    if (to < 0) return;
    ids.splice(to, 0, id);
    for (let i = 0; i < ids.length; i++) await db.runAsync('UPDATE projects SET position = ? WHERE id = ?', i + 1, ids[i]);
  });
}

export type ProjectDropPlacement = 'before' | 'after' | 'inside';

export async function applyProjectDrop(id: string, targetId: string, placement: ProjectDropPlacement): Promise<void> {
  return local(async (db) => {
    if (id === targetId) return;
    const source = await getProject(id, db);
    const target = await getProject(targetId, db);
    if (!source || !target || source.deletedAt || target.deletedAt || target.trashedAt || target.archived) return;

    let parentId: string | null;
    if (placement === 'inside') {
      if (target.parentId) throw new Error('A project can only be nested one level deep.');
      const hasChildren = await db.getFirstAsync<{ id: string }>('SELECT id FROM projects WHERE parent_id = ? AND deleted_at IS NULL LIMIT 1', id);
      if (hasChildren) throw new Error('A project with sub-projects cannot be nested.');
      parentId = target.id;
    } else {
      parentId = target.parentId ?? null;
      if (parentId) {
        const hasChildren = await db.getFirstAsync<{ id: string }>('SELECT id FROM projects WHERE parent_id = ? AND deleted_at IS NULL LIMIT 1', id);
        if (hasChildren) throw new Error('A project with sub-projects cannot be nested.');
      }
    }

    const rows = await db.getAllAsync<{ id: string }>(
      `SELECT id FROM projects WHERE deleted_at IS NULL AND trashed_at IS NULL AND archived = 0 AND ((parent_id IS NULL AND ? IS NULL) OR parent_id = ?) ORDER BY position ASC, updated_at DESC, id ASC`,
      parentId, parentId,
    );
    const ids = rows.map((row) => row.id).filter((value) => value !== id);
    if (placement === 'inside') {
      ids.push(id);
    } else {
      const to = ids.indexOf(targetId);
      if (to < 0) return;
      ids.splice(placement === 'before' ? to : to + 1, 0, id);
    }

    const t = now();
    await db.runAsync('UPDATE projects SET parent_id = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', parentId, t, id);
    for (let i = 0; i < ids.length; i++) {
      await db.runAsync('UPDATE projects SET position = ?, updated_at = ? WHERE id = ?', i + 1, t, ids[i]);
    }
  });
}

async function projectIdsIncludingChildren(db: SQLiteDatabase, id: string): Promise<string[]> {
  const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM projects WHERE (id = ? OR parent_id = ?) AND deleted_at IS NULL', id, id);
  return rows.map(r => r.id);
}
export async function archiveProject(id: string, archived: boolean): Promise<void> {
  return local(async (db) => {
    const ids = await projectIdsIncludingChildren(db, id);
    const t = now();
    for (const pid of ids) await db.runAsync('UPDATE projects SET archived = ?, trashed_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NULL', archived ? 1 : 0, t, pid);
  });
}
export async function trashProject(id: string, trashed: boolean): Promise<void> {
  return local(async (db) => {
    const ids = await projectIdsIncludingChildren(db, id);
    const t = now();
    for (const pid of ids) await db.runAsync('UPDATE projects SET trashed_at = ?, archived = 0, updated_at = ? WHERE id = ? AND deleted_at IS NULL', trashed ? t : null, t, pid);
  });
}
export async function eraseProject(id: string): Promise<void> {
  return local(async (db) => {
    const ids = await projectIdsIncludingChildren(db, id);
    const t = now();
    for (const pid of ids) {
      await db.runAsync('UPDATE notes SET deleted_at = ?, updated_at = ? WHERE project_phase_id IN (SELECT id FROM project_phases WHERE project_id = ?) AND deleted_at IS NULL', t, t, pid);
      await db.runAsync('UPDATE projects SET deleted_at = ?, updated_at = ?, name = "" WHERE id = ? AND deleted_at IS NULL', t, t, pid);
    }
  });
}

// Phases
export async function getPhases(projectId: string, db?: SQLiteDatabase): Promise<ProjectPhase[]> {
  if (!db) return serializeWrite(async () => getPhases(projectId, await getDatabase()));
  return (await db.getAllAsync<any>(`SELECT ${phCols} FROM project_phases WHERE project_id = ? AND deleted_at IS NULL ORDER BY position ASC, created_at ASC, id ASC`, projectId)).map(mapPhase);
}
export async function createPhase(projectId: string, name: string): Promise<string> {
  return local(async (db) => {
    const pos = ((await db.getFirstAsync<{ m: number }>('SELECT COALESCE(MAX(position),0) AS m FROM project_phases WHERE project_id = ?', projectId))?.m ?? 0) + 1;
    const id = await createPhaseInternal(db, projectId, name || `Phase ${pos}`, pos);
    await createDefaultPhaseNote(db, id);
    return id;
  });
}
export async function updatePhase(id: string, patch: Partial<Pick<ProjectPhase, 'name' | 'prerequisites' | 'budgetEur' | 'spendEur'>>): Promise<void> {
  return local(async (db) => {
    const cur = await db.getFirstAsync<any>(`SELECT ${phCols} FROM project_phases WHERE id = ?`, id);
    if (!cur) throw new Error('Phase not found.');
    const next = { ...cur, ...patch };
    await db.runAsync('UPDATE project_phases SET name=?, prerequisites=?, budget_eur=?, spend_eur=?, updated_at=? WHERE id=?',
      next.name, next.prerequisites ?? '', Number(next.budgetEur) || 0, Number(next.spendEur) || 0, now(), id);
  });
}
export async function deletePhase(id: string): Promise<void> {
  return local(async (db) => {
    const phase = await db.getFirstAsync<{ project_id: string }>('SELECT project_id FROM project_phases WHERE id = ? AND deleted_at IS NULL', id);
    if (!phase) return;
    const count = (await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) AS c FROM project_phases WHERE project_id = ? AND deleted_at IS NULL', phase.project_id))?.c ?? 0;
    if (count <= 1) throw new Error('A project needs at least one phase.');
    const t = now();
    await db.runAsync('UPDATE notes SET deleted_at = ?, updated_at = ? WHERE project_phase_id = ? AND deleted_at IS NULL', t, t, id);
    await db.runAsync('UPDATE project_phases SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', t, t, id);
  });
}

// Requirements
export async function getRequirements(projectId: string, db?: SQLiteDatabase): Promise<ProjectRequirement[]> {
  if (!db) return serializeWrite(async () => getRequirements(projectId, await getDatabase()));
  return (await db.getAllAsync<any>(`SELECT ${rCols} FROM project_requirements WHERE project_id = ? AND deleted_at IS NULL ORDER BY position ASC, created_at ASC, id ASC`, projectId)).map(mapReq);
}
export async function createRequirement(projectId: string, title: string): Promise<void> {
  return local(async (db) => {
    const t = now();
    const pos = ((await db.getFirstAsync<{ m: number }>('SELECT COALESCE(MAX(position),0) AS m FROM project_requirements WHERE project_id = ?', projectId))?.m ?? 0) + 1;
    await db.runAsync(`INSERT INTO project_requirements(id,project_id,title,done,value,difficulty,price_eur,position,created_at,updated_at)
      VALUES (${uidExpr()}, ?, ?, 0, 5, 5, 0, ?, ?, ?)`, projectId, title.trim() || 'New requirement', pos, t, t);
  });
}
export async function updateRequirement(id: string, patch: Partial<Pick<ProjectRequirement, 'title' | 'done' | 'value' | 'difficulty' | 'priceEur'>>): Promise<void> {
  return local(async (db) => {
    const cur = await db.getFirstAsync<any>(`SELECT ${rCols} FROM project_requirements WHERE id = ?`, id);
    if (!cur) return;
    const next = { ...cur, ...patch, done: patch.done === undefined ? cur.done : (patch.done ? 1 : 0) };
    const clamp = (n: number) => Math.max(1, Math.min(10, Math.round(Number(n) || 1)));
    await db.runAsync('UPDATE project_requirements SET title=?, done=?, value=?, difficulty=?, price_eur=?, updated_at=? WHERE id=?',
      String(next.title ?? '').slice(0, 200), next.done ? 1 : 0, clamp(next.value), clamp(next.difficulty), Math.max(0, Number(next.priceEur) || 0), now(), id);
  });
}
export async function deleteRequirement(id: string): Promise<void> {
  return local(async (db) => { const t = now(); await db.runAsync('UPDATE project_requirements SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', t, t, id); });
}

export async function getProjectStats(projectId: string, db?: SQLiteDatabase): Promise<ProjectStats> {
  if (!db) return serializeWrite(async () => getProjectStats(projectId, await getDatabase()));
  const req = await db.getFirstAsync<any>('SELECT COUNT(*) AS requirementCount, SUM(CASE WHEN done=1 THEN 1 ELSE 0 END) AS doneCount, SUM(value) AS totalValue, SUM(CASE WHEN done=1 THEN value ELSE 0 END) AS doneValue FROM project_requirements WHERE project_id = ? AND deleted_at IS NULL', projectId);
  const spend = await db.getFirstAsync<any>('SELECT COALESCE(SUM(spend_eur),0) AS totalSpendEur, COALESCE(SUM(budget_eur),0) AS totalBudgetEur FROM project_phases WHERE project_id = ? AND deleted_at IS NULL', projectId);
  const requirementCount = Number(req?.requirementCount ?? 0);
  const doneCount = Number(req?.doneCount ?? 0);
  return {
    requirementCount, doneCount,
    percentDone: requirementCount ? Math.round((doneCount / requirementCount) * 100) : 0,
    totalSpendEur: Number(spend?.totalSpendEur ?? 0),
    totalBudgetEur: Number(spend?.totalBudgetEur ?? 0),
    totalValue: Number(req?.totalValue ?? 0),
    doneValue: Number(req?.doneValue ?? 0),
  };
}
