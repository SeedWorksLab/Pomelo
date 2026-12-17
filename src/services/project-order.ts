import type { Project } from '../models/project';
import {
  canNestNode, getNodeDropTarget, moveNodeInList,
  type HierarchyDropPlacement, type HierarchyDropTarget, type HierarchyRowBounds,
} from './hierarchy-order';

export type ProjectDropPlacement = HierarchyDropPlacement;
export type ProjectDropTarget = HierarchyDropTarget;
export type ProjectRowBounds = HierarchyRowBounds;

export function canNestProject(projects: readonly Project[], sourceId: string, targetId: string): boolean {
  return canNestNode(projects, sourceId, targetId);
}

export function getProjectDropTarget(
  projects: readonly Project[], sourceId: string, targetId: string, pointerY: number, bounds: ProjectRowBounds,
): ProjectDropTarget | null {
  return getNodeDropTarget(projects, sourceId, targetId, pointerY, bounds);
}

export function moveProjectInList(
  projects: readonly Project[], sourceId: string, drop: ProjectDropTarget,
): Project[] | null {
  return moveNodeInList(projects, sourceId, drop);
}
