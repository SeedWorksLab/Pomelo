import { SeedCloudClient } from '../../src/cloud/client';
import { cloudRequest, CloudHttpError, CloudResponseLimitError, isCloudOfflineError } from '../../src/cloud/transport';
import { readCachedProfile, removeCachedProfile, storeCachedProfile } from '../../src/cloud/profile-cache';
import { readCustomSession, readRefreshToken, removeRefreshToken, storeCustomSession, storeRefreshToken } from '../../src/cloud/session-storage';
import { applyRemoteNotebookPage, applyRemotePage, applyRemoteProjectPage, bindCloudOwner, getBoundOrigin, getCloudState, getPendingNotes, getPendingNotebookEntities, getPendingProjectEntities, hasPendingNotes, hasPendingNotebookEntities, hasPendingProjectEntities, setCloudEnabled } from '../../src/database/cloud-sync';
import { prepareSeedUsageReport } from '../../src/cloud/usage';
import type { SyncNote } from '../../src/cloud/sync-model';
import type { PendingNotebookEntity, SyncNotebookEntity } from '../../src/cloud/notebook-sync-model';
import type { PendingEntity, SyncEntity } from '../../src/cloud/project-sync-model';

jest.mock('../../src/cloud/transport', () => ({
  cloudRequest: jest.fn(),
  CloudHttpError: class extends Error {
    status: number;
    constructor(code: number, detail = 'HTTP error') { super(detail); this.status = code; }
  },
  CloudResponseLimitError: class extends Error {},
  CloudOfflineError: class extends Error {},
  isCloudOfflineError: jest.fn(),
}));
jest.mock('../../src/cloud/profile-cache', () => ({
  readCachedProfile: jest.fn(), storeCachedProfile: jest.fn(), removeCachedProfile: jest.fn(),
}));
jest.mock('../../src/cloud/session-storage', () => ({
  readRefreshToken: jest.fn(), removeRefreshToken: jest.fn(), storeRefreshToken: jest.fn(),
  readCustomSession: jest.fn(), removeCustomSession: jest.fn(), storeCustomSession: jest.fn(),
}));
jest.mock('../../src/cloud/usage', () => ({
  prepareSeedUsageReport: jest.fn().mockResolvedValue(null),
}));
jest.mock('../../src/database/cloud-sync', () => ({
  applyRemotePage: jest.fn(), applyRemoteProjectPage: jest.fn(), applyRemoteNotebookPage: jest.fn(),
  bindCloudOwner: jest.fn(), getBoundOrigin: jest.fn(), getCloudState: jest.fn(), getPendingNotes: jest.fn(),
  getPendingProjectEntities: jest.fn(), getPendingNotebookEntities: jest.fn(), setCloudEnabled: jest.fn(),
  hasPendingNotes: jest.fn().mockResolvedValue(false), hasPendingProjectEntities: jest.fn().mockResolvedValue(false),
  hasPendingNotebookEntities: jest.fn().mockResolvedValue(false),
}));
const owner = '928d18a6-39fa-4e21-a2ab-071d493a6729';
const session = {
  access_token: 'test-access', refresh_token: 'test-refresh', user: { id: owner }, expires_in: 3600,
};
const note: SyncNote = {
  uuid: '9a788c1e-361b-420c-95ec-23c3ea02bbf5', title: 'Shopping', body: 'Original',
  pinned: false, archived: false, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null, trashedAt: null, kind: 'text', items: [], background: 'default', position: 1,
};
const pending = { version: 1, baseRevision: 0, note };
const notebookEntity: SyncNotebookEntity = {
  kind: 'notebook', uuid: 'c3b0c7b1-6aa2-4a37-af6f-cb5c4a76c1d2', name: 'Reading', parentId: null,
  position: 1, archived: false, trashedAt: null, deletedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
};
const pendingNotebook: PendingNotebookEntity = { kind: 'notebook', uuid: notebookEntity.uuid, version: 1, baseRevision: 0, entity: notebookEntity };
const projectEntity: SyncEntity = {
  kind: 'project', uuid: '6ab8e7f0-6a2f-4c59-9d50-7df6b6ff4e61', name: 'Studio', status: 'active',
  parentId: null, position: 1, archived: false, trashedAt: null, deletedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
};
const pendingProject: PendingEntity = { kind: 'project', uuid: projectEntity.uuid, version: 1, baseRevision: 0, entity: projectEntity };
const http = jest.mocked(cloudRequest);
let client: SeedCloudClient;
beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(isCloudOfflineError).mockImplementation((error: unknown) => {
    const text = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
    return /\boffline\b|resolve host|host resolution|network request failed|failed to fetch/i.test(text);
  });
  jest.mocked(readCachedProfile).mockResolvedValue(null);
  jest.mocked(storeCachedProfile).mockImplementation(async (_owner, profile) => ({
    ...profile, picture: profile.picture ? 'file:///seed-profile.png' : null,
  }));
  jest.useFakeTimers({ now: new Date('2026-11-23T12:00:00.000Z') });
  client = new SeedCloudClient();
  jest.mocked(getCloudState).mockResolvedValue({ owner, cursor: 0, enabled: 1, projectCursor: 0, notebookCursor: 0 });
  jest.mocked(getBoundOrigin).mockResolvedValue(null);
  jest.mocked(getPendingNotes).mockResolvedValue([]);
  jest.mocked(getPendingProjectEntities).mockResolvedValue([]);
  jest.mocked(getPendingNotebookEntities).mockResolvedValue([]);
  jest.mocked(hasPendingNotes).mockImplementation(async () => !!(await getPendingNotes()).length);
  jest.mocked(hasPendingProjectEntities).mockImplementation(async () => !!(await getPendingProjectEntities()).length);
  jest.mocked(hasPendingNotebookEntities).mockImplementation(async () => !!(await getPendingNotebookEntities()).length);
  jest.mocked(applyRemotePage).mockResolvedValue(false);
  jest.mocked(applyRemoteProjectPage).mockResolvedValue(false);
  jest.mocked(applyRemoteNotebookPage).mockResolvedValue(false);
  http.mockImplementation(async (path) => {
    if (path.startsWith('/auth/v1/token')) return session;
    if (path.endsWith('pomelo_profile')) return { username: 'Citrus', picture: null };
    if (path.endsWith('pomelo_sync_push')) return [{ accepted: true, uuid: note.uuid, revision: 1 }];
    if (path.endsWith('pomelo_sync_pull')) return { records: [], cursor: 0, more: false };
    if (path.endsWith('pomelo_project_sync_push')) return [];
    if (path.endsWith('pomelo_project_sync_pull')) return { records: [], cursor: 0, more: false };
    if (path.endsWith('pomelo_notebook_sync_push')) return [];
    if (path.endsWith('pomelo_notebook_sync_pull')) return { records: [], cursor: 0, more: false };
    if (path.endsWith('seed_report_app_usage')) return null;
    if (path.startsWith('/auth/v1/logout')) return null;
    throw new Error(`Unexpected path: ${path}`);
  });
});
afterEach(() => jest.useRealTimers());
it('does not authenticate or sync without explicit consent', async () => {
  await expect(client.signIn('user@example.test', 'secret', false)).rejects.toThrow('Enable');
  await client.sync();
  expect(http).not.toHaveBeenCalled();
});
it('binds the notebook and securely stores only the refresh credential', async () => {
  await client.signIn('user@example.test', 'secret', true);
  expect(bindCloudOwner).toHaveBeenCalledWith(owner);
  expect(storeRefreshToken).toHaveBeenCalledWith('test-refresh');
  expect(setCloudEnabled).toHaveBeenCalledWith(true);
  expect(client.getSnapshot()).toMatchObject({ signedIn: true, username: 'Citrus', busy: false, error: '' });
});
it('stores the profile picture locally and displays the cached URI', async () => {
  const original = http.getMockImplementation()!;
  http.mockImplementation((path, ...args) => path.endsWith('pomelo_profile')
    ? Promise.resolve({ username: 'Citrus', picture: 'data:image/png;base64,iVBORw0KGgo=' })
    : original(path, ...args));
  await client.signIn('user@example.test', 'secret', true);
  expect(storeCachedProfile).toHaveBeenCalledWith(owner, {
    username: 'Citrus', picture: 'data:image/png;base64,iVBORw0KGgo=',
  });
  expect(client.getSnapshot().picture).toBe('file:///seed-profile.png');
});
it('keeps the cached profile picture when the profile refresh is offline', async () => {
  jest.mocked(readCachedProfile).mockResolvedValue({ username: 'Citrus', picture: 'file:///seed-profile.png' });
  jest.mocked(readRefreshToken).mockResolvedValue('test-refresh');
  const original = http.getMockImplementation()!;
  http.mockImplementation((path, ...args) => path.endsWith('pomelo_profile')
    ? Promise.reject(new Error('failed to resolve host')) : original(path, ...args));
  await client.restore();
  expect(client.getSnapshot()).toMatchObject({ username: 'Citrus', picture: 'file:///seed-profile.png', error: '' });
  expect(storeCachedProfile).not.toHaveBeenCalled();
});
it('reports the sign-in connection and aggregate notebook size to Seed Cloud', async () => {
  jest.mocked(prepareSeedUsageReport).mockResolvedValueOnce({
    p_app_slug: 'pomelo', p_record_count: 3, p_byte_count: 512, p_device_name: 'Pomelo (web)',
  });
  await client.signIn('user@example.test', 'secret', true);
  for (let i = 0; i < 10; i++) await Promise.resolve();
  expect(prepareSeedUsageReport).toHaveBeenCalledWith(true);
  const report = http.mock.calls.find(([path]) => path === '/rest/v1/rpc/seed_report_app_usage');
  expect(report?.[1]).toEqual({
    p_app_slug: 'pomelo', p_record_count: 3, p_byte_count: 512, p_device_name: 'Pomelo (web)',
  });
});
it('treats connection loss as an offline state, not a sync error', async () => {
  jest.mocked(getPendingNotes).mockResolvedValue([pending]);
  const original = http.getMockImplementation()!;
  http.mockImplementation((path, ...args) => path.endsWith('pomelo_sync_push')
    ? Promise.reject(new Error('failed to resolve host node-1')) : original(path, ...args));
  await client.signIn('user@example.test', 'secret', true);
  expect(applyRemotePage).not.toHaveBeenCalled();
  expect(client.getSnapshot()).toMatchObject({ offline: true, error: '' });
  expect(client.getSnapshot().message).toMatch(/Offline/);
});

it('shows the exact error reported by the sync RPC in Account settings', async () => {
  const original = http.getMockImplementation()!;
  http.mockImplementation((path, ...args) => path.endsWith('pomelo_sync_pull')
    ? Promise.reject(new CloudHttpError(400, 'Invalid note or revision'))
    : original(path, ...args));
  await client.signIn('user@example.test', 'secret', true);
  expect(client.getSnapshot().error).toBe('Invalid note or revision');
});

it('pushes notebooks and their sections before notes', async () => {
  jest.mocked(getPendingNotebookEntities).mockResolvedValueOnce([pendingNotebook]).mockResolvedValue([]);
  jest.mocked(getPendingNotes).mockResolvedValueOnce([pending]).mockResolvedValue([]);
  const original = http.getMockImplementation()!;
  const calls: string[] = [];
  http.mockImplementation((path, ...args) => {
    calls.push(path);
    if (path.endsWith('pomelo_notebook_sync_push')) return Promise.resolve([{ accepted: true, kind: 'notebook', uuid: notebookEntity.uuid, revision: 1 }]);
    return original(path, ...args);
  });
  await client.signIn('user@example.test', 'secret', true);
  const push = http.mock.calls.find(([path]) => path.endsWith('pomelo_notebook_sync_push'));
  expect(push?.[1]).toEqual({ p_changes: [{ expected_revision: 0, entity: notebookEntity }] });
  expect(applyRemoteNotebookPage).toHaveBeenCalledWith(
    owner, [{ revision: 1, entity: notebookEntity }], undefined, [pendingNotebook], expect.any(Function),
  );
  expect(calls.findIndex((path) => path.endsWith('pomelo_notebook_sync_push')))
    .toBeLessThan(calls.findIndex((path) => path.endsWith('pomelo_sync_push')));
  expect(client.getSnapshot().error).toBe('');
});

it('advances the project journal on an accepted project push', async () => {
  jest.mocked(getPendingProjectEntities).mockResolvedValueOnce([pendingProject]).mockResolvedValue([]);
  const original = http.getMockImplementation()!;
  http.mockImplementation((path, ...args) => path.endsWith('pomelo_project_sync_push')
    ? Promise.resolve([{ accepted: true, kind: 'project', uuid: projectEntity.uuid, revision: 1 }])
    : original(path, ...args));
  await client.signIn('user@example.test', 'secret', true);
  const push = http.mock.calls.find(([path]) => path.endsWith('pomelo_project_sync_push'));
  expect(push?.[1]).toEqual({ p_changes: [{ expected_revision: 0, entity: projectEntity }] });
  expect(applyRemoteProjectPage).toHaveBeenCalledWith(
    owner, [{ revision: 1, entity: projectEntity }], undefined, [pendingProject], expect.any(Function),
  );
  expect(client.getSnapshot().error).toBe('');
});

it('keeps note sync working but shows the exact 404 when notebook RPCs are missing', async () => {
  jest.mocked(getPendingNotes).mockResolvedValueOnce([pending]).mockResolvedValue([]);
  const original = http.getMockImplementation()!;
  http.mockImplementation((path, ...args) => path.endsWith('pomelo_notebook_sync_pull')
    ? Promise.reject(new CloudHttpError(404, 'Could not find the function public.pomelo_notebook_sync_pull'))
    : original(path, ...args));
  await client.signIn('user@example.test', 'secret', true);
  expect(http.mock.calls.some(([path]) => path.endsWith('pomelo_sync_push'))).toBe(true);
  expect(client.getSnapshot().error).toBe('Could not find the function public.pomelo_notebook_sync_pull');
});

it('continues note sync when project sync RPCs are missing on an older server', async () => {
  jest.mocked(getPendingNotes).mockResolvedValueOnce([pending]).mockResolvedValue([]);
  const original = http.getMockImplementation()!;
  http.mockImplementation((path, body, ...args) => {
    if (path.endsWith('pomelo_project_sync_pull') || path.endsWith('pomelo_project_sync_push')) {
      return Promise.reject(new CloudHttpError(404));
    }
    return original(path, body, ...args);
  });
  await client.signIn('user@example.test', 'secret', true);
  expect(http.mock.calls.some(([path]) => path.endsWith('pomelo_sync_push'))).toBe(true);
  expect(http.mock.calls.some(([path]) => path.endsWith('pomelo_sync_pull'))).toBe(true);
  expect(client.getSnapshot().error).toBe('');
});
it('passes the sent snapshot only for accepted writes, not CAS conflicts', async () => {
  jest.mocked(getPendingNotes).mockResolvedValueOnce([pending]).mockResolvedValue([]);
  const original = http.getMockImplementation()!;
  http.mockImplementation((path, ...args) => path.endsWith('pomelo_sync_push')
    ? Promise.resolve([{ accepted: false, record: { revision: 1, note: { ...note, body: 'their text' } } }])
    : original(path, ...args));
  await client.signIn('user@example.test', 'secret', true);
  expect(applyRemotePage).toHaveBeenCalledWith(owner, [{ revision: 1, note: { ...note, body: 'their text' } }], undefined, [], expect.any(Function));
});
it('shrinks oversized conflict batches and applies compact successful acknowledgements', async () => {
  const queue = Array.from({ length: 16 }, (_, index) => ({
    ...pending, note: { ...note, uuid: `9a788c1e-361b-420c-95ec-${100000000000 + index}` },
  }));
  const first = queue[0];
  jest.mocked(getPendingNotes).mockImplementation(async () => queue.slice());
  const original = http.getMockImplementation()!;
  const sizes: number[] = [];
  http.mockImplementation((path, body, ...args) => {
    if (!path.endsWith('pomelo_sync_push')) return original(path, body, ...args);
    const changes = (body as { p_changes: { note: SyncNote }[] }).p_changes;
    sizes.push(changes.length);
    if (changes.length > 1) return Promise.reject(new CloudResponseLimitError());
    const entry = queue.shift()!;
    return Promise.resolve([{ accepted: true, uuid: entry.note.uuid, revision: 1 }]);
  });
  await client.signIn('user@example.test', 'secret', true);
  expect(sizes.slice(0, 5)).toEqual([16, 8, 4, 2, 1]);
  expect(queue).toEqual([]);
  expect(applyRemotePage).toHaveBeenCalledWith(owner, [{ revision: 1, note: first.note }], undefined, [first], expect.any(Function));
  expect(client.getSnapshot().error).toBe('');
});
it('does not advance the cursor for malformed or unordered cloud pages', async () => {
  const original = http.getMockImplementation()!;
  http.mockImplementation((path, ...args) => path.endsWith('pomelo_sync_pull')
    ? Promise.resolve({ records: [{ revision: 2, note }, { revision: 1, note }], cursor: 2, more: false })
    : original(path, ...args));
  await client.signIn('user@example.test', 'secret', true);
  expect(applyRemotePage).not.toHaveBeenCalled();
  expect(client.getSnapshot().error).not.toBe('');
});
it('refreshes an expired access token once and retries without losing pending edits', async () => {
  await client.signIn('user@example.test', 'secret', true);
  http.mockClear();
  let unauthorized = true;
  const original = http.getMockImplementation()!;
  http.mockImplementation((path, ...args) => {
    if (path.endsWith('pomelo_sync_pull') && unauthorized) {
      unauthorized = false;
      return Promise.reject(new CloudHttpError(401));
    }
    return original(path, ...args);
  });
  await client.sync();
  expect(http.mock.calls.filter(([path]) => path.includes('grant_type=refresh_token'))).toHaveLength(1);
  expect(client.getSnapshot().error).toBe('');
});
it('single-flights repeated foreground sync requests', async () => {
  await client.signIn('user@example.test', 'secret', true);
  http.mockClear();
  const one = client.sync();
  const two = client.sync();
  expect(one).toBe(two);
  await one;
  expect(http.mock.calls.filter(([path]) => path.endsWith('pomelo_sync_pull')).length).toBeLessThanOrEqual(2);
});
it('prevents late responses from applying after sign-out and disables automatic restoration', async () => {
  await client.signIn('user@example.test', 'secret', true);
  jest.mocked(applyRemotePage).mockClear();
  let release: (value: unknown) => void = () => undefined;
  const original = http.getMockImplementation()!;
  http.mockImplementation((path, ...args) => path.endsWith('pomelo_sync_pull')
    ? new Promise((resolve) => { release = resolve; }) : original(path, ...args));
  const syncing = client.sync();
  // Allow the sync to reach the deferred transport without real sleeps.
  for (let i = 0; i < 10; i++) await Promise.resolve();
  await client.signOut();
  release({ records: [{ revision: 1, note }], cursor: 1, more: false });
  await syncing;
  expect(applyRemotePage).not.toHaveBeenCalled();
  expect(setCloudEnabled).toHaveBeenLastCalledWith(false);
  expect(removeRefreshToken).toHaveBeenCalled();
  expect(removeCachedProfile).toHaveBeenCalled();
  http.mockClear();
  await client.restore();
  expect(http).not.toHaveBeenCalled();
});
it('does not restore a disabled notebook even when a stale keychain credential remains', async () => {
  jest.mocked(getCloudState).mockResolvedValue({ owner, cursor: 0, enabled: 0, projectCursor: 0, notebookCursor: 0 });
  jest.mocked(readRefreshToken).mockResolvedValue('stale-refresh');
  await client.restore();
  expect(readRefreshToken).not.toHaveBeenCalled();
  expect(http).not.toHaveBeenCalled();
});

const custom = { origin: 'https://project.example.test', publishableKey: 'sb_publishable_abcdefghijklmnopqrstuvwxyz' };
it('binds custom sign-in to the given origin and stores no Seed Cloud session', async () => {
  await client.signIn('person@example.test', 'secret', true, custom);
  expect(bindCloudOwner).toHaveBeenCalledWith(owner, custom.origin);
  expect(storeCustomSession).toHaveBeenCalledWith(custom, 'test-refresh');
  expect(storeRefreshToken).not.toHaveBeenCalled();
  expect(http.mock.calls.every((call) => call[5] === custom || call[5]?.origin === custom.origin)).toBe(true);
  expect(http.mock.calls.some(([path]) => path.endsWith('pomelo_profile'))).toBe(false);
  expect(prepareSeedUsageReport).not.toHaveBeenCalled();
});
it('does not send credentials to a different server after binding or restoring', async () => {
  jest.mocked(getBoundOrigin).mockResolvedValue('https://original.example.test');
  await client.signIn('person@example.test', 'secret', true, custom);
  expect(http).not.toHaveBeenCalled();
  jest.mocked(readCustomSession).mockResolvedValue({ ...custom, refreshToken: 'stale' });
  await client.restore();
  expect(http).not.toHaveBeenCalled();
  expect(readRefreshToken).not.toHaveBeenCalled();
});
