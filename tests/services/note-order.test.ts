import { findDropTarget, getDropDestination, planNoteMove } from '../../src/services/note-order';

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

it('previews the relative position that release will commit for every valid target', () => {
  for (const source of notes) {
    for (const target of notes) {
      const preview = getDropDestination(notes, source.uuid, target.uuid);
      if (source === target || source.pinned !== target.pinned) {
        expect(preview).toBeNull();
      } else {
        const order = planNoteMove(notes, source.uuid, preview!.direction)!.notes;
        expect(order.indexOf(source) - order.indexOf(target)).toBe(preview!.after ? 1 : -1);
      }
    }
  }
  expect(getDropDestination(notes, 'first', null)).toBeNull();
  expect(getDropDestination(notes, 'missing', 'first')).toBeNull();
});
