import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { MIGRATIONS } from '../../src/database/migrations';
import { getDatabase } from '../../src/database/database';
import { applyRemotePage, getPendingProjectEntities } from '../../src/database/cloud-sync';
import { getNotes } from '../../src/database/notes';
import { parseSyncNote } from '../../src/cloud/validation';
import { parseSyncEntity } from '../../src/cloud/project-validation';
import { applyRemoteProjectPage } from '../../src/database/cloud-sync';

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

const noteId = '9a788c1e-361b-420c-95ec-23c3ea02bbf5';
const phaseId = '11111111-1111-4111-8111-111111111111';
const projectId = '22222222-2222-4222-8222-222222222222';
const stamp = '2026-01-01T00:00:00.000Z';

function seedCleanNote() {
  sqlite.prepare(`INSERT INTO notes(uuid, title, body, created_at, updated_at, kind)
    VALUES (?, 'Project note', 'Details', ?, ?, 'text')`).run(noteId, stamp, stamp);
  sqlite.prepare('UPDATE note_sync SET synced_version = version WHERE uuid = ?').run(noteId);
}

it('keeps a remote project note out of the main notes screen when its phase is missing', async () => {
  seedCleanNote();
  const note = parseSyncNote({
    uuid: noteId, title: 'Project note', body: 'Details', pinned: false, archived: false,
    createdAt: stamp, updatedAt: stamp, deletedAt: null, kind: 'text', items: [],
    background: 'default', position: 0, workspace: 'work', projectPhaseId: phaseId,
  });

  await expect(applyRemotePage('owner', [{ revision: 1, note }])).resolves.toBe(true);

  expect(sqlite.prepare('SELECT project_phase_id FROM notes WHERE uuid = ?').get(noteId))
    .toEqual({ project_phase_id: phaseId });
  expect((await getNotes(false, '', 0, db)).map((entry) => entry.uuid)).toEqual([]);
  expect((await getNotes({ projectPhaseId: phaseId }, '', 0, db)).map((entry) => entry.uuid)).toEqual([noteId]);
  expect(sqlite.prepare('SELECT project_id, deleted_at FROM project_phases WHERE id = ?').get(phaseId))
    .toMatchObject({ deleted_at: expect.any(String) });
  expect(await getPendingProjectEntities()).toEqual([]);
});

it('replaces the hidden phase placeholder when the real project structure arrives', async () => {
  seedCleanNote();
  const note = parseSyncNote({
    uuid: noteId, title: 'Project note', body: 'Details', pinned: false, archived: false,
    createdAt: stamp, updatedAt: stamp, deletedAt: null, kind: 'text', items: [],
    background: 'default', position: 0, workspace: 'work', projectPhaseId: phaseId,
  });
  await applyRemotePage('owner', [{ revision: 1, note }]);

  const project = parseSyncEntity({
    kind: 'project', uuid: projectId, name: 'Remodel', status: 'active', parentId: null,
    position: 0, archived: false, trashedAt: null, deletedAt: null, createdAt: stamp, updatedAt: stamp,
  });
  const phase = parseSyncEntity({
    kind: 'phase', uuid: phaseId, projectId, name: 'Kitchen', prerequisites: '',
    budgetEur: 0, spendEur: 0, position: 0, deletedAt: null, createdAt: stamp, updatedAt: stamp,
  });
  await applyRemoteProjectPage('owner', [
    { revision: 1, entity: project }, { revision: 2, entity: phase },
  ]);

  expect(sqlite.prepare('SELECT project_id, deleted_at FROM project_phases WHERE id = ?').get(phaseId))
    .toEqual({ project_id: projectId, deleted_at: null });
  expect(sqlite.prepare('SELECT project_phase_id FROM notes WHERE uuid = ?').get(noteId))
    .toEqual({ project_phase_id: phaseId });
});
