import { mergeNotebookEntities, type SyncNotebook, type SyncNotebookSection } from '../../src/cloud/notebook-sync-model';
import { parseSyncNotebookEntity } from '../../src/cloud/notebook-validation';

const at = '2026-01-01T00:00:00.000Z';
const notebook: SyncNotebook = {
  kind: 'notebook', uuid: 'c3b0c7b1-6aa2-4a37-af6f-cb5c4a76c1d2', name: 'Reading',
  parentId: null, position: 1, archived: false, trashedAt: null, deletedAt: null,
  createdAt: at, updatedAt: at,
};
const section: SyncNotebookSection = {
  kind: 'notebook_section', uuid: '63c3853e-8912-47e3-b410-11b7eb95a0ef',
  notebookId: notebook.uuid, name: 'Section 1', color: '#638645', position: 1,
  deletedAt: null, createdAt: at, updatedAt: at,
};

it('validates bounded notebook and section payloads', () => {
  expect(parseSyncNotebookEntity(notebook)).toEqual(notebook);
  expect(parseSyncNotebookEntity(section)).toEqual(section);
  expect(() => parseSyncNotebookEntity({ ...section, color: 'red' })).toThrow();
  expect(() => parseSyncNotebookEntity({ ...notebook, parentId: 'bad' })).toThrow();
  expect(() => parseSyncNotebookEntity({ ...notebook, uuid: 'bad' })).toThrow();
});

it('merges independent notebook fields and sections without a conflict', () => {
  expect(mergeNotebookEntities(notebook, { ...notebook, name: 'Our name' },
    { ...notebook, position: 2 })).toMatchObject({
    entity: { name: 'Our name', position: 2 }, conflict: null,
  });
  expect(mergeNotebookEntities(section, { ...section, name: 'Our section' },
    { ...section, color: '#abcdef' })).toMatchObject({
    entity: { name: 'Our section', color: '#abcdef' }, conflict: null,
  });
});

it('keeps a live edit when another device deletes the entity', () => {
  const result = mergeNotebookEntities(notebook,
    { ...notebook, deletedAt: at }, { ...notebook, name: 'Still here' });
  expect(result).toMatchObject({ entity: { name: 'Still here', deletedAt: null }, conflict: null });
});
