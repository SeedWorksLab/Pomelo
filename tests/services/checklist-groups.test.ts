import { changeIndent, deleteCompleted, insertItemAfter, moveChecklistGroup, removeChecklistItem, setGroupDone, splitChecklist } from '../../src/services/checklist-service';

const items = [
  { id: 'a', text: 'Parent A', done: false },
  { id: 'a1', text: 'Child 1', done: false, indented: true },
  { id: 'a2', text: 'Child 2', done: false, indented: true },
  { id: 'b', text: 'Parent B', done: false },
  { id: 'b1', text: 'Child 3', done: false, indented: true },
  { id: 'c', text: 'Standalone', done: false },
];
const ids = (rows: typeof items) => rows.map((row) => row.id);

it('moves a parent and its children together and only reorders children among siblings', () => {
  expect(ids(moveChecklistGroup(items, 'a', 'b1'))).toEqual(['b', 'b1', 'a', 'a1', 'a2', 'c']);
  expect(ids(moveChecklistGroup(items, 'b', 'a2'))).toEqual(['b', 'b1', 'a', 'a1', 'a2', 'c']);
  expect(ids(moveChecklistGroup(items, 'a1', 'a2'))).toEqual(['a', 'a2', 'a1', 'b', 'b1', 'c']);
  expect(moveChecklistGroup(items, 'a1', 'b1')).toBe(items);
});

it('indents one level, outdents without taking unrelated siblings, and does not split a group on Enter', () => {
  expect(changeIndent(items, 'a', true)).toBe(items);
  expect(changeIndent(items, 'c', true).at(-1)?.indented).toBe(true);
  expect(ids(changeIndent(items, 'a1', false))).toEqual(['a', 'a2', 'a1', 'b', 'b1', 'c']);
  expect(ids(insertItemAfter(items, 'a', 'new'))).toEqual(['a', 'new', 'a1', 'a2', 'b', 'b1', 'c']);
  expect(ids(insertItemAfter(items, 'c', 'new'))).toEqual(['a', 'a1', 'a2', 'b', 'b1', 'c', 'new']);
});

it('lets one parent hold any number of sub items', () => {
  const grouped = changeIndent(changeIndent(items, 'b', true), 'c', true);
  expect(ids(grouped)).toEqual(ids(items));
  expect(grouped.filter((row) => row.indented).map((row) => row.id)).toEqual(['a1', 'a2', 'b', 'b1', 'c']);
  expect(ids(changeIndent(grouped, 'b', false))).toEqual(['a', 'a1', 'a2', 'b1', 'c', 'b']);
});

it('checks a group together and promotes a child if its parent is removed', () => {
  const completed = setGroupDone(items, 'a', true);
  expect(ids(splitChecklist(completed).done)).toEqual(['a', 'a1', 'a2']);
  expect(ids(splitChecklist(setGroupDone(completed, 'a', false)).active)).toEqual(ids(items));
  expect(removeChecklistItem(items, 'a')[0]).toMatchObject({ id: 'a1', indented: false });
  const mixed = setGroupDone(completed, 'a1', false);
  expect(deleteCompleted(mixed)[0]).toMatchObject({ id: 'a1', indented: false });
});
