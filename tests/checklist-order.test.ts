import { checklistDropTarget } from '../src/services/checklist-drag';
import { insertItemAfter, moveItem, moveChecklistGroup, updateItem } from '../src/services/checklist-service';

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

test('a vertical drop reorders an item into the slot under the finger', () => {
  const four = [...items, { id: 'c', text: 'Third', done: false }, { id: 'd', text: 'Fourth', done: false }];
  const targets = four.map((item, index) => ({ id: item.id, center: 40 + index * 40 }));
  const startCenter = targets[0].center;
  const target = checklistDropTarget(targets, startCenter + 120, 'a');
  expect(target).toBe('d');
  expect(moveChecklistGroup(four, 'a', target).map((item) => item.id)).toEqual(['b', 'c', 'd', 'a']);
});
