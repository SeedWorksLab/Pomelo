import type { SQLiteDatabase } from 'expo-sqlite';
import { NOTE_LIMITS, type Note, type NoteInput, type NotePreview } from '../models/note';
import { escapeSearchQuery, validateNote } from '../services/note-service';
import { getDatabase } from './database';

interface NoteRow {
  uuid: string;
  title: string;
  body: string;
  pinned: number;
  archived: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function rowToNote(row: NoteRow): Note {
  return {
    uuid: row.uuid, title: row.title, body: row.body,
    pinned: row.pinned === 1, archived: row.archived === 1,
    createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at,
  };
}

export async function getNote(uuid: string, db?: SQLiteDatabase): Promise<Note | null> {
  const database = db ?? (await getDatabase());
  const row = await database.getFirstAsync<NoteRow>(
    'SELECT * FROM notes WHERE uuid = ? AND deleted_at IS NULL', uuid,
  );
  return row ? rowToNote(row) : null;
}

export async function getNotes(
  archived: boolean, search: string, offset = 0, db?: SQLiteDatabase,
): Promise<NotePreview[]> {
  const database = db ?? (await getDatabase());
  const pattern = `%${escapeSearchQuery(search)}%`;
  const rows = await database.getAllAsync<NoteRow>(
    `SELECT uuid, title, substr(body, 1, ?) AS body, pinned, archived,
      created_at, updated_at, deleted_at FROM notes
      WHERE deleted_at IS NULL AND archived = ?
      AND (title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\')
      ORDER BY pinned DESC, updated_at DESC, uuid ASC LIMIT ? OFFSET ?`,
    NOTE_LIMITS.preview, archived ? 1 : 0, pattern, pattern, NOTE_LIMITS.page, offset,
  );
  return rows.map((row) => {
    const { body, ...note } = rowToNote(row);
    return { ...note, preview: body };
  });
}

export async function createNote(input: NoteInput, db?: SQLiteDatabase): Promise<string> {
  const problem = validateNote(input);
  if (problem) throw new Error(problem);
  const database = db ?? (await getDatabase());
  const now = new Date().toISOString();
  // SQLite generates a random UUID v4 locally, with no native crypto dependency.
  const row = await database.getFirstAsync<{ uuid: string }>(
    `INSERT INTO notes (uuid, title, body, created_at, updated_at)
      VALUES (
        lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
        substr(lower(hex(randomblob(2))), 2) || '-' ||
        substr('89ab', (random() & 3) + 1, 1) || substr(lower(hex(randomblob(2))), 2) ||
        '-' || lower(hex(randomblob(6))), ?, ?, ?, ?
      ) RETURNING uuid`, input.title, input.body, now, now,
  );
  if (!row) throw new Error('The note could not be saved.');
  return row.uuid;
}

export async function updateNote(uuid: string, input: NoteInput, db?: SQLiteDatabase): Promise<void> {
  const problem = validateNote(input);
  if (problem) throw new Error(problem);
  const database = db ?? (await getDatabase());
  const result = await database.runAsync(
    'UPDATE notes SET title = ?, body = ?, updated_at = ? WHERE uuid = ? AND deleted_at IS NULL',
    input.title, input.body, new Date().toISOString(), uuid,
  );
  if (result.changes !== 1) throw new Error('The note no longer exists.');
}

export async function setNoteFlag(
  uuid: string, flag: 'pinned' | 'archived', value: boolean, db?: SQLiteDatabase,
): Promise<void> {
  const database = db ?? (await getDatabase());
  const column = flag === 'pinned' ? 'pinned' : 'archived';
  const result = await database.runAsync(
    `UPDATE notes SET ${column} = ?, updated_at = ? WHERE uuid = ? AND deleted_at IS NULL`,
    value ? 1 : 0, new Date().toISOString(), uuid,
  );
  if (result.changes !== 1) throw new Error('The note no longer exists.');
}
