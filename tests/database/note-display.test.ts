import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { MIGRATIONS } from '../../src/database/migrations';
import { loadNoteDisplayModes, saveNoteDisplayMode, savePreferences } from '../../src/database/preferences';
import { getNotes } from '../../src/database/notes';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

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
  } as unknown as SQLiteDatabase;
});

afterEach(() => sqlite.close());

it('stores a separate display mode for every view without touching notes or appearance', async () => {
  expect(await loadNoteDisplayModes(db)).toEqual({});
  await savePreferences({ mode: 'system', cutoff: 5, defaultWorkspace: 'personal', scheme: 'pomelo' }, db);
  await saveNoteDisplayMode('notes', 'compact', db);
  await saveNoteDisplayMode('project:a', 'comfortable', db);
  await saveNoteDisplayMode('notebook:b', 'super-compact', db);
  expect(await loadNoteDisplayModes(db)).toEqual({
    notes: 'compact', 'project:a': 'comfortable', 'notebook:b': 'super-compact',
  });
  expect(sqlite.prepare('SELECT key FROM preferences ORDER BY key').all()).toEqual([
    { key: 'appearance' }, { key: 'note-display-modes' },
  ]);
  expect(await getNotes(false, '', 0, db)).toEqual([]);
});

it('updates one view without losing the others', async () => {
  await saveNoteDisplayMode('notes', 'compact', db);
  await saveNoteDisplayMode('notebook:b', 'super-compact', db);
  await saveNoteDisplayMode('notes', 'comfortable', db);
  expect(await loadNoteDisplayModes(db)).toEqual({ notes: 'comfortable', 'notebook:b': 'super-compact' });
});

it('rejects invalid view keys and display modes', async () => {
  await expect(saveNoteDisplayMode('settings' as never, 'compact', db)).rejects.toThrow();
  await expect(saveNoteDisplayMode('project:' as never, 'compact', db)).rejects.toThrow();
  await expect(saveNoteDisplayMode('notes', 'rows' as never, db)).rejects.toThrow();
  expect(await loadNoteDisplayModes(db)).toEqual({});
});

it('ignores untrusted values restored from local storage', async () => {
  sqlite.prepare('INSERT INTO preferences(key, value) VALUES (?, ?)')
    .run('note-display-modes', '{"notes":"compact","settings":"super-compact","project:x":"rows","notebook:y":"super-compact"}');
  expect(await loadNoteDisplayModes(db)).toEqual({ notes: 'compact', 'notebook:y': 'super-compact' });
  sqlite.prepare('UPDATE preferences SET value = ? WHERE key = ?').run('[]', 'note-display-modes');
  expect(await loadNoteDisplayModes(db)).toEqual({});
});
