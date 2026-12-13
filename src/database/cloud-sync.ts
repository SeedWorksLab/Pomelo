import type { SQLiteDatabase } from 'expo-sqlite';
import { getDatabase } from './database';
import { serializeWrite } from './write-queue';
import { mergeNotes, type PendingNote, type RemoteNote, type SyncNote } from '../cloud/sync-model';
import { parseSyncNote } from '../cloud/validation';
import { SEED_CLOUD_ORIGIN } from '../cloud/network-policy';
import { buildSharedStyle } from '../cloud/shared-style';
import { utf8ByteLength } from '../services/text-bytes';

const USAGE_REPORT_KEY = 'seed_usage_report_at';

interface StoredNoteRow {
  uuid: string; title: string; body: string; pinned: number; archived: number;
  created_at: string; updated_at: string; deleted_at: string | null;
  kind: SyncNote['kind']; items_json: string; background: string; position: number;
  shared_style_sync: number; format_json: string;
}
interface SyncRow extends StoredNoteRow {
  version: number; synced_version: number; remote_revision: number; base_json: string | null;
}
const columns = 'n.*, s.version, s.synced_version, s.remote_revision, s.base_json';
const select = `SELECT ${columns} FROM notes n JOIN note_sync s ON s.uuid = n.uuid`;
const portableBackground = (value: string) =>
  ['default', 'peach', 'mint', 'lavender', 'lemon', 'pomelo', 'citrus'].includes(value) ? value : 'default';
function snapshot(row: StoredNoteRow): SyncNote {
  const items = JSON.parse(row.items_json) as SyncNote['items'];
  return parseSyncNote({
    uuid: row.uuid, title: row.title, body: row.body, pinned: row.pinned === 1, archived: row.archived === 1,
    createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at,
    kind: row.kind, items, background: portableBackground(row.background), position: row.position,
    ...(row.shared_style_sync === 1 && !row.deleted_at ? { sharedStyle: buildSharedStyle({
      items, background: row.background, formats: JSON.parse(row.format_json),
    }) } : {}),
  });
}

async function readState(db: SQLiteDatabase): Promise<{ owner: string | null; cursor: number; enabled: number }> {
  const row = await db.getFirstAsync<{ owner: string | null; cursor: number; enabled: number }>('SELECT owner, cursor, enabled FROM cloud_state WHERE id = 1');
  if (!row) throw new Error('Cloud state unavailable.');
  return row;
}

export async function getCloudState(): Promise<{ owner: string | null; cursor: number; enabled: number }> {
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

async function writeNote(db: SQLiteDatabase, note: SyncNote, background = note.background, localItems?: string): Promise<void> {
  const indentation = new Map((JSON.parse(localItems ?? '[]') as SyncNote['items']).map((item) => [item.id, item.indented]));
  const shared = note.sharedStyle && new Set(note.sharedStyle.indentation);
  const items = note.items.map((item) => shared ? { ...item, indented: shared.has(item.id) } : indentation.has(item.id)
    ? { ...item, indented: indentation.get(item.id) } : item);
  await db.runAsync(
    `INSERT INTO notes(uuid, title, body, pinned, archived, created_at, updated_at, deleted_at, kind, items_json, background, position, format_json, shared_style_sync)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(uuid) DO UPDATE SET title=excluded.title, body=excluded.body, pinned=excluded.pinned,
      archived=excluded.archived, updated_at=excluded.updated_at, deleted_at=excluded.deleted_at,
      kind=excluded.kind, items_json=excluded.items_json, background=excluded.background, position=excluded.position,
      format_json=CASE WHEN excluded.shared_style_sync=1 THEN excluded.format_json ELSE notes.format_json END,
      shared_style_sync=MAX(notes.shared_style_sync, excluded.shared_style_sync)`,
    note.uuid, note.title, note.body, Number(note.pinned), Number(note.archived), note.createdAt,
     note.updatedAt, note.deletedAt, note.kind, JSON.stringify(items), background, note.position,
     JSON.stringify(note.sharedStyle?.formats ?? {}), Number(!!note.sharedStyle),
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
