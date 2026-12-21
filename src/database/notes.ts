import type { SQLiteDatabase } from 'expo-sqlite';
import { NOTE_LIMITS, type Note, type NoteInput, type NotePreview } from '../models/note';
import { escapeSearchQuery, noteBody, validateNote } from '../services/note-service';
import { getDatabase } from './database';
import { serializeWrite } from './write-queue';
import { notifyNotesChanged } from '../services/note-events';
import { mergeNotes } from '../cloud/sync-model';
import { buildSharedStyle } from '../cloud/shared-style';
import { canvasPreview, emptyCanvas, normalizeCanvas, parseCanvasDoc, safeCanvasDoc, serializeCanvas } from '../services/canvas-doc';

async function localWrite<T>(work: (db: SQLiteDatabase) => Promise<T>): Promise<T> {
  const value = await serializeWrite(async () => work(await getDatabase()));
  notifyNotesChanged();
  return value;
}

interface NoteRow {
  uuid: string;
  title: string;
  body: string;
  pinned: number;
  archived: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  kind: Note['kind'];
  items_json: string;
  background: string;
  label_id: string | null;
  trashed_at: string | null;
  format_json: string;
  workspace?: 'personal' | 'work';
  project_phase_id?: string | null;
  project_default?: number;
  notebook_section_id?: string | null;
}

function rowToNote(row: NoteRow & { canvas_json?: string }): Note {
  const canvas = safeCanvasDoc((row as { canvas_json?: string }).canvas_json ?? '');
  return {
    uuid: row.uuid, title: row.title, body: row.body,
    pinned: row.pinned === 1, archived: row.archived === 1,
    createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at,
    kind: row.kind, items: JSON.parse(row.items_json || '[]') as Note['items'], background: row.background,
    labelId: row.label_id, trashedAt: row.trashed_at, formats: JSON.parse(row.format_json) as Note['formats'],
    workspace: (row as { workspace?: string }).workspace as Note['workspace'] ?? 'personal',
    projectPhaseId: (row as { project_phase_id?: string | null }).project_phase_id ?? null,
    projectDefault: ((row as { project_default?: number }).project_default ?? 0) === 1,
    notebookSectionId: (row as { notebook_section_id?: string | null }).notebook_section_id ?? null,
    ...(row.kind === 'canvas' ? { canvas } : {}),
  };
}

export async function getNote(uuid: string, db?: SQLiteDatabase): Promise<Note | null> {
  if (!db) return serializeWrite(async () => getNote(uuid, await getDatabase()));
  const database = db ?? (await getDatabase());
  const row = await database.getFirstAsync<NoteRow>(
    'SELECT * FROM notes WHERE uuid = ? AND deleted_at IS NULL AND trashed_at IS NULL', uuid,
  );
  return row ? rowToNote(row) : null;
}

export type NoteFilter = boolean | 'trash' | { labelId: string } | { workspace: 'personal' | 'work' } | { projectPhaseId: string } | { notebookSectionId: string };

export async function getNotes(
  archived: NoteFilter, search: string, offset = 0, db?: SQLiteDatabase,
): Promise<NotePreview[]> {
  if (!db) return serializeWrite(async () => getNotes(archived, search, offset, await getDatabase()));
  const database = db ?? (await getDatabase());
  const pattern = `%${escapeSearchQuery(search)}%`;
  let filter = '';
  const args: (string | number)[] = [];
  if (archived === 'trash') {
    filter = 'trashed_at IS NOT NULL';
    await purgeExpiredTrash(new Date(), database);
  } else if (typeof archived === 'object' && 'labelId' in archived) {
    filter = 'trashed_at IS NULL AND project_phase_id IS NULL AND notebook_section_id IS NULL AND label_id = ?';
    args.push(archived.labelId);
  } else if (typeof archived === 'object' && 'workspace' in archived) {
    filter = 'trashed_at IS NULL AND archived = 0 AND project_phase_id IS NULL AND notebook_section_id IS NULL AND workspace = ?';
    args.push(archived.workspace);
  } else if (typeof archived === 'object' && 'projectPhaseId' in archived) {
    filter = 'trashed_at IS NULL AND project_phase_id = ?';
    args.push(archived.projectPhaseId);
  } else if (typeof archived === 'object' && 'notebookSectionId' in archived) {
    filter = 'trashed_at IS NULL AND notebook_section_id = ?';
    args.push(archived.notebookSectionId);
  } else {
    filter = 'trashed_at IS NULL AND archived = ? AND project_phase_id IS NULL AND notebook_section_id IS NULL';
    args.push(archived ? 1 : 0);
  }
  const rows = await database.getAllAsync<NoteRow & { canvas_json?: string }>(
    `SELECT uuid, title, substr(body, 1, ?) AS body, pinned, archived,
      created_at, updated_at, deleted_at, kind, items_json, background, label_id, trashed_at,
      (SELECT json_group_object(key, value) FROM json_each(notes.format_json)
        WHERE key IN ('title', 'body') OR (key GLOB 'paragraph:[0-9]*' AND CAST(substr(key, 11) AS INTEGER) < ?)) AS format_json,
      workspace, project_phase_id, project_default, notebook_section_id, canvas_json FROM notes
      WHERE deleted_at IS NULL AND ${filter}
      AND (title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\')
      ORDER BY pinned DESC, position ASC, updated_at DESC, uuid ASC LIMIT ? OFFSET ?`,
    NOTE_LIMITS.preview, NOTE_LIMITS.preview, ...args, pattern, pattern, NOTE_LIMITS.page, offset,
  );
  return rows.map((row) => {
    const { body, ...note } = rowToNote(row);
    const preview = note.kind === 'checklist'
      ? note.items.slice(0, NOTE_LIMITS.preview).map((item) => `${item.indented ? '  ' : ''}${item.done ? '☑' : '☐'} ${item.text}`).join('\n').slice(0, NOTE_LIMITS.preview)
      : note.kind === 'canvas' ? canvasPreview(note.canvas ?? emptyCanvas()) : body;
    return { ...note, preview };
  });
}

export async function createNote(input: NoteInput, db?: SQLiteDatabase): Promise<string> {
  if (!db) return localWrite((database) => createNote(input, database));
  const problem = validateNote(input);
  if (problem) throw new Error(problem);
  const database = db ?? (await getDatabase());
  const now = new Date().toISOString();
  // SQLite generates a random UUID v4 locally, with no native crypto dependency.
  const canvas = input.kind === 'canvas' ? serializeCanvas(normalizeCanvas(input)) : '';
  const row = await database.getFirstAsync<{ uuid: string }>(
    `INSERT INTO notes (uuid, title, body, created_at, updated_at, kind, items_json, background, label_id, format_json, position, workspace, project_phase_id, project_default, notebook_section_id, canvas_json)
      VALUES (
        lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
        substr(lower(hex(randomblob(2))), 2) || '-' ||
        substr('89ab', (abs(random()) & 3) + 1, 1) || substr(lower(hex(randomblob(2))), 2) ||
         '-' || lower(hex(randomblob(6))), ?, ?, ?, ?, ?, ?, ?, ?, ?,
        (SELECT COALESCE(MIN(position), 0) - 1 FROM notes), ?, ?, ?, ?, ?
      ) RETURNING uuid`, input.title, noteBody(input), now, now, input.kind ?? 'text',
     JSON.stringify(input.items ?? []), input.background ?? 'default', input.labelId ?? null, JSON.stringify(input.formats ?? {}),
     input.workspace ?? 'personal', input.projectPhaseId ?? null, input.projectDefault ? 1 : 0, input.notebookSectionId ?? null, canvas,
  );
  if (!row) throw new Error('The note could not be saved.');
  return row.uuid;
}

export async function updateNote(uuid: string, input: NoteInput, db?: SQLiteDatabase): Promise<void> {
  if (!db) return localWrite((database) => updateNote(uuid, input, database));
  const problem = validateNote(input, true);
  if (problem) throw new Error(problem);
  const database = db ?? (await getDatabase());
  const sharing = await database.getFirstAsync<{ shared_style_sync: number }>('SELECT shared_style_sync FROM notes WHERE uuid = ?', uuid);
  if (sharing?.shared_style_sync) buildSharedStyle(input);
  const canvas = input.kind === 'canvas' ? serializeCanvas(normalizeCanvas(input)) : '';
  const result = await database.runAsync(
    `UPDATE notes SET title = ?, body = ?, updated_at = ?, kind = ?, items_json = ?, background = ?, label_id = ?, format_json = ?, workspace = COALESCE(?, workspace), canvas_json = ?
      WHERE uuid = ? AND deleted_at IS NULL AND trashed_at IS NULL`,
    input.title, noteBody(input), new Date().toISOString(), input.kind ?? 'text',
    JSON.stringify(input.items ?? []), input.background ?? 'default', input.labelId ?? null, JSON.stringify(input.formats ?? {}),
    input.workspace ?? null, canvas, uuid,
  );
  if (result.changes !== 1) throw new Error('The note no longer exists.');
}

export async function publishSharedStyle(uuid: string): Promise<void> {
  return localWrite(async (db) => {
    const note = await getNote(uuid, db);
    if (!note) throw new Error('Save the note before sharing.');
    buildSharedStyle(note);
    await db.runAsync('UPDATE notes SET shared_style_sync = 1 WHERE uuid = ? AND shared_style_sync = 0', uuid);
  });
}

/** Save one revision and return the snapshot the editor can use for its next three-way merge. */
export async function saveNoteDraft(input: NoteInput, base: Note | null): Promise<Note> {
  const problem = validateNote(input, base !== null);
  if (problem) throw new Error(problem);
  return localWrite(async (db) => {
    let saved!: Note;
    await db.withTransactionAsync(async () => {
      let id: string;
      if (!base) {
        id = await createNote(input, db);
      } else {
        id = base.uuid;
        const current = await getNote(id, db);
        const merged = current && mergeNotes({ ...base, position: 0 },
          { ...base, ...input, body: noteBody(input), position: 0 }, { ...current, position: 0 });
          if (merged) await updateNote(id, { ...merged.note, labelId: input.labelId }, db);
        if (!merged || merged.conflict) {
          id = await createNote({ ...input, title: `${input.title.slice(0, 174)} (conflict copy)` }, db);
        }
      }
      const row = await getNote(id, db);
      if (!row) throw new Error('Could not read the saved note.');
      saved = row;
    });
    // Keep the *editor's* field values as the baseline. Unseen remote changes
    // must not be interpreted as local edits on the next autosave.
    const kind = input.kind ?? 'text';
    return { ...saved, title: input.title, body: noteBody(input), kind,
      background: input.background ?? 'default', items: input.items ?? [], formats: input.formats ?? {},
      workspace: input.workspace ?? saved.workspace ?? 'personal', projectPhaseId: input.projectPhaseId ?? saved.projectPhaseId ?? null,
      projectDefault: input.projectDefault ?? saved.projectDefault ?? false,
      notebookSectionId: input.notebookSectionId ?? saved.notebookSectionId ?? null,
      ...(kind === 'canvas' ? { canvas: normalizeCanvas(input) } : { canvas: undefined }) };
  });
}

export async function moveNote(uuid: string, target: string, after: boolean, db?: SQLiteDatabase): Promise<void> {
  if (!db) return localWrite((database) => moveNote(uuid, target, after, database));
  const database = db ?? await getDatabase();
  const comparison = after ? '>' : '<';
  const direction = after ? 'ASC' : 'DESC';
  const gap = await database.getFirstAsync<{ anchor: number; boundary: number }>(
    `WITH target AS (SELECT position, pinned, archived FROM notes WHERE uuid = ? AND deleted_at IS NULL)
     SELECT position AS anchor, COALESCE((
       SELECT position FROM notes WHERE uuid <> ? AND deleted_at IS NULL
       AND (pinned, archived) = (SELECT pinned, archived FROM target)
       AND position ${comparison} (SELECT position FROM target)
       ORDER BY position ${direction} LIMIT 1
     ), position + ?) AS boundary FROM target
     WHERE EXISTS (SELECT 1 FROM notes WHERE uuid = ? AND deleted_at IS NULL
       AND (pinned, archived) = (target.pinned, target.archived)) AND ? <> ?`,
    target, uuid, after ? 2 : -2, uuid, uuid, target,
  );
  if (!gap) throw new Error('Could not move note.');
  const position = gap.anchor + (gap.boundary - gap.anchor) / 2;
  if (Number.isFinite(position) && position !== gap.anchor && position !== gap.boundary) {
    // Normal reorders write one row and queue one delta, not the entire notebook.
    await database.runAsync('UPDATE notes SET position = ? WHERE uuid = ?', position, uuid);
    return;
  }
  // Extremely dense floating-point positions are normalized only when needed.
  // One atomic statement: no partially persisted reorder, even if the process stops.
  const result = await database.runAsync(
    `WITH ranked AS MATERIALIZED (
      SELECT uuid, row_number() OVER (ORDER BY position, updated_at DESC, uuid) AS rank
      FROM notes WHERE deleted_at IS NULL AND
        (pinned, archived) = (SELECT pinned, archived FROM notes WHERE uuid = ?)
    )
    UPDATE notes SET position = CASE WHEN uuid = ?
      THEN (SELECT rank FROM ranked WHERE uuid = ?) + ?
      ELSE (SELECT rank FROM ranked WHERE ranked.uuid = notes.uuid) END
    WHERE uuid IN (SELECT uuid FROM ranked)
      AND EXISTS (SELECT 1 FROM ranked WHERE uuid = ?)
      AND EXISTS (SELECT 1 FROM ranked WHERE uuid = ?)`,
    uuid, uuid, target, after ? 0.5 : -0.5, target, uuid,
  );
  if (result.changes < 1) throw new Error('Could not move note.');
}

export async function deleteNote(uuid: string, db?: SQLiteDatabase): Promise<void> {
  if (!db) return localWrite((database) => deleteNote(uuid, database));
  const database = db ?? await getDatabase();
  const now = new Date().toISOString();
  const result = await database.runAsync('UPDATE notes SET deleted_at = ?, updated_at = ? WHERE uuid = ? AND deleted_at IS NULL',
    now, now, uuid);
  if (result.changes !== 1) throw new Error('The note no longer exists.');
}

export async function setNoteTrashed(uuid: string, trashed: boolean, db?: SQLiteDatabase): Promise<void> {
  if (!db) return localWrite((database) => setNoteTrashed(uuid, trashed, database));
  const now = new Date().toISOString();
  const result = await db.runAsync('UPDATE notes SET trashed_at = ?, updated_at = ? WHERE uuid = ? AND deleted_at IS NULL',
    trashed ? now : null, now, uuid);
  if (result.changes !== 1) throw new Error('The note no longer exists.');
}

export async function setNoteWorkspace(uuid: string, workspace: 'personal' | 'work', db?: SQLiteDatabase): Promise<void> {
  if (!db) return localWrite((database) => setNoteWorkspace(uuid, workspace, database));
  const result = await db.runAsync('UPDATE notes SET workspace = ?, updated_at = ? WHERE uuid = ? AND deleted_at IS NULL AND trashed_at IS NULL',
    workspace, new Date().toISOString(), uuid);
  if (result.changes !== 1) throw new Error('The note no longer exists.');
}

export async function moveNoteToPhase(uuid: string, projectPhaseId: string, db?: SQLiteDatabase): Promise<void> {
  if (!db) return localWrite((database) => moveNoteToPhase(uuid, projectPhaseId, database));
  const note = await db.getFirstAsync<{ uuid: string }>('SELECT uuid FROM notes WHERE uuid = ? AND deleted_at IS NULL AND trashed_at IS NULL', uuid);
  if (!note) throw new Error('The note no longer exists.');
  const phase = await db.getFirstAsync<{ id: string }>('SELECT id FROM project_phases WHERE id = ? AND deleted_at IS NULL', projectPhaseId);
  if (!phase) throw new Error('That project phase no longer exists.');
  await db.runAsync(
    'UPDATE notes SET project_phase_id = ?, notebook_section_id = NULL, workspace = "work", updated_at = ? WHERE uuid = ? AND deleted_at IS NULL AND trashed_at IS NULL',
    projectPhaseId, new Date().toISOString(), uuid,
  );
}

export async function moveNoteToSection(uuid: string, notebookSectionId: string, db?: SQLiteDatabase): Promise<void> {
  if (!db) return localWrite((database) => moveNoteToSection(uuid, notebookSectionId, database));
  const note = await db.getFirstAsync<{ uuid: string }>('SELECT uuid FROM notes WHERE uuid = ? AND deleted_at IS NULL AND trashed_at IS NULL', uuid);
  if (!note) throw new Error('The note no longer exists.');
  const section = await db.getFirstAsync<{ id: string }>('SELECT id FROM notebook_sections WHERE id = ? AND deleted_at IS NULL', notebookSectionId);
  if (!section) throw new Error('That notebook section no longer exists.');
  await db.runAsync(
    'UPDATE notes SET notebook_section_id = ?, project_phase_id = NULL, project_default = 0, updated_at = ? WHERE uuid = ? AND deleted_at IS NULL AND trashed_at IS NULL',
    notebookSectionId, new Date().toISOString(), uuid,
  );
}

export async function moveNoteToMain(uuid: string, workspace: 'personal' | 'work', db?: SQLiteDatabase): Promise<void> {
  if (!db) return localWrite((database) => moveNoteToMain(uuid, workspace, database));
  const note = await db.getFirstAsync<{ uuid: string }>('SELECT uuid FROM notes WHERE uuid = ? AND deleted_at IS NULL AND trashed_at IS NULL', uuid);
  if (!note) throw new Error('The note no longer exists.');
  await db.runAsync(
    'UPDATE notes SET project_phase_id = NULL, project_default = 0, notebook_section_id = NULL, workspace = ?, updated_at = ? WHERE uuid = ? AND deleted_at IS NULL AND trashed_at IS NULL',
    workspace, new Date().toISOString(), uuid,
  );
}

const eraseTrash = `UPDATE notes SET title = '', body = '', items_json = '[]', background = 'default',
  label_id = NULL, format_json = '{}', canvas_json = '', trashed_at = NULL, updated_at = ?, deleted_at = ?
  WHERE deleted_at IS NULL AND trashed_at IS NOT NULL`;

export async function eraseTrashedNote(uuid: string, db?: SQLiteDatabase): Promise<void> {
  if (!db) return localWrite((database) => eraseTrashedNote(uuid, database));
  const now = new Date().toISOString();
  await db.runAsync(`${eraseTrash} AND uuid = ?`, now, now, uuid);
}

export async function purgeExpiredTrash(now = new Date(), db?: SQLiteDatabase): Promise<void> {
  if (!db) return localWrite((database) => purgeExpiredTrash(now, database));
  const cutoff = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  await db.runAsync(`${eraseTrash} AND trashed_at <= ?`, now.toISOString(), now.toISOString(), cutoff);
}

export async function setNoteFlag(
  uuid: string, flag: 'pinned' | 'archived', value: boolean, db?: SQLiteDatabase,
): Promise<void> {
  if (!db) return localWrite((database) => setNoteFlag(uuid, flag, value, database));
  const database = db ?? (await getDatabase());
  const column = flag === 'pinned' ? 'pinned' : 'archived';
  const result = await database.runAsync(
    `UPDATE notes SET ${column} = ?, updated_at = ? WHERE uuid = ? AND deleted_at IS NULL`,
    value ? 1 : 0, new Date().toISOString(), uuid,
  );
  if (result.changes !== 1) throw new Error('The note no longer exists.');
}

function uniqueIds(uuids: string[]): string[] {
  return [...new Set(uuids.filter(Boolean))];
}

export async function setNotesFlag(
  uuids: string[], flag: 'pinned' | 'archived', value: boolean, db?: SQLiteDatabase,
): Promise<void> {
  const ids = uniqueIds(uuids);
  if (ids.length === 0) return;
  if (!db) return localWrite((database) => setNotesFlag(ids, flag, value, database));
  const column = flag === 'pinned' ? 'pinned' : 'archived';
  const placeholders = ids.map(() => '?').join(', ');
  const result = await db.runAsync(
    `UPDATE notes SET ${column} = ?, updated_at = ? WHERE deleted_at IS NULL AND uuid IN (${placeholders})`,
    value ? 1 : 0, new Date().toISOString(), ...ids,
  );
  if (result.changes < 1) throw new Error('The notes no longer exist.');
}

export async function setNotesTrashed(uuids: string[], trashed: boolean, db?: SQLiteDatabase): Promise<void> {
  const ids = uniqueIds(uuids);
  if (ids.length === 0) return;
  if (!db) return localWrite((database) => setNotesTrashed(ids, trashed, database));
  const now = new Date().toISOString();
  const placeholders = ids.map(() => '?').join(', ');
  const result = await db.runAsync(
    `UPDATE notes SET trashed_at = ?, updated_at = ? WHERE deleted_at IS NULL AND uuid IN (${placeholders})`,
    trashed ? now : null, now, ...ids,
  );
  if (result.changes < 1) throw new Error('The notes no longer exist.');
}

export async function eraseTrashedNotes(uuids: string[], db?: SQLiteDatabase): Promise<void> {
  const ids = uniqueIds(uuids);
  if (ids.length === 0) return;
  if (!db) return localWrite((database) => eraseTrashedNotes(ids, database));
  const now = new Date().toISOString();
  const placeholders = ids.map(() => '?').join(', ');
  await db.runAsync(`${eraseTrash} AND uuid IN (${placeholders})`, now, now, ...ids);
}
