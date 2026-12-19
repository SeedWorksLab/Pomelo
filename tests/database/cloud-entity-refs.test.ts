import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { MIGRATIONS } from '../../src/database/migrations';
import { getDatabase } from '../../src/database/database';
import { applyRemoteNotebookPage, applyRemoteProjectPage } from '../../src/database/cloud-sync';
import { parseSyncEntity } from '../../src/cloud/project-validation';
import { parseSyncNotebookEntity } from '../../src/cloud/notebook-validation';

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

const stamp = '2026-01-01T00:00:00.000Z';
const projectId = '11111111-1111-4111-8111-111111111111';
const requirementId = '22222222-2222-4222-8222-222222222222';
const notebookId = '33333333-3333-4333-8333-333333333333';
const sectionId = '44444444-4444-4444-8444-444444444444';

it('applies a remote requirement before its project arrives', async () => {
  const requirement = parseSyncEntity({
    kind: 'requirement', uuid: requirementId, projectId, title: 'Wire power', done: false,
    value: 5, difficulty: 5, priceEur: 0, position: 0, deletedAt: null, createdAt: stamp, updatedAt: stamp,
  });
  // A stale journal row without its project row is what triggered the web
  // UNIQUE failure when the hidden placeholder was inserted.
  sqlite.prepare('INSERT INTO project_sync(kind, uuid) VALUES (?, ?)').run('project', projectId);

  await expect(applyRemoteProjectPage('owner', [{ revision: 1, entity: requirement }])).resolves.toBe(true);

  const stored = sqlite.prepare('SELECT title FROM project_requirements WHERE id = ?').get(requirementId) as { title: string };
  expect(stored.title).toBe('Wire power');
  const placeholder = sqlite.prepare('SELECT name, deleted_at FROM projects WHERE id = ?').get(projectId) as {
    name: string; deleted_at: string | null;
  };
  expect(placeholder.name).toBe('');
  expect(placeholder.deleted_at).not.toBeNull();
  const sync = sqlite.prepare('SELECT synced_version FROM project_sync WHERE kind = ? AND uuid = ?').get('project', projectId) as {
    synced_version: number;
  };
  expect(sync.synced_version).toBe(1);
});

it('replaces a hidden project placeholder when the real project arrives', async () => {
  const project = parseSyncEntity({
    kind: 'project', uuid: projectId, name: 'House', status: 'active', parentId: null,
    position: 0, archived: false, trashedAt: null, deletedAt: null, createdAt: stamp, updatedAt: stamp,
  });

  await applyRemoteProjectPage('owner', [{ revision: 2, entity: project }]);

  const stored = sqlite.prepare('SELECT name, deleted_at FROM projects WHERE id = ?').get(projectId) as {
    name: string; deleted_at: string | null;
  };
  expect(stored).toEqual({ name: 'House', deleted_at: null });
});

it('applies a remote notebook section before its notebook arrives', async () => {
  const section = parseSyncNotebookEntity({
    kind: 'notebook_section', uuid: sectionId, notebookId, name: 'Ideas', color: '#638645',
    position: 0, deletedAt: null, createdAt: stamp, updatedAt: stamp,
  });
  sqlite.prepare('INSERT INTO notebook_sync(kind, uuid) VALUES (?, ?)').run('notebook', notebookId);

  await expect(applyRemoteNotebookPage('owner', [{ revision: 1, entity: section }])).resolves.toBe(true);

  const stored = sqlite.prepare('SELECT name FROM notebook_sections WHERE id = ?').get(sectionId) as { name: string };
  expect(stored.name).toBe('Ideas');
  const placeholder = sqlite.prepare('SELECT name, deleted_at FROM notebooks WHERE id = ?').get(notebookId) as {
    name: string; deleted_at: string | null;
  };
  expect(placeholder.name).toBe('');
  expect(placeholder.deleted_at).not.toBeNull();
  const sync = sqlite.prepare('SELECT synced_version FROM notebook_sync WHERE kind = ? AND uuid = ?').get('notebook', notebookId) as {
    synced_version: number;
  };
  expect(sync.synced_version).toBe(1);
});
