import type { Notebook } from '../models/notebook';
import {
  canNestNode, getNodeDropTarget, moveNodeInList,
  type HierarchyDropPlacement, type HierarchyDropTarget, type HierarchyRowBounds,
} from './hierarchy-order';

export type NotebookDropPlacement = HierarchyDropPlacement;
export type NotebookDropTarget = HierarchyDropTarget;
export type NotebookRowBounds = HierarchyRowBounds;

export function canNestNotebook(notebooks: readonly Notebook[], sourceId: string, targetId: string): boolean {
  return canNestNode(notebooks, sourceId, targetId);
}

export function getNotebookDropTarget(
  notebooks: readonly Notebook[], sourceId: string, targetId: string, pointerY: number, bounds: NotebookRowBounds,
): NotebookDropTarget | null {
  return getNodeDropTarget(notebooks, sourceId, targetId, pointerY, bounds);
}

export function moveNotebookInList(
  notebooks: readonly Notebook[], sourceId: string, drop: NotebookDropTarget,
): Notebook[] | null {
  return moveNodeInList(notebooks, sourceId, drop);
}
