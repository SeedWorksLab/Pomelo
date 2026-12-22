import { mergeNotes, type SyncNote } from '../../src/cloud/sync-model';
import { parseSyncNote } from '../../src/cloud/validation';
import { buildSharedStyle } from '../../src/cloud/shared-style';
import { noteBody } from '../../src/services/note-service';

const base: SyncNote = {
  uuid: '9a788c1e-361b-420c-95ec-23c3ea02bbf5', title: 'Shopping', body: 'Original',
  pinned: false, archived: false, createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z', deletedAt: null, trashedAt: null,
  kind: 'text', items: [], background: 'default', position: 1,
};
const checklist = (items: SyncNote['items']): SyncNote => {
  const note = { ...base, kind: 'checklist' as const, items };
  return { ...note, body: noteBody(note) };
};
it('merges disjoint scalar edits without a conflict', () => {
  const result = mergeNotes(base, { ...base, title: 'Our title' }, { ...base, body: 'Their text' });
  expect(result).toMatchObject({ note: { title: 'Our title', body: 'Their text' }, conflict: null });
});
it('syncs and merges notebook section membership as a note field', () => {
  const sectionId = '63c3853e-8912-47e3-b410-11b7eb95a0ef';
  const local = { ...base, notebookSectionId: sectionId, title: 'Our title' };
  const remote = { ...base, body: 'Their text' };
  expect(mergeNotes(base, local, remote)).toMatchObject({
    note: { notebookSectionId: sectionId, title: 'Our title', body: 'Their text' }, conflict: null,
  });
  expect(parseSyncNote({ ...base, notebookSectionId: sectionId }).notebookSectionId).toBe(sectionId);
  expect(() => parseSyncNote({ ...base, notebookSectionId: 'not-a-uuid' })).toThrow();
});

it('syncs trash state as an independent note field', () => {
  const trashedAt = '2026-02-02T00:00:00.000Z';
  const local = { ...base, trashedAt };
  expect(mergeNotes(base, local, { ...base, body: 'Their text' })).toMatchObject({
    note: { trashedAt, body: 'Their text' }, conflict: null,
  });
  expect(parseSyncNote(local).trashedAt).toBe(trashedAt);
  expect(() => parseSyncNote({ ...base, trashedAt: 'not-a-time' })).toThrow();
});

it('preserves the complete local version on competing text edits, regardless of device clock', () => {
  const local = { ...base, body: 'Our text', updatedAt: '2099-01-01T00:00:00.000Z' };
  expect(mergeNotes(base, local, { ...base, body: 'Their text' })).toMatchObject({
    note: { body: 'Their text' }, conflict: local,
  });
});
it('unions concurrent new checklist items without duplicating them', () => {
  const original = checklist([{ id: 'a', text: 'Milk', done: false }]);
  const local = checklist([...original.items, { id: 'b', text: 'Bread', done: false }]);
  const remote = checklist([...original.items, { id: 'c', text: 'Coffee', done: false }]);
  const result = mergeNotes(original, local, remote);
  expect(result.conflict).toBeNull();
  expect(result.note.items.map((i) => i.id).sort()).toEqual(['a', 'b', 'c']);
  expect(result.note.body).toBe(noteBody(result.note));
  expect(mergeNotes(result.note, result.note, result.note).note).toEqual(result.note);
});
it('merges item text and completion independently', () => {
  const original = checklist([{ id: 'a', text: 'Milk', done: false }]);
  const result = mergeNotes(original, checklist([{ id: 'a', text: 'Oat milk', done: false }]),
    checklist([{ id: 'a', text: 'Milk', done: true }]));
  expect(result.conflict).toBeNull();
  expect(result.note.items).toEqual([{ id: 'a', text: 'Oat milk', done: true }]);
});
it('merges checklist indentation from the wire carrier without a conflict', () => {
  const original = checklist([{ id: 'a', text: 'Milk', done: false }, { id: 'b', text: 'Tea', done: false }]);
  const wire = parseSyncNote({ ...original, sharedStyle: buildSharedStyle({ items: [
    original.items[0], { ...original.items[1], indented: true },
  ] }) });
  expect(wire.items).toEqual(original.items);
  expect(wire.sharedStyle?.indentation).toEqual(['b']);
  const remote = { ...original, sharedStyle: buildSharedStyle({ items: [
    { ...original.items[0], indented: true }, original.items[1],
  ] }) };
  const result = mergeNotes(original, wire, remote);
  expect(result.conflict).toBeNull();
  expect(result.note.sharedStyle?.indentation).toEqual(['a', 'b']);
});
it('removes unchanged items, but preserves edit-versus-removal conflicts', () => {
  const original = checklist([{ id: 'a', text: 'Milk', done: false }]);
  expect(mergeNotes(original, checklist([]), original).note.items).toEqual([]);
  const local = checklist([{ id: 'a', text: 'Oat milk', done: false }]);
  const result = mergeNotes(original, local, checklist([]));
  expect(result.note.items).toEqual(local.items);
  expect(result.conflict).toEqual(local);
});
it('retains edits when another device deletes the note', () => {
  const local = { ...base, body: 'Important edit' };
  expect(mergeNotes(base, local, { ...base, deletedAt: '2026-02-01T00:00:00.000Z' })).toMatchObject({
    note: { deletedAt: '2026-02-01T00:00:00.000Z' }, conflict: local,
  });
  expect(mergeNotes(base, { ...base, deletedAt: '2026-02-01T00:00:00.000Z' }, local).conflict).toEqual(local);
});
it('never resurrects a conflict copy for two tombstones', () => {
  expect(mergeNotes(base, { ...base, deletedAt: '2026-02-01T00:00:00.000Z' },
    { ...base, deletedAt: '2026-03-01T00:00:00.000Z' }).conflict).toBeNull();
});
it('preserves both complete versions if merging exceeds the checklist limit', () => {
  const local = checklist(Array.from({ length: 300 }, (_, i) => ({ id: `l${i}`, text: 'a', done: false })));
  const remote = checklist(Array.from({ length: 300 }, (_, i) => ({ id: `r${i}`, text: 'b', done: false })));
  expect(mergeNotes(checklist([]), local, remote)).toEqual({ note: remote, conflict: local });
});
it('rejects untrusted note data and remote asset paths', () => {
  expect(parseSyncNote(base)).toEqual(base);
  expect(parseSyncNote({ ...base, background: 'cloud-image:14:9a788c1e-361b-420c-95ec-23c3ea02bbf5.jpg' }).background)
    .toBe('cloud-image:14:9a788c1e-361b-420c-95ec-23c3ea02bbf5.jpg');
  for (const patch of [
    { background: 'https://example.com/avatar.png' }, { background: 'file:///private/image' },
    { background: 'cloud-image:14:../../evil.jpg' },
    { background: 'cloud-image:14:9a788c1e-361b-420c-95ec-23c3ea02bbf5.exe' },
    { items: [{ id: 'a', text: 'x', done: false }, { id: 'a', text: 'y', done: false }] },
    { body: 'x'.repeat(100_001) }, { pinned: 1 }, { position: Infinity }, { createdAt: 'invalid' },
  ]) expect(() => parseSyncNote({ ...base, ...patch })).toThrow();
});
