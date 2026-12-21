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

function note(overrides: Record<string, unknown>) {
  return parseSyncNote({
    uuid: '44444444-4444-4444-8444-444444444444', title: 'Remote', body: 'Drawing notes', pinned: false,
    archived: false, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
    deletedAt: null, kind: 'text', items: [], background: 'default', position: 0, ...overrides,
  });
}

it('keeps a remote note whose notebook section is not on this device', async () => {
  const uuid = '55555555-5555-4555-8555-555555555555';
  const section = '55555555-5555-4555-8555-555555555556';

  await expect(applyRemotePage('owner', [{
    revision: 1, note: note({ uuid, notebookSectionId: section }),
  }])).resolves.toBe(true);

  const row = sqlite.prepare('SELECT title, body, notebook_section_id FROM notes WHERE uuid = ?').get(uuid) as {
    title: string; body: string; notebook_section_id: string | null;
  };
  expect(row).toEqual({ title: 'Remote', body: 'Drawing notes', notebook_section_id: section });
  expect(sqlite.prepare('SELECT deleted_at FROM notebook_sections WHERE id = ?').get(section)).toMatchObject({
    deleted_at: expect.any(String),
  });
  const sync = sqlite.prepare('SELECT synced_version FROM note_sync WHERE uuid = ?').get(uuid) as { synced_version: number };
  expect(sync.synced_version).toBe(1);
});

it('keeps a remote note whose project phase is not on this device', async () => {
  const uuid = '66666666-6666-4666-8666-666666666666';
  const phase = '66666666-6666-4666-8666-666666666667';

  await expect(applyRemotePage('owner', [{
    revision: 1, note: note({ uuid, projectPhaseId: phase }),
  }])).resolves.toBe(true);

  const row = sqlite.prepare('SELECT project_phase_id FROM notes WHERE uuid = ?').get(uuid) as { project_phase_id: string | null };
  expect(row.project_phase_id).toBe(phase);
  expect(sqlite.prepare('SELECT deleted_at FROM project_phases WHERE id = ?').get(phase)).toMatchObject({
    deleted_at: expect.any(String),
  });
  const sync = sqlite.prepare('SELECT synced_version FROM note_sync WHERE uuid = ?').get(uuid) as { synced_version: number };
  expect(sync.synced_version).toBe(1);
});

it('preserves resolvable note references', async () => {
  const project = '77777777-7777-4777-8777-777777777777';
  const phase = '77777777-7777-4777-8777-777777777778';
  const notebook = '88888888-8888-4888-8888-888888888888';
  const section = '88888888-8888-4888-8888-888888888889';
  const stamp = '2026-01-01T00:00:00.000Z';
  sqlite.prepare(`INSERT INTO projects(id, created_at, updated_at) VALUES (?, ?, ?)`).run(project, stamp, stamp);
  sqlite.prepare(`INSERT INTO project_phases(id, project_id, created_at, updated_at) VALUES (?, ?, ?, ?)`).run(phase, project, stamp, stamp);
  sqlite.prepare(`INSERT INTO notebooks(id, created_at, updated_at) VALUES (?, ?, ?)`).run(notebook, stamp, stamp);
  sqlite.prepare(`INSERT INTO notebook_sections(id, notebook_id, created_at, updated_at) VALUES (?, ?, ?, ?)`).run(section, notebook, stamp, stamp);

  await applyRemotePage('owner', [{
    revision: 1, note: note({ uuid: '99999999-9999-4999-8999-999999999999', projectPhaseId: phase, notebookSectionId: section }),
  }]);

  const row = sqlite.prepare('SELECT project_phase_id, notebook_section_id FROM notes WHERE uuid = ?').get('99999999-9999-4999-8999-999999999999') as {
    project_phase_id: string | null; notebook_section_id: string | null;
  };
  expect(row).toEqual({ project_phase_id: phase, notebook_section_id: section });
});
