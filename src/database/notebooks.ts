import type { SQLiteDatabase } from 'expo-sqlite';
import { getDatabase } from './database';
import { serializeWrite } from './write-queue';
import { notifyNotesChanged } from '../services/note-events';
import type { Notebook, NotebookSection } from '../models/notebook';
import type { NotebookDropPlacement } from '../services/notebook-order';

const nCols = "id, name, parent_id AS parentId, position, archived, trashed_at AS trashedAt, deleted_at AS deletedAt, created_at AS createdAt, updated_at AS updatedAt";
const sCols = "id, notebook_id AS notebookId, name, color, position, deleted_at AS deletedAt, created_at AS createdAt, updated_at AS updatedAt";
export const DEFAULT_SECTION_COLOR = '#638645';
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function uidExpr() {
  return "lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',(abs(random())%4)+1,1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6)))";
}
function now() { return new Date().toISOString(); }

async function local<T>(work: (db: SQLiteDatabase) => Promise<T>): Promise<T> {
  const value = await serializeWrite(async () => work(await getDatabase()));
  notifyNotesChanged();
  return value;
}

const mapNotebook = (row: any): Notebook => ({
  ...row,
  parentId: row.parentId ?? null,
  archived: row.archived === 1,
  trashedAt: row.trashedAt ?? null,
  deletedAt: row.deletedAt ?? null,
});
const mapSection = (row: any): NotebookSection => ({ ...row, deletedAt: row.deletedAt ?? null });

export async function getNotebooks(db?: SQLiteDatabase): Promise<Notebook[]> {
  if (!db) return serializeWrite(async () => getNotebooks(await getDatabase()));
  const rows = await db.getAllAsync<any>(`SELECT ${nCols} FROM notebooks WHERE deleted_at IS NULL AND trashed_at IS NULL AND archived = 0 ORDER BY position ASC, updated_at DESC, id ASC`);
  return rows.map(mapNotebook);
}
export async function getArchivedNotebooks(db?: SQLiteDatabase): Promise<Notebook[]> {
  if (!db) return serializeWrite(async () => getArchivedNotebooks(await getDatabase()));
  const rows = await db.getAllAsync<any>(`SELECT ${nCols} FROM notebooks WHERE deleted_at IS NULL AND trashed_at IS NULL AND archived = 1 ORDER BY updated_at DESC`);
  return rows.map(mapNotebook);
}
export async function getTrashedNotebooks(db?: SQLiteDatabase): Promise<Notebook[]> {
  if (!db) return serializeWrite(async () => getTrashedNotebooks(await getDatabase()));
  const rows = await db.getAllAsync<any>(`SELECT ${nCols} FROM notebooks WHERE deleted_at IS NULL AND trashed_at IS NOT NULL ORDER BY trashed_at DESC`);
  return rows.map(mapNotebook);
}
export async function getNotebook(id: string, db?: SQLiteDatabase): Promise<Notebook | null> {
  if (!db) return serializeWrite(async () => getNotebook(id, await getDatabase()));
  const row = await db.getFirstAsync<any>(`SELECT ${nCols} FROM notebooks WHERE id = ? AND deleted_at IS NULL`, id);
  return row ? mapNotebook(row) : null;
}

async function createSectionInternal(db: SQLiteDatabase, notebookId: string, name: string, color: string, position: number): Promise<string> {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 80 || !HEX_COLOR.test(color)) throw new Error('Enter a name and a color such as #638645.');
  const t = now();
  const row = await db.getFirstAsync<{ id: string }>(`INSERT INTO notebook_sections(id,notebook_id,name,color,position,created_at,updated_at)
    VALUES (${uidExpr()}, ?, ?, ?, ?, ?, ?) RETURNING id`, notebookId, trimmed, color, position, t, t);
  if (!row) throw new Error('Could not create section.');
  return row.id;
}

export async function createNotebook(name: string, parentId: string | null = null): Promise<string> {
  return local(async (db) => {
    if (parentId) {
      const parent = await getNotebook(parentId, db);
      if (!parent || parent.parentId) throw new Error('A notebook can only be nested one level deep.');
    }
    const t = now();
    const row = await db.getFirstAsync<{ id: string }>(`INSERT INTO notebooks(id,name,parent_id,position,created_at,updated_at)
      VALUES (${uidExpr()}, ?, ?, (SELECT COALESCE(MAX(position),0)+1 FROM notebooks WHERE deleted_at IS NULL AND parent_id IS ?), ?, ?) RETURNING id`,
      name.trim().slice(0, 120) || 'New notebook', parentId, parentId, t, t);
    if (!row) throw new Error('Could not create notebook.');
    await createSectionInternal(db, row.id, 'Section 1', DEFAULT_SECTION_COLOR, 1);
    return row.id;
  });
}

export async function renameNotebook(id: string, name: string): Promise<void> {
  return local(async (db) => {
    await db.runAsync('UPDATE notebooks SET name = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
      name.trim().slice(0, 120) || 'Untitled notebook', now(), id);
  });
}

export async function setNotebookParent(id: string, parentId: string | null): Promise<void> {
  return local(async (db) => {
    if (id === parentId) return;
    const notebook = await getNotebook(id, db);
    if (!notebook) throw new Error('Notebook not found.');
    const child = await db.getFirstAsync<{ id: string }>('SELECT id FROM notebooks WHERE parent_id = ? AND deleted_at IS NULL LIMIT 1', id);
    if (parentId && child) throw new Error('A notebook with sub-notebooks cannot be nested.');
    if (parentId) {
      const parent = await getNotebook(parentId, db);
      if (!parent || parent.parentId) throw new Error('A notebook can only be nested one level deep.');
    }
    await db.runAsync('UPDATE notebooks SET parent_id = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', parentId, now(), id);
  });
}

export async function reorderNotebook(id: string, targetId: string): Promise<void> {
  return local(async (db) => {
    if (id === targetId) return;
    const a = await getNotebook(id, db); const b = await getNotebook(targetId, db);
    if (!a || !b || (a.parentId ?? null) !== (b.parentId ?? null)) return;
    const rows = await db.getAllAsync<{ id: string }>(`SELECT id FROM notebooks WHERE deleted_at IS NULL AND trashed_at IS NULL AND archived = 0 AND ((parent_id IS NULL AND ? IS NULL) OR parent_id = ?) ORDER BY position ASC, updated_at DESC, id ASC`, a.parentId ?? null, a.parentId ?? null);
    const ids = rows.map((row) => row.id).filter((value) => value !== id);
    const to = ids.indexOf(targetId);
    if (to < 0) return;
    ids.splice(to, 0, id);
    for (let i = 0; i < ids.length; i++) await db.runAsync('UPDATE notebooks SET position = ? WHERE id = ?', i + 1, ids[i]);
  });
}

export async function applyNotebookDrop(id: string, targetId: string, placement: NotebookDropPlacement): Promise<void> {
  return local(async (db) => {
    if (id === targetId) return;
    const source = await getNotebook(id, db);
    const target = await getNotebook(targetId, db);
    if (!source || !target || source.deletedAt || target.deletedAt || target.trashedAt || target.archived) return;

    let parentId: string | null;
    if (placement === 'inside') {
      if (target.parentId) throw new Error('A notebook can only be nested one level deep.');
      const hasChildren = await db.getFirstAsync<{ id: string }>('SELECT id FROM notebooks WHERE parent_id = ? AND deleted_at IS NULL LIMIT 1', id);
      if (hasChildren) throw new Error('A notebook with sub-notebooks cannot be nested.');
      parentId = target.id;
    } else {
      parentId = target.parentId ?? null;
      if (parentId) {
        const hasChildren = await db.getFirstAsync<{ id: string }>('SELECT id FROM notebooks WHERE parent_id = ? AND deleted_at IS NULL LIMIT 1', id);
        if (hasChildren) throw new Error('A notebook with sub-notebooks cannot be nested.');
      }
    }

    const rows = await db.getAllAsync<{ id: string }>(
      `SELECT id FROM notebooks WHERE deleted_at IS NULL AND trashed_at IS NULL AND archived = 0 AND ((parent_id IS NULL AND ? IS NULL) OR parent_id = ?) ORDER BY position ASC, updated_at DESC, id ASC`,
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
    await db.runAsync('UPDATE notebooks SET parent_id = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', parentId, t, id);
    for (let i = 0; i < ids.length; i++) {
      await db.runAsync('UPDATE notebooks SET position = ?, updated_at = ? WHERE id = ?', i + 1, t, ids[i]);
    }
  });
}

async function notebookIdsIncludingChildren(db: SQLiteDatabase, id: string): Promise<string[]> {
  const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM notebooks WHERE (id = ? OR parent_id = ?) AND deleted_at IS NULL', id, id);
  return rows.map((row) => row.id);
}
export async function archiveNotebook(id: string, archived: boolean): Promise<void> {
  return local(async (db) => {
    const ids = await notebookIdsIncludingChildren(db, id);
    const t = now();
    for (const notebookId of ids) await db.runAsync('UPDATE notebooks SET archived = ?, trashed_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NULL', archived ? 1 : 0, t, notebookId);
  });
}
export async function trashNotebook(id: string, trashed: boolean): Promise<void> {
  return local(async (db) => {
    const ids = await notebookIdsIncludingChildren(db, id);
    const t = now();
    for (const notebookId of ids) await db.runAsync('UPDATE notebooks SET trashed_at = ?, archived = 0, updated_at = ? WHERE id = ? AND deleted_at IS NULL', trashed ? t : null, t, notebookId);
  });
}
export async function eraseNotebook(id: string): Promise<void> {
  return local(async (db) => {
    const ids = await notebookIdsIncludingChildren(db, id);
    const t = now();
    for (const notebookId of ids) {
      await db.runAsync('UPDATE notes SET deleted_at = ?, updated_at = ? WHERE notebook_section_id IN (SELECT id FROM notebook_sections WHERE notebook_id = ?) AND deleted_at IS NULL', t, t, notebookId);
      await db.runAsync('UPDATE notebook_sections SET deleted_at = ?, updated_at = ? WHERE notebook_id = ? AND deleted_at IS NULL', t, t, notebookId);
      await db.runAsync("UPDATE notebooks SET deleted_at = ?, updated_at = ?, name = '' WHERE id = ? AND deleted_at IS NULL", t, t, notebookId);
    }
  });
}

// Sections
export async function getSections(notebookId: string, db?: SQLiteDatabase): Promise<NotebookSection[]> {
  if (!db) return serializeWrite(async () => getSections(notebookId, await getDatabase()));
  const rows = await db.getAllAsync<any>(`SELECT ${sCols} FROM notebook_sections WHERE notebook_id = ? AND deleted_at IS NULL ORDER BY position ASC, created_at ASC, id ASC`, notebookId);
  return rows.map(mapSection);
}
export async function createSection(notebookId: string, name: string, color: string): Promise<string> {
  return local(async (db) => {
    const position = ((await db.getFirstAsync<{ m: number }>('SELECT COALESCE(MAX(position),0) AS m FROM notebook_sections WHERE notebook_id = ?', notebookId))?.m ?? 0) + 1;
    return createSectionInternal(db, notebookId, name, color, position);
  });
}
export async function updateSection(id: string, patch: Partial<Pick<NotebookSection, 'name' | 'color'>>): Promise<void> {
  return local(async (db) => {
    const current = await db.getFirstAsync<any>(`SELECT ${sCols} FROM notebook_sections WHERE id = ? AND deleted_at IS NULL`, id);
    if (!current) throw new Error('Section not found.');
    const name = (patch.name ?? current.name).trim().slice(0, 80);
    const color = patch.color ?? current.color;
    if (!name || !HEX_COLOR.test(color)) throw new Error('Enter a name and a color such as #638645.');
    await db.runAsync('UPDATE notebook_sections SET name = ?, color = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', name, color, now(), id);
  });
}
export async function deleteSection(id: string): Promise<void> {
  return local(async (db) => {
    const t = now();
    await db.runAsync('UPDATE notes SET deleted_at = ?, updated_at = ? WHERE notebook_section_id = ? AND deleted_at IS NULL', t, t, id);
    await db.runAsync('UPDATE notebook_sections SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', t, t, id);
  });
}
