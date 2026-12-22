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
});

it('moves an indented item into another top-level item group', () => {
  const moved = moveChecklistGroup(items, 'a1', 'b1');
  expect(ids(moved)).toEqual(['a', 'a2', 'b', 'b1', 'a1', 'c']);
  expect(moved.find((row) => row.id === 'a1')?.indented).toBe(true);

  const movedToParent = moveChecklistGroup(items, 'a1', 'c');
  expect(ids(movedToParent)).toEqual(['a', 'a2', 'b', 'b1', 'c', 'a1']);
  expect(movedToParent.find((row) => row.id === 'a1')?.indented).toBe(true);

  const movedOntoParentRow = moveChecklistGroup(items, 'a2', 'b');
  expect(ids(movedOntoParentRow)).toEqual(['a', 'a1', 'b', 'a2', 'b1', 'c']);
  expect(movedOntoParentRow.find((row) => row.id === 'a2')?.indented).toBe(true);

  const movedToOwnParent = moveChecklistGroup(items, 'a2', 'a');
  expect(ids(movedToOwnParent)).toEqual(['a', 'a2', 'a1', 'b', 'b1', 'c']);
  expect(movedToOwnParent.find((row) => row.id === 'a2')?.indented).toBe(true);

  const doneTarget = [{ ...items[0] }, { ...items[1] }, { ...items[2] }, { ...items[3], done: true }, { ...items[4], done: true, indented: true }, { ...items[5] }];
  expect(moveChecklistGroup(doneTarget, 'a1', 'b1')).toBe(doneTarget);
});

it('indents a top-level item when dragged between another parent and its child', () => {
  const moved = moveChecklistGroup(items, 'c', 'b1');
  expect(ids(moved)).toEqual(['a', 'a1', 'a2', 'b', 'c', 'b1']);
  expect(moved.find((row) => row.id === 'c')?.indented).toBe(true);

  const movedBeforeChild = moveChecklistGroup(items, 'c', 'a1');
  expect(ids(movedBeforeChild)).toEqual(['a', 'c', 'a1', 'a2', 'b', 'b1']);
  expect(movedBeforeChild.find((row) => row.id === 'c')?.indented).toBe(true);
});

it('indents one level, outdents in place and keeps following indented siblings under the outdented item, and does not split a group on Enter', () => {
  expect(changeIndent(items, 'a', true)).toBe(items);
  expect(changeIndent(items, 'c', true).at(-1)?.indented).toBe(true);
  const outdented = changeIndent(items, 'a1', false);
  expect(ids(outdented)).toEqual(['a', 'a1', 'a2', 'b', 'b1', 'c']);
  expect(outdented.find((row) => row.id === 'a1')?.indented).toBe(false);
  expect(outdented.find((row) => row.id === 'a2')?.indented).toBe(true);
  expect(ids(insertItemAfter(items, 'a', 'new'))).toEqual(['a', 'new', 'a1', 'a2', 'b', 'b1', 'c']);
  expect(ids(insertItemAfter(items, 'c', 'new'))).toEqual(['a', 'a1', 'a2', 'b', 'b1', 'c', 'new']);
});

it('lets one parent hold any number of sub items', () => {
  const grouped = changeIndent(changeIndent(items, 'b', true), 'c', true);
  expect(ids(grouped)).toEqual(ids(items));
  expect(grouped.filter((row) => row.indented).map((row) => row.id)).toEqual(['a1', 'a2', 'b', 'b1', 'c']);
  const outdented = changeIndent(grouped, 'b', false);
  expect(ids(outdented)).toEqual(['a', 'a1', 'a2', 'b', 'b1', 'c']);
  expect(outdented.find((row) => row.id === 'b')?.indented).toBe(false);
  expect(outdented.filter((row) => row.indented).map((row) => row.id)).toEqual(['a1', 'a2', 'b1', 'c']);
});

it('indents an outdented item together with its indented children under the previous top-level parent', () => {
  const base = [
    { id: '1', text: 'One', done: false },
    { id: '2', text: 'Two', done: false },
    { id: '3', text: 'Three', done: false, indented: true },
    { id: '4', text: 'Four', done: false, indented: true },
  ];
  const indented = changeIndent(base, '2', true);
  expect(indented.map((row) => [row.id, !!row.indented])).toEqual([['1', false], ['2', true], ['3', true], ['4', true]]);
});

it('checks a group together and promotes a child if its parent is removed', () => {
  const completed = setGroupDone(items, 'a', true);
  expect(ids(splitChecklist(completed).done)).toEqual(['a', 'a1', 'a2']);
  expect(ids(splitChecklist(setGroupDone(completed, 'a', false)).active)).toEqual(ids(items));
  expect(removeChecklistItem(items, 'a')[0]).toMatchObject({ id: 'a1', indented: false });
  const mixed = setGroupDone(completed, 'a1', false);
  expect(deleteCompleted(mixed)[0]).toMatchObject({ id: 'a1', indented: false });
});

it('moves a checked child to done even when its parent is still active', () => {
  const mixed = [
    { id: 'a', text: 'Parent', done: false },
    { id: 'a1', text: 'Child done', done: true, indented: true },
    { id: 'a2', text: 'Child open', done: false, indented: true },
  ];
  expect(ids(splitChecklist(mixed).active)).toEqual(['a', 'a2']);
  expect(ids(splitChecklist(mixed).done)).toEqual(['a1']);
});
