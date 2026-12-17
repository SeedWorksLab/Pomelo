/** Shared ordering rules for one-level-deep sidebar trees (projects and notebooks). */
export interface HierarchyNode {
  id: string;
  parentId: string | null;
  position: number;
  updatedAt: string;
}

export type HierarchyDropPlacement = 'before' | 'after' | 'inside';

export interface HierarchyDropTarget {
  targetId: string;
  placement: HierarchyDropPlacement;
  parentId: string | null;
}

export interface HierarchyRowBounds {
  id: string;
  y: number;
  height: number;
}

export function canNestNode<T extends HierarchyNode>(nodes: readonly T[], sourceId: string, targetId: string): boolean {
  if (sourceId === targetId) return false;
  const source = nodes.find((node) => node.id === sourceId);
  const target = nodes.find((node) => node.id === targetId);
  if (!source || !target) return false;
  if (source.parentId !== null) return false;
  if (target.parentId !== null) return false;
  if (nodes.some((node) => node.parentId === source.id)) return false;
  return true;
}

export function getNodeDropTarget<T extends HierarchyNode>(
  nodes: readonly T[], sourceId: string, targetId: string, pointerY: number, bounds: HierarchyRowBounds,
): HierarchyDropTarget | null {
  if (sourceId === targetId) return null;
  const source = nodes.find((node) => node.id === sourceId);
  const target = nodes.find((node) => node.id === targetId);
  if (!source || !target || bounds.height <= 0) return null;

  const ratio = Math.max(0, Math.min(1, (pointerY - bounds.y) / bounds.height));
  const nest = canNestNode(nodes, sourceId, targetId);
  const placement: HierarchyDropPlacement = nest && ratio > 0.25 && ratio < 0.75
    ? 'inside'
    : ratio < 0.5 ? 'before' : 'after';

  if (placement === 'inside') return { targetId, placement, parentId: targetId };

  const parentId = target.parentId ?? null;
  // A parent with children cannot be nested under another parent.
  if (parentId !== null && nodes.some((node) => node.parentId === source.id)) return null;
  return { targetId, placement, parentId };
}

export function moveNodeInList<T extends HierarchyNode>(
  nodes: readonly T[], sourceId: string, drop: HierarchyDropTarget,
): T[] | null {
  const source = nodes.find((node) => node.id === sourceId);
  const target = nodes.find((node) => node.id === drop.targetId);
  if (!source || !target) return null;
  if (drop.placement === 'inside') {
    if (!canNestNode(nodes, sourceId, drop.targetId)) return null;
  } else {
    if (drop.parentId !== (target.parentId ?? null)) return null;
    if (drop.parentId !== null && nodes.some((node) => node.parentId === source.id)) return null;
  }

  const next = nodes.map((node) => (
    node.id === sourceId ? { ...node, parentId: drop.parentId } : node
  ));

  const siblings = next
    .filter((node) => (node.parentId ?? null) === drop.parentId && node.id !== sourceId)
    .sort((a, b) => a.position - b.position || a.updatedAt.localeCompare(b.updatedAt) || a.id.localeCompare(b.id));

  if (drop.placement === 'inside') {
    siblings.push({ ...source, parentId: drop.parentId });
  } else {
    const targetIndex = siblings.findIndex((node) => node.id === drop.targetId);
    if (targetIndex < 0) return null;
    const insertAt = drop.placement === 'before' ? targetIndex : targetIndex + 1;
    siblings.splice(insertAt, 0, { ...source, parentId: drop.parentId });
  }

  const positions = new Map<string, number>();
  siblings.forEach((node, index) => positions.set(node.id, index + 1));

  const result = next.map((node) => {
    const position = positions.get(node.id);
    return position === undefined ? node : { ...node, position };
  });

  const unchanged = result.every((node, index) => {
    const prev = nodes[index];
    return prev.id === node.id && prev.parentId === node.parentId && prev.position === node.position;
  });
  return unchanged ? null : result;
}
