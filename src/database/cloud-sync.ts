import type { SQLiteDatabase } from 'expo-sqlite';
import { getDatabase } from './database';
import { serializeWrite } from './write-queue';
import { mergeNotes, type PendingNote, type RemoteNote, type SyncNote } from '../cloud/sync-model';
import { parseSyncNote } from '../cloud/validation';
import { SEED_CLOUD_ORIGIN } from '../cloud/network-policy';
import { buildSharedStyle } from '../cloud/shared-style';
import { utf8ByteLength } from '../services/text-bytes';
import { mergeEntities, type PendingEntity, type RemoteEntity, type SyncEntity } from '../cloud/project-sync-model';
import { parseSyncEntity } from '../cloud/project-validation';
import { mergeNotebookEntities, type PendingNotebookEntity, type RemoteNotebookEntity, type SyncNotebookEntity } from '../cloud/notebook-sync-model';
import { parseSyncNotebookEntity } from '../cloud/notebook-validation';

const USAGE_REPORT_KEY = 'seed_usage_report_at';

interface StoredNoteRow {
  uuid: string; title: string; body: string; pinned: number; archived: number;
  created_at: string; updated_at: string; deleted_at: string | null;
  kind: SyncNote['kind']; items_json: string; background: string; position: number;
  shared_style_sync: number; format_json: string;
  workspace: 'personal' | 'work';
  project_phase_id: string | null;
  project_default: number;
  notebook_section_id: string | null;
}
interface SyncRow extends StoredNoteRow {
  version: number; synced_version: number; remote_revision: number; base_json: string | null;
}
const columns = 'n.*, s.version, s.synced_version, s.remote_revision, s.base_json';
const select = `SELECT ${columns} FROM notes n JOIN note_sync s ON s.uuid = n.uuid`;
const portableBackground = (value: string) =>
  ['default', 'peach', 'mint', 'lavender', 'lemon', 'pomelo', 'citrus', 'background1', 'background2', 'background3'].includes(value) ? value : 'default';
function snapshot(row: StoredNoteRow): SyncNote {
  const items = JSON.parse(row.items_json) as SyncNote['items'];
  return parseSyncNote({
    uuid: row.uuid, title: row.title, body: row.body, pinned: row.pinned === 1, archived: row.archived === 1,
    createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at,
    kind: row.kind, items, background: portableBackground(row.background), position: row.position,
    workspace: row.workspace ?? 'personal', projectPhaseId: row.project_phase_id ?? null, projectDefault: row.project_default === 1,
    ...(row.notebook_section_id ? { notebookSectionId: row.notebook_section_id } : {}),
    ...(row.shared_style_sync === 1 && !row.deleted_at ? { sharedStyle: buildSharedStyle({
      items, background: row.background, formats: JSON.parse(row.format_json),
    }) } : {}),
  });
}

async function readState(db: SQLiteDatabase): Promise<{ owner: string | null; cursor: number; enabled: number; projectCursor: number; notebookCursor: number }> {
  const row = await db.getFirstAsync<{ owner: string | null; cursor: number; enabled: number; project_cursor: number; notebook_cursor: number }>('SELECT owner, cursor, enabled, project_cursor, notebook_cursor FROM cloud_state WHERE id = 1');
  if (!row) throw new Error('Cloud state unavailable.');
  return { owner: row.owner, cursor: row.cursor, enabled: row.enabled, projectCursor: row.project_cursor ?? 0, notebookCursor: row.notebook_cursor ?? 0 };
}

export async function getCloudState(): Promise<{ owner: string | null; cursor: number; enabled: number; projectCursor: number; notebookCursor: number }> {
  return serializeWrite(async () => readState(await getDatabase()));
}

export async function setCloudEnabled(enabled: boolean): Promise<void> {
  await serializeWrite(async () => {
    await (await getDatabase()).runAsync('UPDATE cloud_state SET enabled = ? WHERE id = 1', Number(enabled));
  });
}

/** A device notebook is bound once. Signing out never uploads it to a different account. */
export function getBoundOrigin(): Promise<string | null> {
  return serializeWrite(async () => (await (await getDatabase()).getFirstAsync<{ sync_origin: string | null }>(
    'SELECT sync_origin FROM cloud_state WHERE id = 1'))?.sync_origin ?? null);
}

export async function bindCloudOwner(owner: string, origin = SEED_CLOUD_ORIGIN): Promise<void> {
  await serializeWrite(async () => {
    const db = await getDatabase();
    const result = await db.runAsync(`UPDATE cloud_state SET owner = ?, sync_origin = ?
      WHERE id = 1 AND ((owner IS NULL AND sync_origin IS NULL) OR (owner = ? AND sync_origin = ?))`, owner, origin, owner, origin);
    if (result.changes !== 1) throw new Error('This notebook is bound to another account. Sign in with its original server and account.');
  });
}

/** Aggregate notebook size for the Seed account portal; note text never leaves the device. */
export async function getNotebookUsage(): Promise<{ recordCount: number; byteCount: number }> {
  return serializeWrite(async () => {
    const db = await getDatabase();
    const rows = await db.getAllAsync<SyncRow>(`${select} WHERE n.deleted_at IS NULL`);
    let byteCount = 0;
    for (const row of rows) byteCount += utf8ByteLength(JSON.stringify(snapshot(row)));
    return { recordCount: rows.length, byteCount };
  });
}

export async function getUsageReportAt(): Promise<number | null> {
  return serializeWrite(async () => {
    const row = await (await getDatabase()).getFirstAsync<{ value: string }>(
      'SELECT value FROM preferences WHERE key = ?', USAGE_REPORT_KEY,
    );
    const value = Number(row?.value);
    return Number.isFinite(value) && value > 0 ? value : null;
  });
}

export async function setUsageReportAt(value: number): Promise<void> {
  await serializeWrite(async () => {
    await (await getDatabase()).runAsync(
      'INSERT INTO preferences(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      USAGE_REPORT_KEY, String(value),
    );
  });
}

export async function getPendingNotes(): Promise<PendingNote[]> {
  return serializeWrite(async () => {
    const db = await getDatabase();
    // Start from the partial dirty index, never scan the notebook to find changes.
    const rows = await db.getAllAsync<StoredNoteRow & { version: number; remote_revision: number }>(
      `SELECT n.*, s.version, s.remote_revision FROM note_sync s INDEXED BY note_sync_pending
       JOIN notes n ON n.uuid = s.uuid WHERE s.version > s.synced_version ORDER BY s.uuid LIMIT 16`,
    );
    const pending: PendingNote[] = [];
    let bytes = 0;
    for (const row of rows) {
      const entry = { version: row.version, baseRevision: row.remote_revision, note: snapshot(row) };
      // Bound each request, not just the number of notes. A maximal note fits alone.
      const size = JSON.stringify(entry).length * 3;
      if (pending.length && bytes + size > 1_000_000) break;
      bytes += size;
      pending.push(entry);
    }
    return pending;
  });
}
export function hasPendingNotes() {
  return serializeWrite(async () => !!await (await getDatabase()).getFirstAsync(
    'SELECT 1 FROM note_sync INDEXED BY note_sync_pending WHERE version > synced_version LIMIT 1',
  ));
}

interface ProjectSyncRow { kind: SyncEntity['kind']; uuid: string; version: number; synced_version: number; remote_revision: number; base_json: string | null; }

function projectSnapshot(row: any): SyncEntity {
  return parseSyncEntity({ kind: 'project', uuid: row.id, name: row.name ?? '', status: row.status ?? 'active', parentId: row.parentId ?? null, position: Number(row.position ?? 0), archived: row.archived === 1, trashedAt: row.trashedAt ?? null, deletedAt: row.deletedAt ?? null, createdAt: row.created_at, updatedAt: row.updated_at });
}
function phaseSnapshot(row: any): SyncEntity {
  return parseSyncEntity({ kind: 'phase', uuid: row.id, projectId: row.projectId, name: row.name ?? '', prerequisites: row.prerequisites ?? '', budgetEur: Number(row.budgetEur ?? 0), spendEur: Number(row.spendEur ?? 0), position: Number(row.position ?? 0), deletedAt: row.deletedAt ?? null, createdAt: row.created_at, updatedAt: row.updated_at });
}
function reqSnapshot(row: any): SyncEntity {
  return parseSyncEntity({ kind: 'requirement', uuid: row.id, projectId: row.projectId, title: row.title ?? '', done: row.done === 1, value: Number(row.value ?? 5), difficulty: Number(row.difficulty ?? 5), priceEur: Number(row.priceEur ?? 0), position: Number(row.position ?? 0), deletedAt: row.deletedAt ?? null, createdAt: row.created_at, updatedAt: row.updated_at });
}

async function readEntity(db: SQLiteDatabase, kind: SyncEntity['kind'], uuid: string): Promise<{ row: any; entity: SyncEntity; sync: ProjectSyncRow } | null> {
  const sync = await db.getFirstAsync<ProjectSyncRow>('SELECT kind, uuid, version, synced_version, remote_revision, base_json FROM project_sync WHERE kind = ? AND uuid = ?', kind, uuid);
  if (!sync) return null;
  if (kind === 'project') {
    const row = await db.getFirstAsync<any>(`SELECT ${"id, name, status, parent_id AS parentId, position, archived, trashed_at AS trashedAt, deleted_at AS deletedAt, created_at, updated_at"} FROM projects WHERE id = ?`, uuid);
    return row ? { row, entity: projectSnapshot(row), sync } : null;
  }
  if (kind === 'phase') {
    const row = await db.getFirstAsync<any>(`SELECT ${"id, project_id AS projectId, name, prerequisites, budget_eur AS budgetEur, spend_eur AS spendEur, position, deleted_at AS deletedAt, created_at, updated_at"} FROM project_phases WHERE id = ?`, uuid);
    return row ? { row, entity: phaseSnapshot(row), sync } : null;
  }
  const row = await db.getFirstAsync<any>(`SELECT ${"id, project_id AS projectId, title, done, value, difficulty, price_eur AS priceEur, position, deleted_at AS deletedAt, created_at, updated_at"} FROM project_requirements WHERE id = ?`, uuid);
  return row ? { row, entity: reqSnapshot(row), sync } : null;
}

async function ensureEntitySyncRow(db: SQLiteDatabase, kind: SyncEntity['kind'], uuid: string): Promise<void> {
  await db.runAsync('INSERT OR IGNORE INTO project_sync(kind, uuid) VALUES (?, ?)', kind, uuid);
}

async function writeEntity(db: SQLiteDatabase, entity: SyncEntity): Promise<void> {
  if (entity.kind === 'project') {
    await db.runAsync(`INSERT INTO projects(id,name,status,parent_id,position,archived,trashed_at,deleted_at,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,status=excluded.status,parent_id=excluded.parent_id,position=excluded.position,archived=excluded.archived,trashed_at=excluded.trashed_at,deleted_at=excluded.deleted_at,updated_at=excluded.updated_at`,
      entity.uuid, entity.name, entity.status, entity.parentId, entity.position, Number(entity.archived), entity.trashedAt, entity.deletedAt, entity.createdAt, entity.updatedAt);
  } else if (entity.kind === 'phase') {
    await db.runAsync(`INSERT INTO project_phases(id,project_id,name,prerequisites,budget_eur,spend_eur,position,deleted_at,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET project_id=excluded.project_id,name=excluded.name,prerequisites=excluded.prerequisites,budget_eur=excluded.budget_eur,spend_eur=excluded.spend_eur,position=excluded.position,deleted_at=excluded.deleted_at,updated_at=excluded.updated_at`,
      entity.uuid, entity.projectId, entity.name, entity.prerequisites, entity.budgetEur, entity.spendEur, entity.position, entity.deletedAt, entity.createdAt, entity.updatedAt);
  } else {
    await db.runAsync(`INSERT INTO project_requirements(id,project_id,title,done,value,difficulty,price_eur,position,deleted_at,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET project_id=excluded.project_id,title=excluded.title,done=excluded.done,value=excluded.value,difficulty=excluded.difficulty,price_eur=excluded.price_eur,position=excluded.position,deleted_at=excluded.deleted_at,updated_at=excluded.updated_at`,
      entity.uuid, entity.projectId, entity.title, Number(entity.done), entity.value, entity.difficulty, entity.priceEur, entity.position, entity.deletedAt, entity.createdAt, entity.updatedAt);
  }
  await ensureEntitySyncRow(db, entity.kind, entity.uuid);
}

export async function getPendingProjectEntities(): Promise<PendingEntity[]> {
  return serializeWrite(async () => {
    const db = await getDatabase();
    // Ensure rows exist for any pre-migration local data.
    await db.runAsync(`INSERT OR IGNORE INTO project_sync(kind, uuid) SELECT 'project', id FROM projects`);
    await db.runAsync(`INSERT OR IGNORE INTO project_sync(kind, uuid) SELECT 'phase', id FROM project_phases`);
    await db.runAsync(`INSERT OR IGNORE INTO project_sync(kind, uuid) SELECT 'requirement', id FROM project_requirements`);
    const rows = await db.getAllAsync<ProjectSyncRow>(`SELECT kind, uuid, version, synced_version, remote_revision, base_json FROM project_sync WHERE version > synced_version ORDER BY kind, uuid LIMIT 32`);
    const pending: PendingEntity[] = [];
    let bytes = 0;
    for (const row of rows) {
      const cur = await readEntity(db, row.kind, row.uuid);
      if (!cur) continue;
      const entry: PendingEntity = { kind: row.kind, uuid: row.uuid, version: row.version, baseRevision: row.remote_revision, entity: cur.entity };
      const size = JSON.stringify(entry).length * 3;
      if (pending.length && bytes + size > 1_000_000) break;
      bytes += size;
      pending.push(entry);
    }
    return pending;
  });
}

export function hasPendingProjectEntities() {
  return serializeWrite(async () => !!await (await getDatabase()).getFirstAsync(
    'SELECT 1 FROM project_sync WHERE version > synced_version LIMIT 1',
  ));
}

async function applyRemoteEntity(db: SQLiteDatabase, remote: RemoteEntity, sent?: PendingEntity): Promise<boolean> {
  const cur = await readEntity(db, remote.entity.kind, remote.entity.uuid);
  if (cur && (remote.revision < cur.sync.remote_revision || (remote.revision === cur.sync.remote_revision && !sent))) return false;
  const local = cur?.entity ?? null;
  const base = sent?.entity ?? (cur?.sync.base_json ? parseSyncEntity(JSON.parse(cur.sync.base_json)) : null);
  const dirty = !!cur && cur.sync.version > cur.sync.synced_version;
  const result = local && dirty ? mergeEntities(base, local, remote.entity) : { entity: remote.entity, conflict: null };
  let changed = false;
  if (!local || JSON.stringify(local) !== JSON.stringify(result.entity)) { await writeEntity(db, result.entity); changed = true; }
  // conflict copies: keep local live edit as a duplicated entity only for simple cases; for projects avoid creating orphan IDs automatically except requirement/phase? safest: do not duplicate structural entities, prefer merged entity.
  const clean = JSON.stringify(result.entity) === JSON.stringify(remote.entity) && !result.conflict;
  await ensureEntitySyncRow(db, remote.entity.kind, remote.entity.uuid);
  await db.runAsync(`UPDATE project_sync SET remote_revision = ?, base_json = ?, synced_version = CASE WHEN ? THEN version ELSE synced_version END WHERE kind = ? AND uuid = ?`,
    remote.revision, JSON.stringify(remote.entity), Number(clean), remote.entity.kind, remote.entity.uuid);
  return changed;
}

function projectOrder(records: RemoteEntity[]): RemoteEntity[] {
  const rank = (r: RemoteEntity) => {
    if (r.entity.kind === 'project') return r.entity.parentId ? 1 : 0;
    if (r.entity.kind === 'phase') return 2;
    return 3;
  };
  return [...records].sort((a,b)=>rank(a)-rank(b));
}

export async function applyRemoteProjectPage(owner: string, records: RemoteEntity[], cursor?: number, sent: PendingEntity[] = [], stillAllowed: () => boolean = () => true): Promise<boolean> {
  return serializeWrite(async () => {
    const db = await getDatabase();
    let changed = false;
    await db.withTransactionAsync(async () => {
      if (!stillAllowed() || (await readState(db)).owner !== owner) throw new Error('Cloud access stopped.');
      const ordered = projectOrder(records);
      const pending = [...ordered];
      for (let pass = 0; pass < 4 && pending.length; pass++) {
        for (let i = pending.length - 1; i >= 0; i--) {
          const record = pending[i];
          try {
            changed = await applyRemoteEntity(db, record, sent.find((e) => e.kind === record.entity.kind && e.uuid === record.entity.uuid)) || changed;
            pending.splice(i, 1);
          } catch (e) {
            if (pass === 3) throw e;
          }
        }
      }
      if (cursor !== undefined) await db.runAsync('UPDATE cloud_state SET project_cursor = ? WHERE id = 1 AND project_cursor <= ?', cursor, cursor);
      if (!stillAllowed()) throw new Error('Cloud access stopped.');
    });
    return changed;
  });
}


async function writeNote(db: SQLiteDatabase, note: SyncNote, background = note.background, localItems?: string): Promise<void> {
  const indentation = new Map((JSON.parse(localItems ?? '[]') as SyncNote['items']).map((item) => [item.id, item.indented]));
  const shared = note.sharedStyle && new Set(note.sharedStyle.indentation);
  const items = note.items.map((item) => shared ? { ...item, indented: shared.has(item.id) } : indentation.has(item.id)
    ? { ...item, indented: indentation.get(item.id) } : item);
  await db.runAsync(
    `INSERT INTO notes(uuid, title, body, pinned, archived, created_at, updated_at, deleted_at, kind, items_json, background, position, format_json, shared_style_sync, workspace, project_phase_id, project_default, notebook_section_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(uuid) DO UPDATE SET title=excluded.title, body=excluded.body, pinned=excluded.pinned,
      archived=excluded.archived, updated_at=excluded.updated_at, deleted_at=excluded.deleted_at,
      kind=excluded.kind, items_json=excluded.items_json, background=excluded.background, position=excluded.position,
      format_json=CASE WHEN excluded.shared_style_sync=1 THEN excluded.format_json ELSE notes.format_json END,
      shared_style_sync=MAX(notes.shared_style_sync, excluded.shared_style_sync),
      workspace=excluded.workspace, project_phase_id=excluded.project_phase_id, project_default=excluded.project_default,
      notebook_section_id=excluded.notebook_section_id`,
    note.uuid, note.title, note.body, Number(note.pinned), Number(note.archived), note.createdAt,
     note.updatedAt, note.deletedAt, note.kind, JSON.stringify(items), background, note.position,
     JSON.stringify(note.sharedStyle?.formats ?? {}), Number(!!note.sharedStyle),
     note.workspace ?? 'personal', note.projectPhaseId ?? null, Number(note.projectDefault ?? false), note.notebookSectionId ?? null,
  );
}

async function applyRemote(db: SQLiteDatabase, remote: RemoteNote, sent?: PendingNote): Promise<boolean> {
  const row = await db.getFirstAsync<SyncRow>(`${select} WHERE n.uuid = ?`, remote.note.uuid);
  if (row && (remote.revision < row.remote_revision || (remote.revision === row.remote_revision && !sent))) return false;
  const local = row ? snapshot(row) : null;
  const base = sent?.note ?? (row?.base_json ? parseSyncNote(JSON.parse(row.base_json)) : null);
  const dirty = row && row.version > row.synced_version;
  const result = local && dirty ? mergeNotes(base, local, remote.note) : { note: remote.note, conflict: null };
  if (result.conflict) {
    const uuid = await db.getFirstAsync<{ uuid: string }>(
      `SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
        substr(lower(hex(randomblob(2))), 2) || '-' ||
        substr('89ab', (random() & 3) + 1, 1) || substr(lower(hex(randomblob(2))), 2) ||
        '-' || lower(hex(randomblob(6))) AS uuid`,
    );
    if (!uuid) throw new Error('Could not preserve conflicting edit.');
    const copy = result.conflict;
    await writeNote(db, {
      ...copy, uuid: uuid.uuid, title: `${copy.title.slice(0, 174)} (conflict copy)`,
      deletedAt: null, archived: false,
     }, row?.background ?? copy.background, row?.items_json);
  }
  // Never propagate local filesystem/blob paths, and never erase the local image
  // merely because its portable representation is "default".
  const background = row && /^(file:|blob:|local-image:)/.test(row.background) && result.note.background === 'default' && !result.note.sharedStyle?.color
    ? row.background : result.note.sharedStyle?.color ?? (row && !result.note.sharedStyle
      && portableBackground(row.background) !== row.background && result.note.background === 'default' ? row.background : result.note.background);
  const changed = !local || JSON.stringify(local) !== JSON.stringify(result.note) || !!result.conflict;
   if (!local || JSON.stringify(local) !== JSON.stringify(result.note)) await writeNote(db, result.note, background, row?.items_json);
  const clean = JSON.stringify(result.note) === JSON.stringify(remote.note);
  await db.runAsync(
    `UPDATE note_sync SET remote_revision = ?, base_json = ?,
      synced_version = CASE WHEN ? THEN version ELSE synced_version END WHERE uuid = ?`,
    remote.revision, JSON.stringify(remote.note), Number(clean), remote.note.uuid,
  );
  return changed;
}

interface NotebookSyncRow { kind: SyncNotebookEntity['kind']; uuid: string; version: number; synced_version: number; remote_revision: number; base_json: string | null; }
interface NotebookRow {
  id: string; name: string; parent_id: string | null; position: number; archived: number;
  trashed_at: string | null; deleted_at: string | null; created_at: string; updated_at: string;
}
interface NotebookSectionRow {
  id: string; notebook_id: string; name: string; color: string; position: number;
  deleted_at: string | null; created_at: string; updated_at: string;
}

function notebookSnapshot(row: NotebookRow): SyncNotebookEntity {
  return parseSyncNotebookEntity({ kind: 'notebook', uuid: row.id, name: row.name ?? '', parentId: row.parent_id ?? null,
    position: Number(row.position ?? 0), archived: row.archived === 1, trashedAt: row.trashed_at ?? null,
    deletedAt: row.deleted_at ?? null, createdAt: row.created_at, updatedAt: row.updated_at });
}
function notebookSectionSnapshot(row: NotebookSectionRow): SyncNotebookEntity {
  return parseSyncNotebookEntity({ kind: 'notebook_section', uuid: row.id, notebookId: row.notebook_id,
    name: row.name ?? '', color: row.color ?? '#638645', position: Number(row.position ?? 0),
    deletedAt: row.deleted_at ?? null, createdAt: row.created_at, updatedAt: row.updated_at });
}

async function readNotebookEntity(db: SQLiteDatabase, kind: SyncNotebookEntity['kind'], uuid: string): Promise<{ entity: SyncNotebookEntity; sync: NotebookSyncRow } | null> {
  const sync = await db.getFirstAsync<NotebookSyncRow>('SELECT kind, uuid, version, synced_version, remote_revision, base_json FROM notebook_sync WHERE kind = ? AND uuid = ?', kind, uuid);
  if (!sync) return null;
  if (kind === 'notebook') {
    const row = await db.getFirstAsync<NotebookRow>('SELECT id, name, parent_id, position, archived, trashed_at, deleted_at, created_at, updated_at FROM notebooks WHERE id = ?', uuid);
    return row ? { entity: notebookSnapshot(row), sync } : null;
  }
  const row = await db.getFirstAsync<NotebookSectionRow>('SELECT id, notebook_id, name, color, position, deleted_at, created_at, updated_at FROM notebook_sections WHERE id = ?', uuid);
  return row ? { entity: notebookSectionSnapshot(row), sync } : null;
}

async function ensureNotebookSyncRow(db: SQLiteDatabase, kind: SyncNotebookEntity['kind'], uuid: string): Promise<void> {
  await db.runAsync('INSERT OR IGNORE INTO notebook_sync(kind, uuid) VALUES (?, ?)', kind, uuid);
}

async function writeNotebookEntity(db: SQLiteDatabase, entity: SyncNotebookEntity): Promise<void> {
  // An INSERT ... ON CONFLICT DO UPDATE applies its conflict algorithm to statements
  // inside triggers. That turns the trigger's INSERT OR IGNORE into a duplicate-key
  // error, so use an explicit UPDATE/INSERT for remote writes.
  const table = entity.kind === 'notebook' ? 'notebooks' : 'notebook_sections';
  const existing = await db.getFirstAsync<{ id: string }>(`SELECT id FROM ${table} WHERE id = ?`, entity.uuid);
  if (entity.kind === 'notebook') {
    if (existing) {
      await db.runAsync(`UPDATE notebooks SET name=?,parent_id=?,position=?,archived=?,trashed_at=?,deleted_at=?,updated_at=? WHERE id=?`,
        entity.name, entity.parentId, entity.position, Number(entity.archived), entity.trashedAt,
        entity.deletedAt, entity.updatedAt, entity.uuid);
    } else {
      await db.runAsync(`INSERT INTO notebooks(id,name,parent_id,position,archived,trashed_at,deleted_at,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?)`,
        entity.uuid, entity.name, entity.parentId, entity.position, Number(entity.archived), entity.trashedAt,
        entity.deletedAt, entity.createdAt, entity.updatedAt);
    }
  } else if (existing) {
    await db.runAsync(`UPDATE notebook_sections SET notebook_id=?,name=?,color=?,position=?,deleted_at=?,updated_at=? WHERE id=?`,
      entity.notebookId, entity.name, entity.color, entity.position, entity.deletedAt, entity.updatedAt, entity.uuid);
  } else {
    await db.runAsync(`INSERT INTO notebook_sections(id,notebook_id,name,color,position,deleted_at,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?)`,
      entity.uuid, entity.notebookId, entity.name, entity.color, entity.position, entity.deletedAt,
      entity.createdAt, entity.updatedAt);
  }
  await ensureNotebookSyncRow(db, entity.kind, entity.uuid);
}

export async function getPendingNotebookEntities(): Promise<PendingNotebookEntity[]> {
  return serializeWrite(async () => {
    const db = await getDatabase();
    await db.runAsync(`INSERT OR IGNORE INTO notebook_sync(kind, uuid) SELECT 'notebook', id FROM notebooks`);
    await db.runAsync(`INSERT OR IGNORE INTO notebook_sync(kind, uuid) SELECT 'notebook_section', id FROM notebook_sections`);
    const rows = await db.getAllAsync<NotebookSyncRow>('SELECT kind, uuid, version, synced_version, remote_revision, base_json FROM notebook_sync WHERE version > synced_version ORDER BY kind, uuid LIMIT 32');
    const pending: PendingNotebookEntity[] = [];
    let bytes = 0;
    for (const row of rows) {
      const cur = await readNotebookEntity(db, row.kind, row.uuid);
      if (!cur) continue;
      const entry: PendingNotebookEntity = { kind: row.kind, uuid: row.uuid, version: row.version, baseRevision: row.remote_revision, entity: cur.entity };
      const size = JSON.stringify(entry).length * 3;
      if (pending.length && bytes + size > 1_000_000) break;
      bytes += size;
      pending.push(entry);
    }
    return pending;
  });
}

export function hasPendingNotebookEntities() {
  return serializeWrite(async () => !!await (await getDatabase()).getFirstAsync(
    'SELECT 1 FROM notebook_sync WHERE version > synced_version LIMIT 1',
  ));
}

async function applyRemoteNotebookEntity(db: SQLiteDatabase, remote: RemoteNotebookEntity, sent?: PendingNotebookEntity): Promise<boolean> {
  const cur = await readNotebookEntity(db, remote.entity.kind, remote.entity.uuid);
  if (cur && (remote.revision < cur.sync.remote_revision || (remote.revision === cur.sync.remote_revision && !sent))) return false;
  const local = cur?.entity ?? null;
  const base = sent?.entity ?? (cur?.sync.base_json ? parseSyncNotebookEntity(JSON.parse(cur.sync.base_json)) : null);
  const dirty = !!cur && cur.sync.version > cur.sync.synced_version;
  const result = local && dirty ? mergeNotebookEntities(base, local, remote.entity) : { entity: remote.entity, conflict: null };
  let changed = false;
  if (!local || JSON.stringify(local) !== JSON.stringify(result.entity)) {
    await writeNotebookEntity(db, result.entity);
    changed = true;
  }
  const clean = JSON.stringify(result.entity) === JSON.stringify(remote.entity);
  await ensureNotebookSyncRow(db, remote.entity.kind, remote.entity.uuid);
  await db.runAsync(`UPDATE notebook_sync SET remote_revision = ?, base_json = ?,
    synced_version = CASE WHEN ? THEN version ELSE synced_version END WHERE kind = ? AND uuid = ?`,
  remote.revision, JSON.stringify(remote.entity), Number(clean), remote.entity.kind, remote.entity.uuid);
  return changed;
}

/** Parents must precede sections so foreign keys resolve inside one transaction. */
function notebookOrder(records: RemoteNotebookEntity[]): RemoteNotebookEntity[] {
  const rank = (record: RemoteNotebookEntity) => record.entity.kind === 'notebook' ? (record.entity.parentId ? 1 : 0) : 2;
  return [...records].sort((a, b) => rank(a) - rank(b));
}

export async function applyRemoteNotebookPage(
  owner: string, records: RemoteNotebookEntity[], cursor?: number, sent: PendingNotebookEntity[] = [],
  stillAllowed: () => boolean = () => true,
): Promise<boolean> {
  return serializeWrite(async () => {
    const db = await getDatabase();
    let changed = false;
    await db.withTransactionAsync(async () => {
      if (!stillAllowed() || (await readState(db)).owner !== owner) throw new Error('Cloud access stopped.');
      const pending = notebookOrder(records);
      for (let pass = 0; pass < 4 && pending.length; pass++) {
        for (let i = pending.length - 1; i >= 0; i--) {
          const record = pending[i];
          try {
            changed = await applyRemoteNotebookEntity(db, record, sent.find((e) => e.kind === record.entity.kind && e.uuid === record.entity.uuid)) || changed;
            pending.splice(i, 1);
          } catch (e) {
            if (pass === 3) throw e;
          }
        }
      }
      if (cursor !== undefined) await db.runAsync('UPDATE cloud_state SET notebook_cursor = ? WHERE id = 1 AND notebook_cursor <= ?', cursor, cursor);
      if (!stillAllowed()) throw new Error('Cloud access stopped.');
    });
    return changed;
  });
}

/** Cursor, shadows, conflict copies and note writes commit together or not at all. */
export async function applyRemotePage(
  owner: string, records: RemoteNote[], cursor?: number, sent: PendingNote[] = [],
  stillAllowed: () => boolean = () => true,
): Promise<boolean> {
  return serializeWrite(async () => {
    const db = await getDatabase();
    let changed = false;
    await db.withTransactionAsync(async () => {
      if (!stillAllowed() || (await readState(db)).owner !== owner) throw new Error('Cloud access stopped.');
      for (const record of records) {
        changed = await applyRemote(db, record, sent.find((entry) => entry.note.uuid === record.note.uuid)) || changed;
      }
      if (cursor !== undefined) await db.runAsync('UPDATE cloud_state SET cursor = ? WHERE id = 1 AND cursor <= ?', cursor, cursor);
      if (!stillAllowed()) throw new Error('Cloud access stopped.');
    });
    return changed;
  });
}
