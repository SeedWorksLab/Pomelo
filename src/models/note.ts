export type Workspace = 'personal' | 'work';

export const NOTE_DISPLAY_MODES = ['comfortable', 'compact', 'super-compact'] as const;
export type NoteDisplayMode = (typeof NOTE_DISPLAY_MODES)[number];

export type NoteViewKey = 'notes' | 'archive' | 'trash' | `label:${string}` | `project:${string}` | `notebook:${string}`;
export type NoteDisplayModes = Partial<Record<NoteViewKey, NoteDisplayMode>>;

export interface Note {
  uuid: string;
  title: string;
  body: string;
  pinned: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  kind: 'text' | 'checklist' | 'canvas';
  items: ChecklistItem[];
  background: string;
  labelId?: string | null;
  trashedAt?: string | null;
  formats?: NoteFormats;
  workspace?: Workspace;
  projectPhaseId?: string | null;
  projectDefault?: boolean;
  notebookSectionId?: string | null;
  canvas?: CanvasDoc;
}

export interface NoteInput {
  title: string;
  body: string;
  kind?: 'text' | 'checklist' | 'canvas';
  items?: ChecklistItem[];
  background?: string;
  labelId?: string | null;
  formats?: NoteFormats;
  workspace?: Workspace;
  projectPhaseId?: string | null;
  projectDefault?: boolean;
  notebookSectionId?: string | null;
  canvas?: CanvasDoc;
}

export interface Label { id: string; name: string; color: string }
export interface TextFormat { heading?: 1 | 2; bold?: boolean; italic?: boolean; underline?: boolean; color?: string }
export type NoteFormats = Record<string, TextFormat>;
export interface ChecklistItem { id: string; text: string; done: boolean; indented?: boolean }

export type CanvasTool = 'pen' | 'marker' | 'eraser';
export type CanvasPattern = 'plain' | 'grid-small' | 'grid-medium' | 'grid-large' | 'lined-small' | 'lined-medium' | 'lined-large' | 'dotted-small' | 'dotted-medium' | 'dotted-large';
export type CanvasShapeKind = 'triangle' | 'circle' | 'square' | 'pentagon';
export interface CanvasPoint { x: number; y: number; p: number }
export interface CanvasStroke { id: string; tool: Exclude<CanvasTool, 'eraser'>; color: string; width: number; points: CanvasPoint[] }
export interface CanvasTextBox { id: string; x: number; y: number; width: number; text: string; color: string; fontSize: number }
export interface CanvasShape { id: string; kind: CanvasShapeKind; x: number; y: number; width: number; height: number; color: string; strokeWidth: number }
export interface CanvasDoc { version: 1; strokes: CanvasStroke[]; texts: CanvasTextBox[]; shapes?: CanvasShape[]; pattern?: CanvasPattern }

export interface NotePreview extends Omit<Note, 'body'> {
  preview: string;
  sharedId?: string;
  sharedRole?: 'viewer' | 'editor';
}

export const NOTE_LIMITS = { title: 200, body: 100_000, preview: 280, page: 40, canvasBytes: 400_000, canvasStrokes: 3_000, canvasPoints: 120_000, canvasTexts: 200, canvasShapes: 1_000 } as const;
