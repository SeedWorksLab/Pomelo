import type { Note, NoteInput } from '../models/note';
import { hasNoteContent, validateNote } from './note-service';

type Writer = (draft: NoteInput, base: Note | null) => Promise<Note>;
export type SaveStatus = 'idle' | 'pending' | 'saved' | 'error';

/** One editor, one serialized stream of revisions, including the first insert. */
export class NoteAutosave {
  private pending: NoteInput | null = null;
  private running: Promise<boolean> | null = null;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private base: Note | null, private write: Writer,
    private report: (status: SaveStatus, error?: string) => void) {}

  get uuid() { return this.base?.uuid; }
  get busy() { return !!this.pending || !!this.running; }
  replaceBase(note: Note) {
    if (this.busy) return false;
    this.base = note;
    return true;
  }
  discardPending() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pending = null;
  }

  edit(draft: NoteInput) {
    this.pending = draft;
    this.report('pending');
    // Bound the delay even when typing continuously.
    this.timer ??= setTimeout(() => { void this.flush(); }, 400);
  }

  flush(): Promise<boolean> {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.pending && !this.running) return Promise.resolve(true);
    return this.running ??= this.drain().finally(() => { this.running = null; });
  }

  private async drain() {
    while (this.pending) {
      const draft = this.pending;
      this.pending = null;
      if (!this.base && !hasNoteContent(draft)) continue;
      const problem = validateNote(draft, !!this.base);
      try {
        if (problem) throw new Error(problem);
        this.base = await this.write(draft, this.base);
      } catch (error) {
        this.pending ??= draft;
        const message = problem
          ?? (error instanceof Error && error.message ? error.message : null)
          ?? 'Could not save locally. Your edits are still here. Try again.';
        this.report('error', message);
        return false;
      }
    }
    this.report(this.base ? 'saved' : 'idle');
    return true;
  }
}
