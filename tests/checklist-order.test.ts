import { insertItemAfter, moveItem, updateItem } from '../src/services/checklist-service';

const items = [
  { id: 'a', text: 'First', done: false },
  { id: 'b', text: 'Second', done: false },
];

test('moves checklist items without losing contents', () => {
  expect(moveItem(items, 'b', -1).map((item) => item.id)).toEqual(['b', 'a']);
  expect(moveItem(items, 'a', -1)).toBe(items);
  expect(items.map((item) => item.id)).toEqual(['a', 'b']);
});

test('inserts a new editable item after the current item and keeps its indentation', () => {
  const indented = updateItem(items, 'a', { indented: true });
  expect(insertItemAfter(indented, 'a', 'new')[1]).toEqual({
    id: 'new', text: '', done: false, indented: true,
  });
});
