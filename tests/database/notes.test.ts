import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { MIGRATIONS } from '../../src/database/migrations';
import { createNote, deleteNote, eraseTrashedNote, eraseTrashedNotes, getNote, getNotes, moveNote, purgeExpiredTrash, setNoteFlag, setNotesFlag, setNotesTrashed, setNoteTrashed, updateNote } from '../../src/database/notes';
import { createLabel, getLabels } from '../../src/database/labels';
import { defaultPreferences, loadPreferences, savePreferences } from '../../src/database/preferences';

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

it('filters by label across active and archived notes and preserves formatting', async () => {
  await expect(createLabel(' ', '#123456', db)).rejects.toThrow();
  await expect(createLabel('Work', 'invalid', db)).rejects.toThrow();
  await createLabel(' Work ', '#123456', db);
  const [label] = await getLabels(db);
  expect(label).toMatchObject({ name: 'Work', color: '#123456' });
  const formats = { body: { bold: true, color: '#123456' }, 'paragraph:1': { italic: true } };
  const id = await createNote({ title: 'Archived work', body: 'Private text', labelId: label.id, formats }, db);
  await setNoteFlag(id, 'archived', true, db);
  await createNote({ title: 'Unlabeled work', body: '' }, db);
  const notes = await getNotes({ labelId: label.id }, 'work', 0, db);
  expect(notes.map((note) => note.uuid)).toEqual([id]);
  expect(notes[0].formats?.body).toEqual(formats.body);
  expect(notes[0].formats?.['paragraph:1']).toEqual(formats['paragraph:1']);
  expect((await getNote(id, db))?.formats).toEqual(formats);
});

it('restores trash to the original archive and removes expired or immediately deleted content', async () => {
  const id = await createNote({ title: 'Archived', body: 'Private content' }, db);
  await setNoteFlag(id, 'archived', true, db);
  await setNoteTrashed(id, true, db);
  expect(await getNote(id, db)).toBeNull();
  expect(await getNotes(true, '', 0, db)).toEqual([]);
  expect((await getNotes('trash', '', 0, db)).map((note) => note.uuid)).toEqual([id]);
  await setNoteTrashed(id, false, db);
  expect((await getNotes(true, '', 0, db)).map((note) => note.uuid)).toEqual([id]);

  const now = new Date('2026-03-31T12:00:00.000Z');
  const other = await createNote({ title: 'Recent', body: 'Keep until erased' }, db);
  sqlite.prepare('UPDATE notes SET trashed_at = ? WHERE uuid = ?').run('2026-03-01T12:00:00.000Z', id);
  sqlite.prepare('UPDATE notes SET trashed_at = ? WHERE uuid = ?').run('2026-03-01T12:00:00.001Z', other);
  await purgeExpiredTrash(now, db);
  expect(sqlite.prepare('SELECT body, deleted_at FROM notes WHERE uuid = ?').get(id))
    .toMatchObject({ body: '', deleted_at: now.toISOString() });
  expect(sqlite.prepare('SELECT body, deleted_at FROM notes WHERE uuid = ?').get(other))
    .toMatchObject({ body: 'Keep until erased', deleted_at: null });
  await eraseTrashedNote(other, db);
  expect(await getNotes('trash', '', 0, db)).toEqual([]);
  expect(sqlite.prepare('SELECT body FROM notes WHERE uuid = ?').get(other)).toMatchObject({ body: '' });
});

it('bulk-updates selected notes', async () => {
  const a = await createNote({ title: 'A', body: '' }, db);
  const b = await createNote({ title: 'B', body: '' }, db);
  const c = await createNote({ title: 'C', body: '' }, db);

  await setNotesFlag([a, b], 'pinned', true, db);
  expect((await getNote(a, db))?.pinned).toBe(true);
  expect((await getNote(b, db))?.pinned).toBe(true);
  expect((await getNote(c, db))?.pinned).toBe(false);

  await setNotesFlag([a, b], 'archived', true, db);
  expect((await getNote(a, db))?.archived).toBe(true);
  expect((await getNote(c, db))?.archived).toBe(false);

  await setNotesTrashed([a, c], true, db);
  expect((await getNotes('trash', '', 0, db)).map((note) => note.uuid).sort()).toEqual([a, c].sort());
  expect((await getNotes(true, '', 0, db)).map((note) => note.uuid)).toEqual([b]);

  await eraseTrashedNotes([a, c], db);
  expect(await getNotes('trash', '', 0, db)).toEqual([]);
  expect(sqlite.prepare('SELECT deleted_at FROM notes WHERE uuid = ?').get(a)).toMatchObject({ deleted_at: expect.any(String) });
  expect(sqlite.prepare('SELECT body FROM notes WHERE uuid = ?').get(a)).toMatchObject({ body: '' });

  await eraseTrashedNotes([a, c], db);
  expect(await getNotes('trash', '', 0, db)).toEqual([]);
  expect(sqlite.prepare('SELECT deleted_at FROM notes WHERE uuid = ?').get(a)).toMatchObject({ deleted_at: expect.any(String) });
  expect(sqlite.prepare('SELECT body FROM notes WHERE uuid = ?').get(a)).toMatchObject({ body: '' });
});

it('persists appearance settings and validates restored values', async () => {
  expect(await loadPreferences(db)).toEqual(defaultPreferences);
  await savePreferences({ mode: 'dark', cutoff: 8, defaultWorkspace: 'work', scheme: 'lagoon' }, db);
  expect(await loadPreferences(db)).toEqual({ mode: 'dark', cutoff: 8, defaultWorkspace: 'work', scheme: 'lagoon' });
  await savePreferences({ mode: 'light', cutoff: 3, defaultWorkspace: 'personal', scheme: 'berry' }, db);
  expect(await loadPreferences(db)).toEqual({ mode: 'light', cutoff: 3, defaultWorkspace: 'personal', scheme: 'berry' });
  sqlite.prepare('UPDATE preferences SET value = ?').run('{"mode":"unexpected","cutoff":900,"scheme":"neon"}');
  expect(await loadPreferences(db)).toEqual(defaultPreferences);
  await expect(savePreferences({ mode: 'dark', cutoff: 900, defaultWorkspace: 'work', scheme: 'lagoon' }, db)).rejects.toThrow();
  await expect(savePreferences({ mode: 'dark', cutoff: 8, defaultWorkspace: 'work', scheme: 'neon' as never }, db)).rejects.toThrow();
});

it('keeps the original migration repeatable and enforces boolean constraints', () => {
  sqlite.exec(MIGRATIONS[0].sql);
  expect(() => sqlite.exec(`INSERT INTO notes
    (uuid, title, body, pinned, created_at, updated_at)
    VALUES ('bad', '', '', 2, '', '')`)).toThrow();
});

it('upgrades existing text notes without changing their content or identity', () => {
  const legacy = new DatabaseSync(':memory:');
  try {
    legacy.exec(MIGRATIONS[0].sql);
    legacy.exec(`INSERT INTO notes(uuid, title, body, created_at, updated_at)
      VALUES ('old', 'Existing', 'Never lose me', '2026-01-01', '2026-01-01')`);
    legacy.exec(MIGRATIONS[1].sql);
    expect(legacy.prepare('SELECT uuid, title, body, kind, items_json, background FROM notes').get())
      .toEqual({ uuid: 'old', title: 'Existing', body: 'Never lose me', kind: 'text', items_json: '[]', background: 'default' });
  } finally { legacy.close(); }
});

it('upgrades populated notebooks to a durable sync journal without altering notes or tombstones', () => {
  const legacy = new DatabaseSync(':memory:');
  try {
    legacy.exec(MIGRATIONS[0].sql);
    legacy.exec(MIGRATIONS[1].sql);
    legacy.exec(`INSERT INTO notes(uuid, title, body, created_at, updated_at, deleted_at)
      VALUES ('old', 'Existing', 'Never lose me', '2026-01-01', '2026-01-01', NULL),
      ('deleted', 'Deleted', 'Retain tombstone', '2026-01-01', '2026-01-01', '2026-02-01')`);
    legacy.exec(MIGRATIONS[2].sql);
    expect(legacy.prepare('SELECT uuid, version, synced_version, remote_revision FROM note_sync ORDER BY uuid').all()).toEqual([
      { uuid: 'deleted', version: 1, synced_version: 0, remote_revision: 0 },
      { uuid: 'old', version: 1, synced_version: 0, remote_revision: 0 },
    ]);
    expect(legacy.prepare('SELECT body, deleted_at FROM notes WHERE uuid = ?').get('deleted')).toEqual({
      body: 'Retain tombstone', deleted_at: '2026-02-01',
    });
    expect(legacy.prepare('SELECT owner, enabled, cursor FROM cloud_state').get()).toEqual({ owner: null, enabled: 0, cursor: 0 });
  } finally { legacy.close(); }
});

it('keeps one sync journal version when an existing note is upserted', () => {
  const uuid = '22222222-2222-4222-8222-222222222222';
  sqlite.prepare(`INSERT INTO notes(uuid, title, body, created_at, updated_at, kind)
    VALUES (?, 'Local', '', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'text')`).run(uuid);
  expect(sqlite.prepare('SELECT version, synced_version FROM note_sync WHERE uuid = ?').get(uuid))
    .toEqual({ version: 1, synced_version: 0 });
  expect(() => sqlite.prepare(`INSERT INTO notes(uuid, title, body, created_at, updated_at, kind)
    VALUES (?, 'Remote', '', '2026-01-01T00:00:00.000Z', '2026-01-02T00:00:00.000Z', 'text')
    ON CONFLICT(uuid) DO UPDATE SET title = excluded.title, updated_at = excluded.updated_at`).run(uuid)).not.toThrow();
  expect(sqlite.prepare('SELECT title FROM notes WHERE uuid = ?').get(uuid)).toEqual({ title: 'Remote' });
  expect(sqlite.prepare('SELECT version FROM note_sync WHERE uuid = ?').get(uuid)).toEqual({ version: 2 });
});

it('saves checklist item order, completion and appearance, and searches item text', async () => {
  const items = [{ id: 'one', text: 'Citrus', done: false }, { id: 'two', text: 'Tea', done: true }];
  const uuid = await createNote({ title: 'Shopping', body: '', kind: 'checklist', items, background: 'mint' }, db);
  expect(await getNote(uuid, db)).toMatchObject({ kind: 'checklist', items, background: 'mint' });
  expect((await getNotes(false, 'Tea', 0, db))[0].preview).toBe('☐ Citrus\n☑ Tea');
  await updateNote(uuid, { title: 'Shopping', body: '', kind: 'checklist', items: items.slice(0, 1), background: 'peach' }, db);
  expect(await getNotes(false, 'Tea', 0, db)).toEqual([]);
  expect((await getNote(uuid, db))?.items).toEqual(items.slice(0, 1));
});

it('persists canvas strokes and text boxes and previews their text', async () => {
  const canvas = {
    version: 1 as const,
    strokes: [{ id: 's1', tool: 'pen' as const, color: '#2F332B', width: 4, points: [{ x: 12.3, y: -8, p: 0.5 }] }],
    texts: [{ id: 't1', x: 20, y: 30, width: 200, text: 'Sketch caption', color: '#2F332B', fontSize: 22 }],
  };
  const id = await createNote({ title: 'Sketch', body: '', kind: 'canvas', canvas }, db);
  expect(await getNote(id, db)).toMatchObject({ kind: 'canvas', body: 'Sketch caption', canvas });
  expect((await getNotes(false, 'Sketch caption', 0, db))[0].preview).toBe('Sketch caption');

  const drawingOnly = { version: 1 as const, strokes: canvas.strokes, texts: [] };
  await updateNote(id, { title: 'Sketch', body: '', kind: 'canvas', canvas: drawingOnly }, db);
  expect((await getNote(id, db))?.canvas).toEqual(drawingOnly);
  expect((await getNotes(false, 'Sketch', 0, db))[0].preview).toBe('Drawing');
});

it('persists repeated moves without position collisions or changing note text', async () => {
  const a = await createNote({ title: 'A', body: 'original' }, db);
  const b = await createNote({ title: 'B', body: '' }, db);
  const c = await createNote({ title: 'C', body: '' }, db);
  await moveNote(a, c, false, db);
  expect((await getNotes(false, '', 0, db)).map((note) => note.uuid)).toEqual([a, c, b]);
  for (let index = 0; index < 100; index += 1) {
    await moveNote(a, b, true, db);
    await moveNote(a, c, false, db);
  }
  expect((await getNotes(false, '', 0, db)).map((note) => note.uuid)).toEqual([a, c, b]);
  expect((await getNote(a, db))?.body).toBe('original');
  await expect(moveNote(a, 'missing', true, db)).rejects.toThrow();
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

it('soft-deletes notes without destroying their stored content', async () => {
  const uuid = await createNote({ title: 'Keep identity', body: 'Private text' }, db);
  await deleteNote(uuid, db);
  expect(await getNote(uuid, db)).toBeNull();
  expect(await getNotes(false, '', 0, db)).toEqual([]);
  expect(sqlite.prepare('SELECT body, deleted_at FROM notes WHERE uuid = ?').get(uuid))
    .toMatchObject({ body: 'Private text', deleted_at: expect.stringMatching(/Z$/) });
  await expect(deleteNote(uuid, db)).rejects.toThrow();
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
