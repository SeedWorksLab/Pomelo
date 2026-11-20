import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { MIGRATIONS } from '../../src/database/migrations';
import { createNote, getNote, getNotes, setNoteFlag, updateNote } from '../../src/database/notes';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

let sqlite: DatabaseSync;
let db: SQLiteDatabase;

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  for (const migration of MIGRATIONS) sqlite.exec(migration.sql);
  // Exercise repository SQL against real SQLite; the app uses Expo's async API.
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

it('reruns migration SQL safely and enforces boolean constraints', () => {
  for (const migration of MIGRATIONS) sqlite.exec(migration.sql);
  expect(() => sqlite.exec(`INSERT INTO notes
    (uuid, title, body, pinned, created_at, updated_at)
    VALUES ('bad', '', '', 2, '', '')`)).toThrow();
});

it('creates stable UUID v4 notes, preserves text and updates the same record', async () => {
  const uuid = await createNote({ title: '  Idea ', body: 'Line one\nLine two' }, db);
  expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const original = await getNote(uuid, db);
  expect(original).toMatchObject({
    uuid, title: '  Idea ', body: 'Line one\nLine two', pinned: false, archived: false, deletedAt: null,
  });
  expect(original?.createdAt).toMatch(/Z$/);
  await updateNote(uuid, { title: 'Revised', body: 'New text' }, db);
  expect(await getNote(uuid, db)).toMatchObject({
    uuid, title: 'Revised', body: 'New text', createdAt: original?.createdAt,
  });
});

it('rejects invalid input before persisting it and reports missing updates', async () => {
  await expect(createNote({ title: '', body: '' }, db)).rejects.toThrow();
  await expect(updateNote('missing', { title: 'Text', body: '' }, db)).rejects.toThrow();
  await expect(setNoteFlag('missing', 'pinned', true, db)).rejects.toThrow();
  expect(await getNote('missing', db)).toBeNull();
  expect(await getNotes(false, '', 0, db)).toEqual([]);
});

it('pins, archives and restores notes and excludes soft-deleted notes', async () => {
  const first = await createNote({ title: 'First', body: '' }, db);
  const second = await createNote({ title: 'Second', body: '' }, db);
  await setNoteFlag(first, 'pinned', true, db);
  expect((await getNotes(false, '', 0, db))[0].uuid).toBe(first);
  await setNoteFlag(first, 'archived', true, db);
  expect((await getNotes(false, '', 0, db)).map((note) => note.uuid)).toEqual([second]);
  expect((await getNotes(true, '', 0, db)).map((note) => note.uuid)).toEqual([first]);
  await setNoteFlag(first, 'archived', false, db);
  expect((await getNotes(true, '', 0, db))).toEqual([]);
  sqlite.prepare('UPDATE notes SET deleted_at = ? WHERE uuid = ?').run('2026-01-01T00:00:00.000Z', first);
  expect(await getNote(first, db)).toBeNull();
  expect((await getNotes(false, '', 0, db)).map((note) => note.uuid)).toEqual([second]);
});

it('searches title and body literally without wildcard or SQL injection', async () => {
  await createNote({ title: '100%_done\\', body: 'private body phrase' }, db);
  await createNote({ title: 'Other', body: 'plain' }, db);
  expect(await getNotes(false, '100%_', 0, db)).toHaveLength(1);
  expect(await getNotes(false, 'BODY PHRASE', 0, db)).toHaveLength(1);
  expect(await getNotes(false, '\\', 0, db)).toHaveLength(1);
  expect(await getNotes(false, "' OR 1=1 --", 0, db)).toHaveLength(0);
});

it('pages deterministic results and bounds list previews without truncating stored notes', async () => {
  for (let index = 0; index < 42; index += 1) {
    await createNote({ title: `Note ${index}`, body: 'a'.repeat(500) }, db);
  }
  const firstPage = await getNotes(false, '', 0, db);
  const secondPage = await getNotes(false, '', 40, db);
  expect(firstPage).toHaveLength(40);
  expect(secondPage).toHaveLength(2);
  expect(new Set([...firstPage, ...secondPage].map((note) => note.uuid)).size).toBe(42);
  expect(firstPage[0].preview).toHaveLength(280);
  expect((await getNote(firstPage[0].uuid, db))?.body).toHaveLength(500);
});
