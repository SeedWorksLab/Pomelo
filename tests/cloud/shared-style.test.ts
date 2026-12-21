import { buildSharedStyle, parseSharedStyle } from '../../src/cloud/shared-style';
import { parseShares, SharedEditSession, sharedEdit } from '../../src/cloud/collaboration';
import type { SyncNote } from '../../src/cloud/sync-model';

const uuid = '9a788c1e-361b-420c-95ec-23c3ea02bbf5';
it('shares supported styling but never includes local file or label information', () => {
  const stamp = '2026-01-01T00:00:00.000Z';
  const note: SyncNote = { uuid, title: 'Shared', body: 'Text', pinned: false, archived: false, createdAt: stamp,
    updatedAt: stamp, background: 'default', deletedAt: null, items: [], kind: 'text', position: 0 };
  const payload = sharedEdit(note, { title: 'Edited', body: 'New text', formats: { 'paragraph:0': { bold: true } },
    background: 'file:///private/picture.jpg', labelId: 'private' });
  expect(payload).toMatchObject({ background: 'default', sharedStyle: { formats: { 'paragraph:0': { bold: true } }, color: null } });
  expect(JSON.stringify(payload)).not.toContain('private');
  expect(buildSharedStyle({ background: '#aabbcc' }).color).toBe('#aabbcc');
});
it('round-trips checklist indentation without carrying local appearance', () => {
  const style = buildSharedStyle({ items: [
    { id: 'a', text: 'Milk', done: false },
    { id: 'b', text: 'Tea', done: false, indented: true },
  ] });
  expect(style).toEqual({ formats: {}, color: null, indentation: ['b'] });
  expect(parseSharedStyle(JSON.parse(JSON.stringify(style)))).toEqual(style);
});

it('rejects arbitrary style keys, external backgrounds and unrecognized member roles', () => {
  expect(() => parseSharedStyle({ color: 'https://example.test/a', indentation: [], formats: {} })).toThrow();
  expect(() => parseSharedStyle({ color: null, indentation: [], formats: { unexpected: { bold: true } } })).toThrow();
  expect(() => parseShares([{ id: uuid, role: 'owner', accepted: true, title: '', email: '' }])).toThrow();
});

it('retries disjoint shared edits against the fresh revision without overwriting fields the user never changed', async () => {
  const stamp = '2026-01-01T00:00:00.000Z';
  const base: SyncNote = { uuid, title: 'Original', body: 'Original body', pinned: false, archived: false, createdAt: stamp,
    updatedAt: stamp, background: 'default', deletedAt: null, items: [], kind: 'text', position: 0,
    sharedStyle: { formats: {}, color: null, indentation: [] } };
  let server = { revision: 2, note: { ...base, title: 'Their title' } };
  const collaborate = jest.fn(async (action: string, data?: Record<string, unknown>) => {
    if (action === 'read') return { role: 'editor', record: server };
    if (data?.revision !== server.revision) throw new Error('conflict');
    server = { revision: server.revision + 1, note: data.note as SyncNote };
    return { role: 'editor', record: server };
  });
  const session = new SharedEditSession({ collaborate }, uuid, { revision: 1, note: base });
  await expect(session.save({ title: 'Original', body: 'My first edit' })).resolves.toMatchObject({ title: 'Their title', body: 'My first edit' });
  await expect(session.save({ title: 'Original', body: 'My second edit' })).resolves.toMatchObject({ title: 'Their title', body: 'My second edit' });
});
