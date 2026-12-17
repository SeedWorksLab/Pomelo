import { canNestNotebook, getNotebookDropTarget, moveNotebookInList } from '../../src/services/notebook-order';
import type { Notebook } from '../../src/models/notebook';

function notebook(id: string, parentId: string | null, position: number): Notebook {
  return {
    id, name: id, parentId, position,
    archived: false, trashedAt: null, deletedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('notebook-order', () => {
  it('nests only a root notebook without children onto another root notebook', () => {
    const notebooks = [notebook('a', null, 1), notebook('b', null, 2), notebook('c', 'a', 1)];
    expect(canNestNotebook(notebooks, 'b', 'a')).toBe(true);
    expect(canNestNotebook(notebooks, 'a', 'b')).toBe(false); // has children
    expect(canNestNotebook(notebooks, 'c', 'b')).toBe(false); // already a child
    expect(canNestNotebook(notebooks, 'b', 'c')).toBe(false); // target is a child
  });

  it('uses the middle of a row to indent and the edges to reorder', () => {
    const notebooks = [notebook('a', null, 1), notebook('b', null, 2)];
    const bounds = { id: 'a', y: 100, height: 40 };
    expect(getNotebookDropTarget(notebooks, 'b', 'a', 102, bounds)).toMatchObject({ placement: 'before', parentId: null });
    expect(getNotebookDropTarget(notebooks, 'b', 'a', 120, bounds)).toMatchObject({ placement: 'inside', parentId: 'a' });
    expect(getNotebookDropTarget(notebooks, 'b', 'a', 138, bounds)).toMatchObject({ placement: 'after', parentId: null });
  });

  it('reorders siblings and repositions the moved notebook', () => {
    const notebooks = [notebook('a', null, 1), notebook('b', null, 2), notebook('c', null, 3)];
    const next = moveNotebookInList(notebooks, 'c', { targetId: 'a', placement: 'before', parentId: null });
    expect(next?.filter((item) => !item.parentId).sort((x, y) => x.position - y.position).map((item) => item.id))
      .toEqual(['c', 'a', 'b']);
  });

  it('nests a notebook as the last child when dropped inside', () => {
    const notebooks = [notebook('a', null, 1), notebook('a1', 'a', 1), notebook('b', null, 2)];
    const next = moveNotebookInList(notebooks, 'b', { targetId: 'a', placement: 'inside', parentId: 'a' });
    expect(next?.find((item) => item.id === 'b')).toMatchObject({ parentId: 'a', position: 2 });
  });

  it('rejects nesting a notebook that already has children', () => {
    const notebooks = [notebook('a', null, 1), notebook('a1', 'a', 1), notebook('b', null, 2)];
    expect(moveNotebookInList(notebooks, 'a', { targetId: 'b', placement: 'inside', parentId: 'b' })).toBeNull();
  });
});
