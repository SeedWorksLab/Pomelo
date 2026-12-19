import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { MIGRATIONS } from '../../src/database/migrations';
import { getDatabase } from '../../src/database/database';
import { applyRemotePage } from '../../src/database/cloud-sync';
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
    withTransactionAsync: async (work: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try { await work(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  } as unknown as SQLiteDatabase;
  jest.mocked(getDatabase).mockResolvedValue(db);
});

afterEach(() => sqlite.close());

it('applies a remote canvas note without breaking the local sync journal', async () => {
  const uuid = '33333333-3333-4333-8333-333333333333';
  sqlite.prepare(`INSERT INTO notes(uuid, title, body, created_at, updated_at, kind)
    VALUES (?, 'Local', '', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'text')`).run(uuid);
  sqlite.prepare('UPDATE note_sync SET synced_version = version WHERE uuid = ?').run(uuid);
  sqlite.prepare('UPDATE cloud_state SET owner = ? WHERE id = 1').run('owner');

  const canvas = {
    version: 1 as const,
    strokes: [{ id: 's1', tool: 'pen' as const, color: '#2F332B', width: 4, points: [{ x: 0, y: 0, p: 0.5 }] }],
    texts: [{ id: 't1', x: 10, y: 20, width: 200, text: 'Sketch caption', color: '#2F332B', fontSize: 22 }],
  };
  const note = parseSyncNote({
    uuid, title: 'Remote sketch', body: 'Sketch caption', pinned: false, archived: false,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', deletedAt: null,
    kind: 'canvas', items: [], background: 'default', position: 0, canvas,
  });

  await expect(applyRemotePage('owner', [{ revision: 1, note }])).resolves.toBe(true);

  expect(sqlite.prepare('SELECT kind, title, body, canvas_json FROM notes WHERE uuid = ?').get(uuid))
    .toEqual({ kind: 'canvas', title: 'Remote sketch', body: 'Sketch caption', canvas_json: JSON.stringify(canvas) });
  expect(sqlite.prepare('SELECT version, synced_version, remote_revision FROM note_sync WHERE uuid = ?').get(uuid))
    .toEqual({ version: 2, synced_version: 2, remote_revision: 1 });
});
