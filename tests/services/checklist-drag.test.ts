import { idleDrag, nextChecklistDragState, type ChecklistDragLimits } from '../../src/services/checklist-drag';

const limits: ChecklistDragLimits = {
  indent: 32, minY: -80, maxY: 120, canIndent: true, canOutdent: false,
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

  it('locks vertical drags to the item range and ignores later horizontal movement', () => {
    const started = nextChecklistDragState(idleDrag, { x: 2, y: 30 }, limits);
    expect(started).toEqual({ axis: 'vertical', offset: { x: 0, y: 30 } });
    expect(nextChecklistDragState(started, { x: 300, y: 400 }, limits)).toEqual({
      axis: 'vertical', offset: { x: 0, y: 120 },
    });
    expect(nextChecklistDragState(started, { x: 300, y: -400 }, limits)).toEqual({
      axis: 'vertical', offset: { x: 0, y: -80 },
    });
  });
});
