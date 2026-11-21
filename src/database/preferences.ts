import { getDatabase } from './database';

export interface Preferences { mode: 'system' | 'light' | 'dark'; cutoff: number }
export const defaultPreferences: Preferences = { mode: 'system', cutoff: 5 };

export async function loadPreferences(): Promise<Preferences> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM preferences WHERE key = ?', 'appearance');
  if (!row) return defaultPreferences;
  const value = JSON.parse(row.value) as Partial<Preferences>;
  return {
    mode: value.mode === 'light' || value.mode === 'dark' ? value.mode : 'system',
    cutoff: [3, 5, 8].includes(value.cutoff ?? 0) ? value.cutoff! : 5,
  };
}

export async function savePreferences(value: Preferences): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('INSERT INTO preferences(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    'appearance', JSON.stringify(value));
}
