import { NoteAutosave } from '../../src/services/note-autosave';
import type { Note, NoteInput } from '../../src/models/note';

const row: Note = { uuid: 'first', title: 'Title', body: '', items: [], kind: 'text', background: 'default',
  pinned: false, archived: false, deletedAt: null, createdAt: '', updatedAt: '' };
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('coalesces typing and drains the latest revision on close, even during the first insert', async () => {
  let inserted!: (note: Note) => void;
  const write = jest.fn(async (_input: NoteInput, _base: Note | null) => row)
    .mockImplementationOnce(() => new Promise<Note>((resolve) => { inserted = resolve; }));
  const session = new NoteAutosave(null, write, jest.fn());
  session.edit({ ...row, title: 'T' });
  session.edit(row);
  jest.advanceTimersByTime(400);
  expect(write).toHaveBeenCalledTimes(1);
  expect(write).toHaveBeenCalledWith(row, null);
  const latest = { ...row, body: 'still typing' };
  session.edit(latest);
  const leaving = session.flush();
  inserted(row);
  expect(await leaving).toBe(true);
  expect(write).toHaveBeenLastCalledWith(latest, row);
  expect(write).toHaveBeenCalledTimes(2);
  expect(session.busy).toBe(false);
});

it('ignores a blank new checklist but saves an intentionally cleared existing note', async () => {
  const write = jest.fn(async () => row);
  const blank = { title: '', body: '', kind: 'checklist' as const, items: [{ id: 'one', text: '', done: false }] };
  const fresh = new NoteAutosave(null, write, jest.fn());
  fresh.edit(blank);
  expect(await fresh.flush()).toBe(true);
  expect(write).not.toHaveBeenCalled();
  const existing = new NoteAutosave(row, write, jest.fn());
  existing.edit({ title: '', body: '' });
  expect(await existing.flush()).toBe(true);
  expect(write).toHaveBeenCalledWith({ title: '', body: '' }, row);
});

it('retains the unsaved revision and retries it on the next flush', async () => {
  const write = jest.fn(async () => row).mockRejectedValueOnce(new Error('disk busy'));
  const report = jest.fn();
  const session = new NoteAutosave(null, write, report);
  session.edit(row);
  expect(await session.flush()).toBe(false);
  expect(report).toHaveBeenLastCalledWith('error', expect.any(String));
  expect(session.busy).toBe(true);
  expect(await session.flush()).toBe(true);
  expect(report).toHaveBeenLastCalledWith('saved');
});
