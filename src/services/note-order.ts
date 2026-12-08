interface OrderedNote { uuid: string; pinned: boolean }
export interface CardBounds { id: string; x: number; y: number; width: number; height: number }

export function planNoteMove<T extends OrderedNote>(notes: readonly T[], uuid: string, direction: number) {
  const index = notes.findIndex((note) => note.uuid === uuid);
  if (index < 0 || !Number.isInteger(direction)) return null;
  const targetIndex = Math.max(0, Math.min(notes.length - 1, index + direction));
  const target = notes[targetIndex];
  if (targetIndex === index || target.pinned !== notes[index].pinned) return null;
  const reordered = [...notes];
  const [item] = reordered.splice(index, 1);
  reordered.splice(targetIndex, 0, item);
  return { target: target.uuid, after: targetIndex > index, notes: reordered };
}

export function containsPoint(rect: CardBounds, x: number, y: number) {
  return rect.width > 0 && rect.height > 0 &&
    x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

export function findDropTarget(bounds: CardBounds[], x: number, y: number): string | null {
  return bounds.find((rect) => containsPoint(rect, x, y))?.id ?? null;
}

export function getDropDestination(notes: readonly OrderedNote[], uuid: string, target: string | null) {
  if (!target || uuid === target) return null;
  const from = notes.findIndex((note) => note.uuid === uuid);
  const to = notes.findIndex((note) => note.uuid === target);
  if (from < 0 || to < 0 || notes[from].pinned !== notes[to].pinned) return null;
  return { target, after: to > from, direction: to - from };
}
