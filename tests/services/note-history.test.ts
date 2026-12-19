import { NoteHistory, type EditorDraft } from '../../src/services/note-history';

function draft(title: string): EditorDraft {
  return {
    title, body: '', kind: 'text', items: [], background: 'default', labelId: null,
    formats: {}, workspace: 'personal', projectPhaseId: null, projectDefault: false, notebookSectionId: null,
    canvas: { version: 1, strokes: [], texts: [] },
  };
}

describe('note edit history', () => {
  it('starts with no undo or redo', () => {
    const history = new NoteHistory();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.undo(draft('A'))).toBeNull();
  });

  it('groups consecutive typing in the same field', () => {
    let time = 0;
    const history = new NoteHistory(() => time);
    const empty = draft('');
    history.record(empty, 'title', true);
    time = 400;
    history.record(draft('H'), 'title', true);
    expect(history.canUndo).toBe(true);
    expect(history.undo(draft('Hello'))).toBe(empty);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(true);
  });

  it('separates a different action and clears redo on a new edit', () => {
    const history = new NoteHistory(() => 0);
    const empty = draft('');
    history.record(empty, 'title');
    history.record(draft('A'), 'check:1');
    expect(history.undo(draft('B'))).toEqual(draft('A'));
    expect(history.redo(draft('A'))).toEqual(draft('B'));
    history.record(draft('C'), 'title');
    expect(history.canRedo).toBe(false);
  });

  it('does not group a later burst beyond the window', () => {
    let time = 0;
    const history = new NoteHistory(() => time, 600);
    history.record(draft(''), 'title', true);
    time = 700;
    history.record(draft('A'), 'title', true);
    expect(history.undo(draft('AB'))).toEqual(draft('A'));
    expect(history.canUndo).toBe(true);
  });

  it('bounds the number of remembered steps', () => {
    const history = new NoteHistory(() => 0, 600, 2);
    history.record(draft('0'), 'edit');
    history.record(draft('1'), 'edit');
    history.record(draft('2'), 'edit');
    expect(history.undo(draft('3'))).toEqual(draft('2'));
    expect(history.undo(draft('2'))).toEqual(draft('1'));
    expect(history.canUndo).toBe(false);
  });

  it('clears history when a remote revision replaces the draft', () => {
    const history = new NoteHistory();
    history.record(draft(''), 'title');
    history.reset();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
  });
});
