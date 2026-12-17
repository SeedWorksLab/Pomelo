import { getNoteDisplayMode, isNoteDisplayMode, isNoteViewKey, nextNoteDisplayMode } from '../../src/services/note-display';

it('cycles comfortable, compact and super-compact displays', () => {
  expect(nextNoteDisplayMode('comfortable')).toBe('compact');
  expect(nextNoteDisplayMode('compact')).toBe('super-compact');
  expect(nextNoteDisplayMode('super-compact')).toBe('comfortable');
});

it('accepts only known display modes', () => {
  expect(isNoteDisplayMode('comfortable')).toBe(true);
  expect(isNoteDisplayMode('super-compact')).toBe(true);
  expect(isNoteDisplayMode('rows')).toBe(false);
  expect(isNoteDisplayMode(null)).toBe(false);
});

it('accepts main, label, project and notebook views only', () => {
  expect(isNoteViewKey('notes')).toBe(true);
  expect(isNoteViewKey('label:abc')).toBe(true);
  expect(isNoteViewKey('project:abc')).toBe(true);
  expect(isNoteViewKey('notebook:abc')).toBe(true);
  expect(isNoteViewKey('project:')).toBe(false);
  expect(isNoteViewKey('settings')).toBe(false);
  expect(isNoteViewKey(null)).toBe(false);
});

it('falls back to comfortable when a view has no saved mode', () => {
  expect(getNoteDisplayMode({}, 'notes')).toBe('comfortable');
  expect(getNoteDisplayMode({ 'project:a': 'compact', 'notebook:b': 'super-compact' }, 'project:a')).toBe('compact');
  expect(getNoteDisplayMode({ 'project:a': 'compact' }, 'notebook:b')).toBe('comfortable');
});
