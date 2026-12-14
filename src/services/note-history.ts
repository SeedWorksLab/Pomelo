import type { NoteInput } from '../models/note';

export type EditorDraft = Required<NoteInput>;

interface Entry {
  input: EditorDraft;
  key: string;
  at: number;
}

/** Editor-local undo stack. Consecutive edits to the same field can form one step. */
export class NoteHistory {
  private past: Entry[] = [];
  private future: Entry[] = [];

  constructor(private readonly now: () => number = Date.now,
    private readonly groupMs = 600, private readonly limit = 100) {}

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  record(input: EditorDraft, key: string, group = false) {
    const at = this.now();
    const last = this.past[this.past.length - 1];
    if (group && last && last.key === key && at - last.at <= this.groupMs) {
      last.at = at;
    } else {
      this.past.push({ input, key, at });
      if (this.past.length > this.limit) this.past.shift();
    }
    this.future = [];
  }

  undo(current: EditorDraft): EditorDraft | null {
    const entry = this.past.pop();
    if (!entry) return null;
    this.future.push({ input: current, key: entry.key, at: entry.at });
    return entry.input;
  }

  redo(current: EditorDraft): EditorDraft | null {
    const entry = this.future.pop();
    if (!entry) return null;
    this.past.push({ input: current, key: entry.key, at: entry.at });
    if (this.past.length > this.limit) this.past.shift();
    return entry.input;
  }

  reset() {
    this.past = [];
    this.future = [];
  }
}
