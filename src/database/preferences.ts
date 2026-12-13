import { getDatabase } from './database';
import type { SQLiteDatabase } from 'expo-sqlite';
import { serializeWrite } from './write-queue';
import type { Workspace } from '../models/note';
import { colorSchemeIds, type ColorSchemeId } from '../theme/tokens/colors';

export interface Preferences {
  mode: 'system' | 'light' | 'dark';
  cutoff: number;
  defaultWorkspace: Workspace;
  scheme: ColorSchemeId;
}
export const defaultPreferences: Preferences = { mode: 'system', cutoff: 5, defaultWorkspace: 'personal', scheme: 'pomelo' };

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
    cutoff: value.cutoff === 3 || value.cutoff === 8 ? value.cutoff : 5,
    defaultWorkspace: value.defaultWorkspace === 'work' ? 'work' : 'personal',
    scheme: isScheme(value.scheme) ? value.scheme : 'pomelo',
  };
}

export async function savePreferences(value: Preferences, db?: SQLiteDatabase): Promise<void> {
  if (!db) return serializeWrite(async () => savePreferences(value, await getDatabase()));
  if (!['system', 'light', 'dark'].includes(value.mode) || ![3, 5, 8].includes(value.cutoff)
    || !['personal', 'work'].includes(value.defaultWorkspace) || !isScheme(value.scheme)) {
    throw new Error('Invalid appearance settings.');
  }
  const database = db ?? await getDatabase();
  await database.runAsync('INSERT INTO preferences(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    'appearance', JSON.stringify(value));
}
