import { backspaceEmptyChecklistItem, deleteCompleted, uncheckAll, updateItem } from '../../src/services/checklist-service';

const items = [
  { id: 'a', text: 'First', done: false },
  { id: 'b', text: 'Second', done: true },
  { id: 'c', text: 'Third', done: false },
];

it('toggles and edits only the selected stable item without mutating the original', () => {
  expect(updateItem(items, 'a', { done: true })[0].done).toBe(true);
  expect(items[0].done).toBe(false);
  expect(updateItem(items, 'b', { text: 'Changed' })[1]).toEqual({ id: 'b', text: 'Changed', done: true });
  expect(updateItem(items, 'missing', { done: true })).toEqual(items);
});

it('unchecks all items while preserving text, identity and order', () => {
  expect(uncheckAll(items)).toEqual(items.map((item) => ({ ...item, done: false })));
  expect(items[1].done).toBe(true);
});

it('deletes completed items only, preserving the remaining order', () => {
  expect(deleteCompleted(items)).toEqual([items[0], items[2]]);
  expect(deleteCompleted([])).toEqual([]);
  expect(deleteCompleted(items.map((item) => ({ ...item, done: true })))).toEqual([]);
});

it('backspaces an empty item and targets the row above or the title', () => {
  const withEmpty = [items[0], { id: 'empty', text: '', done: false }, items[2]];
  expect(backspaceEmptyChecklistItem(withEmpty, 'empty')).toEqual({
    items: [items[0], items[2]], previousId: 'a',
  });
  expect(backspaceEmptyChecklistItem([{ id: 'first', text: '', done: false }, items[2]], 'first')).toEqual({
    items: [items[2]], previousId: null,
  });
  expect(withEmpty).toHaveLength(3);
});

it('leaves items with text, whitespace-only items and unknown ids untouched', () => {
  expect(backspaceEmptyChecklistItem(items, 'a')).toBeNull();
  expect(backspaceEmptyChecklistItem(items, 'missing')).toBeNull();
  expect(backspaceEmptyChecklistItem([{ id: 'space', text: ' ', done: false }], 'space')).toBeNull();
});
