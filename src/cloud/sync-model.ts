import type { Note } from '../models/note';
import { noteBody } from '../services/note-service';
import type { SharedStyle } from './shared-style';

export interface SyncNote extends Note {
  position: number;
  sharedStyle?: SharedStyle;
  workspace?: 'personal' | 'work';
  projectPhaseId?: string | null;
  projectDefault?: boolean;
}
export interface RemoteNote { revision: number; note: SyncNote }
export interface PendingNote { version: number; baseRevision: number; note: SyncNote }

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Three-way merge. Never use device clocks to decide which user's text survives. */
export function mergeNotes(base: SyncNote | null, local: SyncNote, remote: SyncNote): {
  note: SyncNote; conflict: SyncNote | null;
} {
  if (equal(local, remote)) return { note: remote, conflict: null };
  if (base && equal(local, base)) return { note: remote, conflict: null };
  if (base && equal(remote, base)) return { note: local, conflict: null };
  if (!base) return { note: remote, conflict: local.deletedAt ? null : local };
  if (local.deletedAt && remote.deletedAt) return { note: remote, conflict: null };

  // Delete versus edit: honor the tombstone, but recover the live edit as a copy.
  if (local.deletedAt !== remote.deletedAt && (local.deletedAt || remote.deletedAt)) {
    return {
      note: local.deletedAt ? local : remote,
      conflict: local.deletedAt ? remote : local,
    };
  }
  let conflicted = false;
  const choose = <T,>(before: T, ours: T, theirs: T): T => {
    if (equal(ours, theirs) || equal(ours, before)) return theirs;
    if (equal(theirs, before)) return ours;
    conflicted = true;
    return theirs;
  };
  const note: SyncNote = {
    ...remote,
    title: choose(base.title, local.title, remote.title),
    body: local.kind === 'checklist' && remote.kind === 'checklist' && base.kind === 'checklist'
      ? '' : choose(base.body, local.body, remote.body),
    kind: choose(base.kind, local.kind, remote.kind),
    pinned: choose(base.pinned, local.pinned, remote.pinned),
    archived: choose(base.archived, local.archived, remote.archived),
    trashedAt: choose(base.trashedAt ?? null, local.trashedAt ?? null, remote.trashedAt ?? null),
    background: choose(base.background, local.background, remote.background),
    position: choose(base.position, local.position, remote.position),
    workspace: choose(base.workspace ?? 'personal', local.workspace ?? 'personal', remote.workspace ?? 'personal'),
    projectPhaseId: choose(base.projectPhaseId ?? null, local.projectPhaseId ?? null, remote.projectPhaseId ?? null),
    projectDefault: choose(base.projectDefault ?? false, local.projectDefault ?? false, remote.projectDefault ?? false),
    // Section membership is synced; merge it like any other independent note field.
    ...(base.notebookSectionId !== undefined || local.notebookSectionId !== undefined || remote.notebookSectionId !== undefined
      ? { notebookSectionId: choose(base.notebookSectionId ?? null, local.notebookSectionId ?? null, remote.notebookSectionId ?? null) }
      : {}),
    updatedAt: [local.updatedAt, remote.updatedAt].sort().at(-1)!,
  };
  if (base.formats || local.formats || remote.formats) {
    note.formats = choose(base.formats, local.formats, remote.formats);
  }
  if (base.sharedStyle || local.sharedStyle || remote.sharedStyle) {
    const before = base.sharedStyle, ours = local.sharedStyle, theirs = remote.sharedStyle;
    if (ours && theirs) {
      // Indentation is per item, so unrelated indents must not become conflicts.
      const ids = new Set([...(before?.indentation ?? []), ...ours.indentation, ...theirs.indentation]);
      const indentation = [...ids].filter((id) => choose(before?.indentation.includes(id) ?? false,
        ours.indentation.includes(id), theirs.indentation.includes(id))).sort();
      note.sharedStyle = {
        formats: choose(before?.formats ?? {}, ours.formats, theirs.formats),
        color: choose(before?.color ?? null, ours.color, theirs.color),
        indentation,
      };
    } else {
      const selected = choose(before, ours, theirs);
      if (selected) note.sharedStyle = selected;
      else delete note.sharedStyle;
    }
  }
  if (local.kind === 'checklist' && remote.kind === 'checklist' && base.kind === 'checklist') {
    const before = new Map(base.items.map((item) => [item.id, item]));
    const ours = new Map(local.items.map((item) => [item.id, item]));
    const theirs = new Map(remote.items.map((item) => [item.id, item]));
    const order = equal(base.items.map((i) => i.id), remote.items.map((i) => i.id))
      ? local.items.map((i) => i.id) : remote.items.map((i) => i.id);
    const ids = [...order, ...[...new Set([...ours.keys(), ...theirs.keys()])].filter((id) => !order.includes(id)).sort()];
    note.items = ids.flatMap((id) => {
      const b = before.get(id), l = ours.get(id), r = theirs.get(id);
      if (!b) {
        const item = choose(undefined, l, r);
        // An independent insertion exists on only one side.
        return item ? [item] : l ? [l] : r ? [r] : [];
      }
      if (!l || !r) {
        const survivor = l ?? r;
        if (!survivor || equal(survivor, b)) return [];
        conflicted = true; // Removal versus edit: retain the edited item.
        return [survivor];
      }
       const indented = choose(b.indented, l.indented, r.indented);
       return [{ id, text: choose(b.text, l.text, r.text), done: choose(b.done, l.done, r.done),
         ...(indented === undefined ? {} : { indented }) }];
    });
    // Checklist body is derived, not another independently conflicting field.
    note.body = noteBody(note);
    if (note.items.length > 500 || note.body.length > 100_000) {
      return { note: remote, conflict: local };
    }
  } else {
    note.items = choose(base.items, local.items, remote.items);
  }
  if (local.kind === 'canvas' || remote.kind === 'canvas' || base.kind === 'canvas') {
    const canvas = choose(base.canvas, local.canvas, remote.canvas);
    if (canvas) note.canvas = canvas;
    else delete (note as { canvas?: unknown }).canvas;
  }
  if (note.sharedStyle) note.sharedStyle = { ...note.sharedStyle,
    indentation: note.sharedStyle.indentation.filter((id) => note.items.some((item) => item.id === id)) };
  if (equal({ ...note, updatedAt: '' }, { ...remote, updatedAt: '' })) note.updatedAt = remote.updatedAt;
  return { note, conflict: conflicted && !local.deletedAt ? local : null };
}
