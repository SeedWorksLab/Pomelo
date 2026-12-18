export type ChecklistDragAxis = 'none' | 'horizontal' | 'vertical';

export interface Point {
  x: number;
  y: number;
}

export interface ChecklistDragLimits {
  indent: number;
  canIndent: boolean;
  canOutdent: boolean;
  threshold?: number;
}

export interface ChecklistDragState {
  axis: ChecklistDragAxis;
  offset: Point;
}

export const idleDrag: ChecklistDragState = { axis: 'none', offset: { x: 0, y: 0 } };

export const checklistAutoScrollEdge = 56;
export const checklistAutoScrollMaxStep = 12;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Locks a gesture to one axis; vertical movement stays under the finger for the whole list. */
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
  return { axis, offset: { x: 0, y: delta.y } };
}

/** Scrolls the checklist when a dragged item approaches the top or bottom edge. */
export function checklistAutoScrollStep(y: number, viewportTop: number, viewportHeight: number,
  edge = checklistAutoScrollEdge, maxStep = checklistAutoScrollMaxStep): number {
  if (viewportHeight <= 0 || edge <= 0 || maxStep <= 0) return 0;
  if (edge * 2 >= viewportHeight) return 0;
  const topEdge = viewportTop + edge;
  const bottomEdge = viewportTop + viewportHeight - edge;
  if (y < topEdge) return -Math.ceil(clamp((topEdge - y) / edge, 0, 1) * maxStep);
  if (y > bottomEdge) return Math.ceil(clamp((y - bottomEdge) / edge, 0, 1) * maxStep);
  return 0;
}

export interface ChecklistDropTarget {
  id: string;
  center: number;
}

/** Finds the measured item whose center is closest to the dragged item's final center. */
export function checklistDropTarget(targets: readonly ChecklistDropTarget[], center: number, fallbackId: string): string {
  let closest = fallbackId;
  let distance = Infinity;
  for (const target of targets) {
    const gap = Math.abs(target.center - center);
    if (gap < distance) {
      closest = target.id;
      distance = gap;
    }
  }
  return closest;
}

