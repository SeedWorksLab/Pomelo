import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { MIGRATIONS } from '../../src/database/migrations';
import { getDatabase } from '../../src/database/database';
import { applyRemotePage, getPendingNotes } from '../../src/database/cloud-sync';
import { getNotes, setNoteTrashed } from '../../src/database/notes';
import { parseSyncNote } from '../../src/cloud/validation';

jest.mock('../../src/database/database', () => ({ getDatabase: jest.fn() }));

let sqlite: DatabaseSync;
let db: SQLiteDatabase;

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  for (const migration of MIGRATIONS) sqlite.exec(migration.sql);
  db = {
    getFirstAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: (string | number | null)[]) =>
      sqlite.prepare(sql).run(...params),
    execAsync: async (sql: string) => { sqlite.exec(sql); },
    withTransactionAsync: async (work: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try { await work(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  } as unknown as SQLiteDatabase;
  jest.mocked(getDatabase).mockResolvedValue(db);
  sqlite.prepare('UPDATE cloud_state SET owner = ? WHERE id = 1').run('owner');
});

afterEach(() => sqlite.close());

const uuid = '9a788c1e-361b-420c-95ec-23c3ea02bbf5';
const stamp = '2026-01-01T00:00:00.000Z';

function seedCleanNote() {
  sqlite.prepare(`INSERT INTO notes(uuid, title, body, created_at, updated_at, kind)
    VALUES (?, 'Shopping', 'Milk', ?, ?, 'text')`).run(uuid, stamp, stamp);
  sqlite.prepare('UPDATE note_sync SET synced_version = version WHERE uuid = ?').run(uuid);
}

it('includes a local trash change in the pending sync payload', async () => {
  seedCleanNote();

  await setNoteTrashed(uuid, true, db);
  const pending = await getPendingNotes();

  expect(pending).toHaveLength(1);
  expect(pending[0].note.trashedAt).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
  expect(sqlite.prepare('SELECT trashed_at FROM notes WHERE uuid = ?').get(uuid)).toMatchObject({
    trashed_at: pending[0].note.trashedAt,
  });
});

it('moves a note to trash when another device trashes it', async () => {
  seedCleanNote();
  const trashedAt = new Date().toISOString();
  const note = parseSyncNote({
    uuid, title: 'Shopping', body: 'Milk', pinned: false, archived: false,
    createdAt: stamp, updatedAt: trashedAt, deletedAt: null, trashedAt,
    kind: 'text', items: [], background: 'default', position: 0,
  });

  await expect(applyRemotePage('owner', [{ revision: 1, note }])).resolves.toBe(true);

  expect(sqlite.prepare('SELECT trashed_at FROM notes WHERE uuid = ?').get(uuid)).toEqual({ trashed_at: trashedAt });
  expect((await getNotes('trash', '', 0, db)).map((entry) => entry.uuid)).toEqual([uuid]);
  expect((await getNotes(false, '', 0, db)).map((entry) => entry.uuid)).toEqual([]);
});

it('keeps trash state out of the payload for a tombstone', () => {
  const note = parseSyncNote({
    uuid, title: 'Shopping', body: 'Milk', pinned: false, archived: false,
    createdAt: stamp, updatedAt: stamp, deletedAt: stamp, trashedAt: stamp,
    kind: 'text', items: [], background: 'default', position: 0,
  });

  expect(note.trashedAt).toBeNull();
});
