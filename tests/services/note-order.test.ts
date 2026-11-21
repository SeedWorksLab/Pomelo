import { findDropTarget, planNoteMove } from '../../src/services/note-order';

const notes = [
  { uuid: 'pinned', pinned: true },
  { uuid: 'first', pinned: false },
  { uuid: 'second', pinned: false },
  { uuid: 'third', pinned: false },
];

it('plans stable moves without mutating the feed or crossing pinned groups', () => {
  expect(planNoteMove(notes, 'second', -1)).toEqual({
    target: 'first', after: false, notes: [notes[0], notes[2], notes[1], notes[3]],
  });
  expect(planNoteMove(notes, 'first', 100)).toEqual({
    target: 'third', after: true, notes: [notes[0], notes[2], notes[3], notes[1]],
  });
  expect(notes[1].uuid).toBe('first');
  expect(planNoteMove(notes, 'first', -1)).toBeNull();
  expect(planNoteMove(notes, 'missing', 1)).toBeNull();
  expect(planNoteMove(notes, 'first', 0)).toBeNull();
  expect(planNoteMove([], 'first', 1)).toBeNull();
  expect(planNoteMove(notes, 'first', NaN)).toBeNull();
});

it('targets actual measured masonry bounds rather than assuming equal-height rows', () => {
  const bounds = [
    { id: 'tall', x: 0, y: 100, width: 100, height: 300 },
    { id: 'short', x: 110, y: 100, width: 100, height: 100 },
    { id: 'below', x: 110, y: 210, width: 100, height: 200 },
  ];
  expect(findDropTarget(bounds, 40, 300)).toBe('tall');
  expect(findDropTarget(bounds, 140, 300)).toBe('below');
  expect(findDropTarget(bounds, 105, 300)).toBeNull();
  expect(findDropTarget(bounds, 40, 50)).toBeNull();
  expect(findDropTarget([], 0, 0)).toBeNull();
});
