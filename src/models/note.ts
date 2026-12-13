export type Workspace = 'personal' | 'work';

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
  labelId?: string | null;
  trashedAt?: string | null;
  formats?: NoteFormats;
  workspace?: Workspace;
  projectPhaseId?: string | null;
  projectDefault?: boolean;
}

export interface NoteInput {
  title: string;
  body: string;
  kind?: 'text' | 'checklist';
  items?: ChecklistItem[];
  background?: string;
  labelId?: string | null;
  formats?: NoteFormats;
  workspace?: Workspace;
  projectPhaseId?: string | null;
  projectDefault?: boolean;
}

export interface Label { id: string; name: string; color: string }
export interface TextFormat { heading?: 1 | 2; bold?: boolean; italic?: boolean; underline?: boolean; color?: string }
export type NoteFormats = Record<string, TextFormat>;
export interface ChecklistItem { id: string; text: string; done: boolean; indented?: boolean }

export interface NotePreview extends Omit<Note, 'body'> {
  preview: string;
}

export const NOTE_LIMITS = { title: 200, body: 100_000, preview: 280, page: 40 } as const;
