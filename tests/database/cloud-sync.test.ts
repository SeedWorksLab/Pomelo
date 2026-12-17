import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { MIGRATIONS } from '../../src/database/migrations';
import { getDatabase } from '../../src/database/database';
import { applyRemoteNotebookPage, applyRemotePage, applyRemoteProjectPage, bindCloudOwner, getBoundOrigin, getCloudState, getNotebookUsage, getPendingNotes, getPendingNotebookEntities, getPendingProjectEntities, getUsageReportAt, setUsageReportAt } from '../../src/database/cloud-sync';
import { createNote, deleteNote, getNote, moveNote, publishSharedStyle, saveNoteDraft, setNoteFlag, updateNote } from '../../src/database/notes';
import { createNotebook, getNotebook, getSections } from '../../src/database/notebooks';
import { createProject, createRequirement } from '../../src/database/projects';

jest.mock('../../src/database/database', () => ({ getDatabase: jest.fn() }));
const owner = '928d18a6-39fa-4e21-a2ab-071d493a6729';
let sqlite: DatabaseSync;
let db: SQLiteDatabase;
beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-11-23T12:00:00.000Z') });
  sqlite = new DatabaseSync(':memory:');
  for (const migration of MIGRATIONS) sqlite.exec(migration.sql);
  db = {
    getFirstAsync: async (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: (string | number | null)[]) => sqlite.prepare(sql).run(...params),
    withTransactionAsync: async (work: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try { await work(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  } as unknown as SQLiteDatabase;
  jest.mocked(getDatabase).mockResolvedValue(db);
});
afterEach(() => { sqlite.close(); jest.useRealTimers(); });

it('syncs styling only after explicit sharing and applies an editor’s remote style', async () => {
  await bindCloudOwner(owner);
  const id = await createNote({ title: 'Notebook', body: 'Example', background: '#112233', formats: { body: { italic: true } } });
  const [unshared] = await getPendingNotes();
  expect(unshared.note).not.toHaveProperty('sharedStyle');
  await applyRemotePage(owner, [{ revision: 1, note: unshared.note }], 1, [unshared]);
  await publishSharedStyle(id);
  const [shared] = await getPendingNotes();
  expect(shared.note.sharedStyle).toEqual({ color: '#112233', formats: { body: { italic: true } }, indentation: [] });
  await applyRemotePage(owner, [{ revision: 2, note: shared.note }], 2, [shared]);
  await applyRemotePage(owner, [{ revision: 3, note: { ...shared.note,
    sharedStyle: { color: null, formats: { body: { bold: true } }, indentation: [] } } }], 3);
  expect(await getNote(id)).toMatchObject({ formats: { body: { bold: true } }, background: 'default' });
});

it('binds the notebook journal to both account and exact server', async () => {
  await bindCloudOwner(owner, 'https://custom.example.test');
  expect(await getBoundOrigin()).toBe('https://custom.example.test');
  await expect(bindCloudOwner(owner)).rejects.toThrow('original server');
  await expect(bindCloudOwner('different', 'https://custom.example.test')).rejects.toThrow('original server');
  await expect(bindCloudOwner(owner, 'https://custom.example.test')).resolves.toBeUndefined();
});

async function seed() {
  await bindCloudOwner(owner);
  const uuid = await createNote({ title: 'Original', body: 'Text' });
  const [pending] = await getPendingNotes();
  await applyRemotePage(owner, [{ revision: 1, note: pending.note }], 1, [pending]);
  expect(await getPendingNotes()).toEqual([]);
  return { uuid, note: pending.note };
}
it('journals initial notes and every mutation, including reorder and tombstones', async () => {
  const { uuid } = await seed();
  const second = await createNote({ title: 'Second', body: 'body' });
  await setNoteFlag(uuid, 'pinned', true);
  await setNoteFlag(uuid, 'archived', true);
  let pending = await getPendingNotes();
  expect(pending.find((p) => p.note.uuid === uuid)?.note).toMatchObject({ pinned: true, archived: true });
  await setNoteFlag(uuid, 'pinned', false);
  await setNoteFlag(uuid, 'archived', false);
  await moveNote(uuid, second, false);
  await deleteNote(second);
  pending = await getPendingNotes();
  expect(pending).toHaveLength(2);
  expect(pending.find((p) => p.note.uuid === second)?.note.deletedAt).not.toBeNull();
});
it('counts only live notes for the aggregate usage report', async () => {
  await seed();
  const removed = await createNote({ title: 'Discard', body: 'Temporary' });
  await deleteNote(removed);
  const usage = await getNotebookUsage();
  expect(usage.recordCount).toBe(1);
  expect(usage.byteCount).toBeGreaterThan(0);
  expect(await getUsageReportAt()).toBeNull();
  await setUsageReportAt(123456);
  expect(await getUsageReportAt()).toBe(123456);
});
it('keeps checklist indentation and styling local when a checklist gets a remote edit', async () => {
  await bindCloudOwner(owner);
  const uuid = await createNote({ title: 'List', body: '', kind: 'checklist',
    items: [{ id: 'one', text: 'Original', done: false, indented: true }],
    formats: { 'item:one': { bold: true } } });
  const [pending] = await getPendingNotes();
  expect(pending.note.items).toEqual([{ id: 'one', text: 'Original', done: false }]);
  expect(pending.note).not.toHaveProperty('formats');
  await applyRemotePage(owner, [{ revision: 1, note: pending.note }], 1, [pending]);
  await applyRemotePage(owner, [{ revision: 2, note: { ...pending.note, body: '☐ Changed',
    items: [{ id: 'one', text: 'Changed', done: false }] } }], 2);
  expect(await getNote(uuid)).toMatchObject({
    items: [{ id: 'one', text: 'Changed', indented: true }],
    formats: { 'item:one': { bold: true } },
  });
});
it('journals notebooks and sections and syncs section-bound note membership', async () => {
  await bindCloudOwner(owner);
  const notebookId = await createNotebook('Reading');
  const [section] = await getSections(notebookId);
  const noteId = await createNote({ title: 'In section', body: 'Text', notebookSectionId: section.id });
  const pendingEntities = await getPendingNotebookEntities();
  expect(pendingEntities.map((entry) => entry.entity.kind).sort()).toEqual(['notebook', 'notebook_section']);
  const notebookChange = pendingEntities.find((entry) => entry.entity.kind === 'notebook')!;
  const sectionChange = pendingEntities.find((entry) => entry.entity.kind === 'notebook_section')!;
  await applyRemoteNotebookPage(owner, [{ revision: 1, entity: notebookChange.entity }], 1, [notebookChange]);
  await applyRemoteNotebookPage(owner, [{ revision: 2, entity: sectionChange.entity }], 2, [sectionChange]);
  expect(await getPendingNotebookEntities()).toEqual([]);
  expect((await getCloudState()).notebookCursor).toBe(2);
  const [noteChange] = await getPendingNotes();
  expect(noteChange.note.notebookSectionId).toBe(section.id);
  await applyRemotePage(owner, [{ revision: 1, note: noteChange.note }], 1, [noteChange]);
  expect(await getNote(noteId)).toMatchObject({ notebookSectionId: section.id });
  const renamed = { ...notebookChange.entity, name: 'From cloud' };
  await applyRemoteNotebookPage(owner, [{ revision: 3, entity: renamed }], 3);
  expect(await getNotebook(notebookId)).toMatchObject({ name: 'From cloud' });
});

it('queues only one changed note for an ordinary reorder, not the whole notebook', async () => {
  const { uuid } = await seed();
  let target = '';
  for (let index = 0; index < 50; index++) target = await createNote({ title: `Note ${index}`, body: '' });
  sqlite.exec('UPDATE note_sync SET synced_version = version');
  await moveNote(uuid, target, false);
  expect((await getPendingNotes()).map((entry) => entry.note.uuid)).toEqual([uuid]);
});
it('uses the partial dirty index rather than scanning the notebook for outgoing work', async () => {
  await seed();
  const query = jest.spyOn(db, 'getAllAsync');
  await getPendingNotes();
  const sql = query.mock.calls[0][0] as string;
  const plan = sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[];
  expect(plan.some((row) => row.detail.includes('USING INDEX note_sync_pending'))).toBe(true);
  expect(plan.some((row) => /SCAN n\b/.test(row.detail))).toBe(false);
});
it('never marks edits made during a request as uploaded', async () => {
  await bindCloudOwner(owner);
  const uuid = await createNote({ title: 'Original', body: 'first save' });
  const [sent] = await getPendingNotes();
  await updateNote(uuid, { title: 'Original', body: 'saved while request was in flight' });
  await applyRemotePage(owner, [{ revision: 1, note: sent.note }], undefined, [sent]);
  expect(await getNote(uuid)).toMatchObject({ body: 'saved while request was in flight' });
  const [next] = await getPendingNotes();
  expect(next).toMatchObject({ baseRevision: 1, note: { body: 'saved while request was in flight' } });
  await applyRemotePage(owner, [{ revision: 2, note: next.note }], undefined, [next]);
  expect(await getPendingNotes()).toEqual([]);
});
it('acknowledges identical retries without creating dirty loops', async () => {
  const { uuid, note } = await seed();
  await updateNote(uuid, note);
  const [sent] = await getPendingNotes();
  await applyRemotePage(owner, [{ revision: 2, note: sent.note }], undefined, [sent]);
  await db.runAsync('UPDATE notes SET title = title WHERE uuid = ?', uuid);
  const [again] = await getPendingNotes();
  // Same cloud payload but a new local journal version.
  await applyRemotePage(owner, [{ revision: 2, note: again.note }], undefined, [again]);
  expect(await getPendingNotes()).toEqual([]);
});
it('retains both versions and queues a conflict copy for upload on CAS rejection', async () => {
  const { uuid, note } = await seed();
  await updateNote(uuid, { title: 'Original', body: 'offline local text' });
  const remote = { ...note, body: 'other device text' };
  await applyRemotePage(owner, [{ revision: 2, note: remote }]);
  expect(await getNote(uuid)).toMatchObject({ body: 'other device text' });
  const pending = await getPendingNotes();
  expect(pending).toHaveLength(1);
  expect(pending[0].note).toMatchObject({ title: 'Original (conflict copy)', body: 'offline local text' });
  expect(pending[0].note.uuid).not.toBe(uuid);
  // Replay must not create another copy.
  await applyRemotePage(owner, [{ revision: 2, note: remote }], 2);
  expect(await getPendingNotes()).toHaveLength(1);
});
it('keeps cursor and content unchanged when applying a page rolls back', async () => {
  const { uuid, note } = await seed();
  const original = db.runAsync.bind(db);
  jest.spyOn(db, 'runAsync').mockImplementation(async (sql, ...args) => {
    if (sql.startsWith('UPDATE cloud_state SET cursor')) throw new Error('disk full');
    return original(sql, ...args);
  });
  await expect(applyRemotePage(owner, [{ revision: 2, note: { ...note, body: 'downloaded' } }], 2)).rejects.toThrow('disk full');
  expect(await getNote(uuid)).toMatchObject({ body: 'Text' });
  expect((await getCloudState()).cursor).toBe(1);
  expect(await getPendingNotes()).toEqual([]);
});
it('never exposes uncommitted transaction data to readers or outgoing snapshots', async () => {
  const { uuid, note } = await seed();
  let release: () => void = () => undefined;
  let reached: () => void = () => undefined;
  const checkpoint = new Promise<void>((resolve) => { reached = resolve; });
  const wait = new Promise<void>((resolve) => { release = resolve; });
  const original = db.runAsync.bind(db);
  jest.spyOn(db, 'runAsync').mockImplementation(async (sql, ...args) => {
    if (sql.startsWith('UPDATE cloud_state SET cursor')) {
      reached();
      await wait;
      throw new Error('simulated failed commit');
    }
    return original(sql, ...args);
  });
  const applying = applyRemotePage(owner, [{ revision: 2, note: { ...note, body: 'not yet committed' } }], 2);
  const failed = expect(applying).rejects.toThrow('simulated failed commit');
  await checkpoint;
  expect(sqlite.prepare('SELECT body FROM notes WHERE uuid = ?').get(uuid)).toMatchObject({ body: 'not yet committed' });
  let readFinished = false;
  const reading = getNote(uuid).then((value) => { readFinished = true; return value; });
  const outgoing = getPendingNotes();
  for (let i = 0; i < 5; i++) await Promise.resolve();
  expect(readFinished).toBe(false);
  release();
  await failed;
  expect(await reading).toMatchObject({ body: 'Text' });
  expect(await outgoing).toEqual([]);
});
it('prevents cross-account uploads and refuses in-flight application after opt-out', async () => {
  const { uuid, note } = await seed();
  await expect(bindCloudOwner('another-account')).rejects.toThrow('another account');
  await expect(applyRemotePage(owner, [{ revision: 2, note: { ...note, body: 'new' } }], 2, [], () => false)).rejects.toThrow();
  expect(await getNote(uuid)).toMatchObject({ body: 'Text' });
  expect((await getCloudState()).owner).toBe(owner);
});
it('never uploads local image paths or erases an existing local image on download', async () => {
  await bindCloudOwner(owner);
  const uuid = await createNote({ title: 'Image', body: 'Text', background: 'file:///private/photo.jpg' });
  const [sent] = await getPendingNotes();
  expect(sent.note.background).toBe('default');
  expect(JSON.stringify(sent)).not.toContain('file:');
  await applyRemotePage(owner, [{ revision: 1, note: sent.note }], 1, [sent]);
  await applyRemotePage(owner, [{ revision: 2, note: { ...sent.note, body: 'remote change' } }], 2);
  expect(await getNote(uuid)).toMatchObject({ background: 'file:///private/photo.jpg', body: 'remote change' });
});

it('keeps project requirements pending until the parent project has been synced', async () => {
  await bindCloudOwner(owner);
  const projectId = await createProject('Studio');
  await createRequirement(projectId, 'Paint wall');
  const pending = await getPendingProjectEntities();
  const project = pending.find((entry) => entry.kind === 'project')!;
  const phase = pending.find((entry) => entry.kind === 'phase')!;
  const requirement = pending.find((entry) => entry.kind === 'requirement')!;

  await applyRemoteProjectPage(owner, [{ revision: 1, entity: phase.entity }, { revision: 2, entity: requirement.entity }], 2, [phase, requirement]);
  expect(await getPendingProjectEntities()).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'project', uuid: projectId, baseRevision: 0 }),
    expect.objectContaining({ kind: 'phase', uuid: phase.uuid, baseRevision: 0 }),
    expect.objectContaining({ kind: 'requirement', uuid: requirement.uuid, baseRevision: 0 }),
  ]));

  await applyRemoteProjectPage(owner, [{ revision: 3, entity: project.entity }], 3, [project]);
  expect(await getPendingProjectEntities()).toEqual([]);
  expect((await getCloudState()).projectCursor).toBe(3);
});
it('merges editor drafts against changes downloaded while the editor was open', async () => {
  const { uuid, note } = await seed();
  const opened = (await getNote(uuid))!;
  await applyRemotePage(owner, [{ revision: 2, note: { ...note, body: 'remote text' } }], 2);
  const base = await saveNoteDraft({ ...opened, title: 'Draft title' }, opened);
  await saveNoteDraft({ ...base, title: 'Draft title' }, base);
  expect(await getNote(uuid)).toMatchObject({ title: 'Draft title', body: 'remote text' });
  expect(await getPendingNotes()).toHaveLength(1);
});
it('saves an editor draft as a recoverable copy when the note was remotely deleted', async () => {
  const { uuid, note } = await seed();
  const opened = (await getNote(uuid))!;
  await applyRemotePage(owner, [{ revision: 2, note: { ...note, deletedAt: '2026-02-01T00:00:00.000Z' } }], 2);
  const copy = await saveNoteDraft({ ...opened, body: 'unsaved important edit' }, opened);
  await saveNoteDraft({ ...copy, body: 'continued edit' }, copy);
  expect(await getNote(uuid)).toBeNull();
  const [pending] = await getPendingNotes();
  expect(pending.note).toMatchObject({ title: 'Original (conflict copy)', body: 'continued edit' });
});
