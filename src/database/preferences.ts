import { getDatabase } from './database';
import type { SQLiteDatabase } from 'expo-sqlite';
import { serializeWrite } from './write-queue';
import type { NoteDisplayMode, NoteDisplayModes, NoteViewKey, Workspace } from '../models/note';
import { isNoteDisplayMode, isNoteViewKey } from '../services/note-display';
import { colorSchemeIds, type ColorSchemeId } from '../theme/tokens/colors';

const DISPLAY_MODES_KEY = 'note-display-modes';
const MAX_DISPLAY_MODE_VIEWS = 200;

export interface Preferences {
  mode: 'system' | 'light' | 'dark';
  cutoff: number;
  defaultWorkspace: Workspace;
  scheme: ColorSchemeId;
}
export const defaultPreferences: Preferences = {
  mode: 'system', cutoff: 5, defaultWorkspace: 'personal', scheme: 'pomelo',
};

function isScheme(value: unknown): value is ColorSchemeId {
  return typeof value === 'string' && (colorSchemeIds as readonly string[]).includes(value);
}

export async function loadPreferences(db?: SQLiteDatabase): Promise<Preferences> {
  if (!db) return serializeWrite(async () => loadPreferences(await getDatabase()));
  const database = db ?? await getDatabase();
  const row = await database.getFirstAsync<{ value: string }>('SELECT value FROM preferences WHERE key = ?', 'appearance');
  if (!row) return defaultPreferences;
  const value = JSON.parse(row.value) as Partial<Preferences>;
  return {
    mode: value.mode === 'light' || value.mode === 'dark' ? value.mode : 'system',
    cutoff: typeof value.cutoff === 'number' && Number.isInteger(value.cutoff) && value.cutoff >= 1 && value.cutoff <= 32
      ? value.cutoff
      : 5,
    defaultWorkspace: value.defaultWorkspace === 'work' ? 'work' : 'personal',
    scheme: isScheme(value.scheme) ? value.scheme : 'pomelo',
  };
}

export async function savePreferences(value: Preferences, db?: SQLiteDatabase): Promise<void> {
  if (!db) return serializeWrite(async () => savePreferences(value, await getDatabase()));
  if (!['system', 'light', 'dark'].includes(value.mode) || !Number.isInteger(value.cutoff) || value.cutoff < 1 || value.cutoff > 32
    || !['personal', 'work'].includes(value.defaultWorkspace) || !isScheme(value.scheme)) {
    throw new Error('Invalid appearance settings.');
  }
  const database = db ?? await getDatabase();
  await database.runAsync('INSERT INTO preferences(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    'appearance', JSON.stringify(value));
}

export async function loadNoteDisplayModes(db?: SQLiteDatabase): Promise<NoteDisplayModes> {
  if (!db) return serializeWrite(async () => loadNoteDisplayModes(await getDatabase()));
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM preferences WHERE key = ?', DISPLAY_MODES_KEY);
  if (!row) return {};
  const parsed: unknown = JSON.parse(row.value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const modes: NoteDisplayModes = {};
  for (const [key, mode] of Object.entries(parsed)) {
    if (!isNoteViewKey(key) || !isNoteDisplayMode(mode)) continue;
    modes[key] = mode;
    if (Object.keys(modes).length >= MAX_DISPLAY_MODE_VIEWS) break;
  }
  return modes;
}

export async function saveNoteDisplayMode(
  viewKey: NoteViewKey, mode: NoteDisplayMode, db?: SQLiteDatabase,
): Promise<void> {
  if (!isNoteViewKey(viewKey) || !isNoteDisplayMode(mode)) throw new Error('Invalid note display setting.');
  const write = async (database: SQLiteDatabase) => {
    const modes = await loadNoteDisplayModes(database);
    modes[viewKey] = mode;
    await database.runAsync('INSERT INTO preferences(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      DISPLAY_MODES_KEY, JSON.stringify(modes));
  };
  if (db) return write(db);
  return serializeWrite(async () => write(await getDatabase()));
}
