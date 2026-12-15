import type { Project } from '../models/project';

export type ProjectDropPlacement = 'before' | 'after' | 'inside';

export interface ProjectDropTarget {
  targetId: string;
  placement: ProjectDropPlacement;
  parentId: string | null;
}

export interface ProjectRowBounds {
  id: string;
  y: number;
  height: number;
}

export function canNestProject(projects: readonly Project[], sourceId: string, targetId: string): boolean {
  if (sourceId === targetId) return false;
  const source = projects.find((project) => project.id === sourceId);
  const target = projects.find((project) => project.id === targetId);
  if (!source || !target) return false;
  if (source.parentId !== null) return false;
  if (target.parentId !== null) return false;
  if (projects.some((project) => project.parentId === source.id)) return false;
  return true;
}

export function getProjectDropTarget(
  projects: readonly Project[],
  sourceId: string,
  targetId: string,
  pointerY: number,
  bounds: ProjectRowBounds,
): ProjectDropTarget | null {
  if (sourceId === targetId) return null;
  const source = projects.find((project) => project.id === sourceId);
  const target = projects.find((project) => project.id === targetId);
  if (!source || !target || bounds.height <= 0) return null;

  const ratio = Math.max(0, Math.min(1, (pointerY - bounds.y) / bounds.height));
  const nest = canNestProject(projects, sourceId, targetId);
  const placement: ProjectDropPlacement = nest && ratio > 0.25 && ratio < 0.75
    ? 'inside'
    : ratio < 0.5 ? 'before' : 'after';

  if (placement === 'inside') {
    return { targetId, placement, parentId: targetId };
  }

  const parentId = target.parentId ?? null;
  // A root project with children cannot be nested under another parent.
  if (parentId !== null && projects.some((project) => project.parentId === source.id)) return null;

  return { targetId, placement, parentId };
}

export function moveProjectInList(
  projects: readonly Project[],
  sourceId: string,
  drop: ProjectDropTarget,
): Project[] | null {
  const source = projects.find((project) => project.id === sourceId);
  const target = projects.find((project) => project.id === drop.targetId);
  if (!source || !target) return null;
  if (drop.placement === 'inside') {
    if (!canNestProject(projects, sourceId, drop.targetId)) return null;
  } else {
    if (drop.parentId !== (target.parentId ?? null)) return null;
    if (drop.parentId !== null && projects.some((project) => project.parentId === source.id)) return null;
  }

  const next = projects.map((project) => (
    project.id === sourceId ? { ...project, parentId: drop.parentId } : project
  ));

  const siblings = next
    .filter((project) => (project.parentId ?? null) === drop.parentId && project.id !== sourceId)
    .sort((a, b) => a.position - b.position || a.updatedAt.localeCompare(b.updatedAt) || a.id.localeCompare(b.id));

  if (drop.placement === 'inside') {
    siblings.push({ ...source, parentId: drop.parentId });
  } else {
    const targetIndex = siblings.findIndex((project) => project.id === drop.targetId);
    if (targetIndex < 0) return null;
    const insertAt = drop.placement === 'before' ? targetIndex : targetIndex + 1;
    siblings.splice(insertAt, 0, { ...source, parentId: drop.parentId });
  }

  const positions = new Map<string, number>();
  siblings.forEach((project, index) => positions.set(project.id, index + 1));

  const result = next.map((project) => {
    const position = positions.get(project.id);
    return position === undefined ? project : { ...project, position };
  });

  const unchanged = result.every((project, index) => {
    const prev = projects[index];
    return prev.id === project.id && prev.parentId === project.parentId && prev.position === project.position;
  });
  return unchanged ? null : result;
}
