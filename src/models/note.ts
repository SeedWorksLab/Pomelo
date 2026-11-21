export interface Note {
  uuid: string;
  title: string;
  body: string;
  pinned: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  kind: 'text' | 'checklist';
  items: ChecklistItem[];
  background: string;
}

export interface NoteInput {
  title: string;
  body: string;
  kind?: 'text' | 'checklist';
  items?: ChecklistItem[];
  background?: string;
}

export interface ChecklistItem { id: string; text: string; done: boolean }

export interface NotePreview extends Omit<Note, 'body'> {
  preview: string;
}

export const NOTE_LIMITS = { title: 200, body: 100_000, preview: 280, page: 40 } as const;
