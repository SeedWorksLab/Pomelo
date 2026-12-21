import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { applyMigrations } from '../../src/database/database';
import { MIGRATIONS } from '../../src/database/migrations';
import { createNote, getNote } from '../../src/database/notes';
import type { CanvasDoc } from '../../src/models/note';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

function adapter(sqlite: DatabaseSync): SQLiteDatabase {
  return {
    execAsync: async (sql: string) => { sqlite.exec(sql); },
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
    closeAsync: async () => {},
  } as unknown as SQLiteDatabase;
}

function applyUntil(sqlite: DatabaseSync, id: number, skip: number[] = []) {
  for (const migration of MIGRATIONS) {
    if (migration.id > id) break;
    if (skip.includes(migration.id)) continue;
    sqlite.exec(migration.sql);
  }
  sqlite.exec(`PRAGMA user_version = ${id}`);
}

function hasColumn(sqlite: DatabaseSync, name: string) {
  return sqlite.prepare('PRAGMA table_info(notes)').all()
    .some((column) => (column as { name: string }).name === name);
}

it('repairs a database that skipped the canvas migration so canvas notes can be saved', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    // Migration 12 had already reached this database before migration 11 existed.
    applyUntil(sqlite, 12, [11]);
    expect(hasColumn(sqlite, 'canvas_json')).toBe(false);
    sqlite.prepare(`INSERT INTO notes(uuid, title, body, created_at, updated_at)
      VALUES ('old', 'Existing', 'Keep me', '2026-01-01', '2026-01-01')`).run();

    await applyMigrations(adapter(sqlite), 12);

    expect(hasColumn(sqlite, 'canvas_json')).toBe(true);
    expect(sqlite.prepare('PRAGMA user_version').get()).toMatchObject({ user_version: MIGRATIONS.length });
    expect(sqlite.prepare('SELECT title, canvas_json FROM notes WHERE uuid = ?').get('old'))
      .toEqual({ title: 'Existing', canvas_json: '' });

    const db = adapter(sqlite);
    const doc: CanvasDoc = { version: 1, strokes: [{ id: 's1', tool: 'pen', color: '#2F332B', width: 4,
      points: [{ x: 0, y: 0, p: 1 }, { x: 10, y: 10, p: 1 }] }] , texts: [] };
    const uuid = await createNote({ kind: 'canvas', title: 'Drawing', body: '', canvas: doc }, db);
    expect((await getNote(uuid, db))?.canvas).toEqual(doc);
    expect(sqlite.prepare("SELECT kind FROM notes WHERE uuid = ?").get(uuid)).toEqual({ kind: 'canvas' });
  } finally { sqlite.close(); }
});

it('does not rebuild a table that already carries canvas drawings', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    applyUntil(sqlite, 11);
    expect(hasColumn(sqlite, 'canvas_json')).toBe(true);
    const doc: CanvasDoc = { version: 1, strokes: [{ id: 's1', tool: 'marker', color: '#5D7A43', width: 7,
      points: [{ x: 3, y: 4, p: 0.5 }] }], texts: [] };
    sqlite.prepare(`INSERT INTO notes(uuid, title, body, created_at, updated_at, kind, canvas_json)
      VALUES ('drawn', 'Saved drawing', '', '2026-01-01', '2026-01-01', 'canvas', ?)`)
      .run(JSON.stringify(doc));

    await applyMigrations(adapter(sqlite), 11);

    expect(sqlite.prepare('SELECT canvas_json FROM notes WHERE uuid = ?').get('drawn'))
      .toEqual({ canvas_json: JSON.stringify(doc) });
    expect(sqlite.prepare('PRAGMA user_version').get()).toMatchObject({ user_version: MIGRATIONS.length });
  } finally { sqlite.close(); }
});

it('replaces web-fragile conflict-clause sync triggers', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    applyUntil(sqlite, 13);

    await applyMigrations(adapter(sqlite), 13);

    const triggers = sqlite.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name LIKE '%sync_%'").all() as {
      name: string; sql: string;
    }[];
    expect(triggers).toHaveLength(12);
    for (const trigger of triggers) expect(trigger.sql).not.toContain('OR IGNORE');
  } finally { sqlite.close(); }
});

it('queues existing trashed notes for the first trash-state sync', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    applyUntil(sqlite, 14);
    const stamp = '2026-12-19T12:00:00.000Z';
    sqlite.prepare(`INSERT INTO notes(uuid, title, body, created_at, updated_at, trashed_at)
      VALUES ('trashed', 'Old trash', '', ?, ?, ?)`).run(stamp, stamp, stamp);
    sqlite.prepare('UPDATE note_sync SET synced_version = version WHERE uuid = ?').run('trashed');

    await applyMigrations(adapter(sqlite), 14);

    expect(sqlite.prepare('SELECT version, synced_version FROM note_sync WHERE uuid = ?').get('trashed'))
      .toEqual({ version: 2, synced_version: 1 });
    expect(sqlite.prepare('PRAGMA user_version').get()).toMatchObject({ user_version: MIGRATIONS.length });
  } finally { sqlite.close(); }
});

it('forces one note re-pull without disturbing pending local edits', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    applyUntil(sqlite, 15);
    sqlite.exec(`INSERT INTO notes(uuid, title, body, created_at, updated_at) VALUES
      ('clean', 'Clean', '', '2026-01-01', '2026-01-01'),
      ('dirty', 'Dirty', '', '2026-01-01', '2026-01-01')`);
    sqlite.prepare('UPDATE cloud_state SET cursor = ? WHERE id = 1').run(42);
    sqlite.prepare('UPDATE note_sync SET remote_revision = ?, synced_version = version WHERE uuid = ?').run(7, 'clean');
    sqlite.prepare('UPDATE note_sync SET remote_revision = ?, version = 3, synced_version = 2 WHERE uuid = ?').run(9, 'dirty');

    await applyMigrations(adapter(sqlite), 15);

    expect(sqlite.prepare('SELECT cursor FROM cloud_state WHERE id = 1').get()).toEqual({ cursor: 0 });
    expect(sqlite.prepare('SELECT remote_revision FROM note_sync WHERE uuid = ?').get('clean'))
      .toEqual({ remote_revision: 0 });
    expect(sqlite.prepare('SELECT remote_revision FROM note_sync WHERE uuid = ?').get('dirty'))
      .toEqual({ remote_revision: 9 });
    expect(sqlite.prepare('PRAGMA user_version').get()).toMatchObject({ user_version: MIGRATIONS.length });
  } finally { sqlite.close(); }
});
