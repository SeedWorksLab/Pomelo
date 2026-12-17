import { checklistAutoScrollStep, checklistDropTarget, idleDrag, nextChecklistDragState, type ChecklistDragLimits } from '../../src/services/checklist-drag';

const limits: ChecklistDragLimits = {
  indent: 32, canIndent: true, canOutdent: false,
};

describe('checklist drag clamping', () => {
  it('ignores jitter until the gesture picks an axis', () => {
    expect(nextChecklistDragState(idleDrag, { x: 5, y: 5 }, limits)).toEqual(idleDrag);
    expect(nextChecklistDragState(idleDrag, { x: 9, y: 4 }, limits)).toEqual({
      axis: 'horizontal', offset: { x: 9, y: 0 },
    });
  });

  it('locks horizontal drags to one indent step and ignores later vertical movement', () => {
    const started = nextChecklistDragState(idleDrag, { x: 12, y: 3 }, limits);
    expect(started).toEqual({ axis: 'horizontal', offset: { x: 12, y: 0 } });
    expect(nextChecklistDragState(started, { x: 500, y: 40 }, limits)).toEqual({
      axis: 'horizontal', offset: { x: 32, y: 0 },
    });
  });

  it('does not allow indenting past the current indentation', () => {
    const outdentOnly = { ...limits, canIndent: false, canOutdent: true };
    expect(nextChecklistDragState(idleDrag, { x: -40, y: 0 }, outdentOnly)).toEqual({
      axis: 'horizontal', offset: { x: -32, y: 0 },
    });
    expect(nextChecklistDragState(idleDrag, { x: 40, y: 0 }, outdentOnly)).toEqual({
      axis: 'horizontal', offset: { x: 0, y: 0 },
    });
  });

  it('follows a vertical drag past the next item instead of stopping at item centers', () => {
    const started = nextChecklistDragState(idleDrag, { x: 2, y: 30 }, limits);
    expect(started).toEqual({ axis: 'vertical', offset: { x: 0, y: 30 } });
    expect(nextChecklistDragState(started, { x: 300, y: 400 }, limits)).toEqual({
      axis: 'vertical', offset: { x: 0, y: 400 },
    });
    expect(nextChecklistDragState(started, { x: 300, y: -400 }, limits)).toEqual({
      axis: 'vertical', offset: { x: 0, y: -400 },
    });
  });
});

describe('checklist drag scrolling and drop targets', () => {
  it('scrolls only when the finger reaches a list edge', () => {
    expect(checklistAutoScrollStep(200, 100, 400)).toBe(0);
    expect(checklistAutoScrollStep(100, 100, 400)).toBe(-12);
    expect(checklistAutoScrollStep(128, 100, 400)).toBe(-6);
    expect(checklistAutoScrollStep(450, 100, 400)).toBe(2);
    expect(checklistAutoScrollStep(500, 100, 400)).toBe(12);
    expect(checklistAutoScrollStep(100, 100, 0)).toBe(0);
  });

  it('picks the closest measured item as the drop target', () => {
    const targets = [
      { id: 'a', center: 40 },
      { id: 'b', center: 80 },
      { id: 'c', center: 120 },
    ];
    expect(checklistDropTarget(targets, 42, 'a')).toBe('a');
    expect(checklistDropTarget(targets, 92, 'b')).toBe('b');
    expect(checklistDropTarget(targets, 500, 'b')).toBe('c');
    expect(checklistDropTarget(targets, -500, 'b')).toBe('a');
    expect(checklistDropTarget([], 80, 'b')).toBe('b');
  });
});
