import { canNestProject, getProjectDropTarget, moveProjectInList } from '../../src/services/project-order';
import type { Project } from '../../src/models/project';

function p(id: string, parentId: string | null, position: number): Project {
  return {
    id, name: id, status: 'active', parentId, position,
    archived: false, trashedAt: null, deletedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('project-order', () => {
  it('nests only a root project without children onto another root project', () => {
    const projects = [p('a', null, 1), p('b', null, 2), p('c', 'a', 1)];
    expect(canNestProject(projects, 'b', 'a')).toBe(true);
    expect(canNestProject(projects, 'a', 'b')).toBe(false); // has children
    expect(canNestProject(projects, 'c', 'b')).toBe(false); // already child
    expect(canNestProject(projects, 'b', 'c')).toBe(false); // target is child
  });

  it('uses middle of a row to indent and edges to reorder', () => {
    const projects = [p('a', null, 1), p('b', null, 2)];
    const bounds = { id: 'a', y: 100, height: 40 };
    expect(getProjectDropTarget(projects, 'b', 'a', 102, bounds)).toMatchObject({ placement: 'before', parentId: null });
    expect(getProjectDropTarget(projects, 'b', 'a', 120, bounds)).toMatchObject({ placement: 'inside', parentId: 'a' });
    expect(getProjectDropTarget(projects, 'b', 'a', 138, bounds)).toMatchObject({ placement: 'after', parentId: null });
  });

  it('reorders within siblings and repositions', () => {
    const projects = [p('a', null, 1), p('b', null, 2), p('c', null, 3)];
    const next = moveProjectInList(projects, 'c', { targetId: 'a', placement: 'before', parentId: null });
    expect(next?.filter((x) => !x.parentId).sort((x, y) => x.position - y.position).map((x) => x.id)).toEqual(['c', 'a', 'b']);
  });

  it('nests a project as the last child when dropped inside', () => {
    const projects = [p('a', null, 1), p('a1', 'a', 1), p('b', null, 2)];
    const next = moveProjectInList(projects, 'b', { targetId: 'a', placement: 'inside', parentId: 'a' });
    const b = next?.find((x) => x.id === 'b');
    expect(b?.parentId).toBe('a');
    expect(b?.position).toBe(2);
  });

  it('rejects nesting a project with children', () => {
    const projects = [p('a', null, 1), p('a1', 'a', 1), p('b', null, 2)];
    expect(moveProjectInList(projects, 'a', { targetId: 'b', placement: 'inside', parentId: 'b' })).toBeNull();
  });
});
