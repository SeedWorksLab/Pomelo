export type ChecklistDragAxis = 'none' | 'horizontal' | 'vertical';

export interface Point {
  x: number;
  y: number;
}

export interface ChecklistDragLimits {
  indent: number;
  minY: number;
  maxY: number;
  canIndent: boolean;
  canOutdent: boolean;
  threshold?: number;
}

export interface ChecklistDragState {
  axis: ChecklistDragAxis;
  offset: Point;
}

export const idleDrag: ChecklistDragState = { axis: 'none', offset: { x: 0, y: 0 } };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Locks a gesture to one axis and keeps the visual offset inside the checklist. */
export function nextChecklistDragState(current: ChecklistDragState, delta: Point, limits: ChecklistDragLimits): ChecklistDragState {
  const threshold = limits.threshold ?? 8;
  let axis = current.axis;
  if (axis === 'none') {
    if (Math.abs(delta.x) < threshold && Math.abs(delta.y) < threshold) return idleDrag;
    axis = Math.abs(delta.x) >= Math.abs(delta.y) ? 'horizontal' : 'vertical';
  }
  if (axis === 'horizontal') {
    const minX = limits.canOutdent ? -limits.indent : 0;
    const maxX = limits.canIndent ? limits.indent : 0;
    return { axis, offset: { x: clamp(delta.x, minX, maxX), y: 0 } };
  }
  return { axis, offset: { x: 0, y: clamp(delta.y, limits.minY, limits.maxY) } };
}
