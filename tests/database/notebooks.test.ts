import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { MIGRATIONS } from '../../src/database/migrations';
import { getDatabase } from '../../src/database/database';
import {
  applyNotebookDrop, archiveNotebook, createNotebook, createSection, deleteSection,
  eraseNotebook, getArchivedNotebooks, getNotebook, getNotebooks, getSections,
  getTrashedNotebooks, renameNotebook, trashNotebook, updateSection,
} from '../../src/database/notebooks';
import { createNote, getNote, getNotes } from '../../src/database/notes';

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

async function seedNotebook(name = 'Reading') {
  const id = await createNotebook(name);
  const [section] = await getSections(id);
  return { id, section };
}

it('creates a notebook with one default section and keeps existing notes intact', async () => {
  const canvasMigration = MIGRATIONS.find((migration) => migration.id === 11);
  if (!canvasMigration) throw new Error('Canvas migration is missing.');
  const legacy = new DatabaseSync(':memory:');
  try {
    for (const migration of MIGRATIONS.filter((item) => item.id < canvasMigration.id)) legacy.exec(migration.sql);
    legacy.prepare(`INSERT INTO notes(uuid, title, body, created_at, updated_at)
      VALUES ('old', 'Existing', 'Keep me', '2026-01-01', '2026-01-01')`).run();
    legacy.exec(canvasMigration.sql);
    expect(legacy.prepare('SELECT uuid, title, notebook_section_id FROM notes').get())
      .toEqual({ uuid: 'old', title: 'Existing', notebook_section_id: null });
  } finally { legacy.close(); }

  const { id, section } = await seedNotebook();
  expect(await getNotebook(id)).toMatchObject({ name: 'Reading', parentId: null, position: 1 });
  expect(await getSections(id)).toHaveLength(1);
  expect(section).toMatchObject({ name: 'Section 1', color: '#638645' });
  await renameNotebook(id, '  Recipes  ');
  expect((await getNotebook(id))?.name).toBe('Recipes');
});

it('reorders notebooks and enforces one level of nesting', async () => {
  const a = await seedNotebook('A');
  const b = await seedNotebook('B');
  const c = await seedNotebook('C');
  await applyNotebookDrop(c.id, a.id, 'before');
  expect((await getNotebooks()).map((item) => item.id)).toEqual([c.id, a.id, b.id]);
  await applyNotebookDrop(b.id, a.id, 'inside');
  expect((await getNotebook(b.id))?.parentId).toBe(a.id);
  await expect(createNotebook('Too deep', b.id)).rejects.toThrow('one level deep');
  await expect(applyNotebookDrop(a.id, c.id, 'inside')).rejects.toThrow('sub-notebooks');
  expect((await getNotebooks()).filter((item) => !item.parentId).map((item) => item.id)).toEqual([c.id, a.id]);
  expect((await getNotebook(b.id))?.parentId).toBe(a.id);
});

it('stores any number of colored sections and validates their names and colors', async () => {
  const { id } = await seedNotebook();
  const second = await createSection(id, 'Chapter two', '#ABCDEF');
  await createSection(id, 'Chapter three', '#123456');
  expect((await getSections(id)).map((item) => item.name)).toEqual(['Section 1', 'Chapter two', 'Chapter three']);
  await expect(createSection(id, '  ', '#123456')).rejects.toThrow();
  await expect(createSection(id, 'Bad color', 'red')).rejects.toThrow();
  await updateSection(second, { name: ' Renamed ', color: '#654321' });
  expect((await getSections(id)).find((item) => item.id === second)).toMatchObject({ name: 'Renamed', color: '#654321' });
  await expect(updateSection(second, { color: 'green' })).rejects.toThrow();
});

it('shows only the current section’s notes and hides section notes from the main feed', async () => {
  const { id, section } = await seedNotebook();
  const other = await createSection(id, 'Other', '#123456');
  const firstNote = await createNote({ title: 'First', body: '', notebookSectionId: section.id });
  await createNote({ title: 'Second', body: '', notebookSectionId: other });
  await createNote({ title: 'Loose', body: '' });
  expect((await getNotes({ notebookSectionId: section.id }, '')).map((note) => note.uuid)).toEqual([firstNote]);
  expect((await getNotes(false, '')).map((note) => note.title)).toEqual(['Loose']);
  expect((await getNotes({ workspace: 'personal' }, '')).map((note) => note.title)).toEqual(['Loose']);
  expect((await getNote(firstNote))?.notebookSectionId).toBe(section.id);
});

it('soft-deletes a section’s notes when the section is removed', async () => {
  const { id, section } = await seedNotebook();
  const note = await createNote({ title: 'In section', body: '', notebookSectionId: section.id });
  await deleteSection(section.id);
  expect(await getSections(id)).toEqual([]);
  expect(await getNote(note)).toBeNull();
  expect(await getNotes({ notebookSectionId: section.id }, '')).toEqual([]);
});

it('archives, restores and permanently erases notebooks with their children and notes', async () => {
  const parent = await seedNotebook('Parent');
  const child = await createNotebook('Child', parent.id);
  const note = await createNote({ title: 'Child note', body: '', notebookSectionId: (await getSections(child))[0].id });
  await archiveNotebook(parent.id, true);
  expect((await getArchivedNotebooks()).map((item) => item.id).sort()).toEqual([child, parent.id].sort());
  await archiveNotebook(parent.id, false);
  expect(await getArchivedNotebooks()).toEqual([]);
  await trashNotebook(parent.id, true);
  expect((await getTrashedNotebooks()).map((item) => item.id).sort()).toEqual([child, parent.id].sort());
  await trashNotebook(parent.id, false);
  await eraseNotebook(parent.id);
  expect(await getNotebooks()).toEqual([]);
  expect(await getTrashedNotebooks()).toEqual([]);
  expect(await getNote(note)).toBeNull();
  expect(await getSections(child)).toEqual([]);
});
