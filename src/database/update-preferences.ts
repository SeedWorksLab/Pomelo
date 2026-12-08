import { getDatabase } from './database';
import { serializeWrite } from './write-queue';

const key = 'automatic-updates';
export interface UpdatePreferences { enabled: boolean; checkedAt: number }
export function readUpdatePreferences(): Promise<UpdatePreferences> {
  return serializeWrite(async () => {
    const row = await (await getDatabase()).getFirstAsync<{ value: string }>('SELECT value FROM preferences WHERE key = ?', key);
    if (!row) return { enabled: false, checkedAt: 0 };
    const value = JSON.parse(row.value) as Partial<UpdatePreferences>;
    return { enabled: value.enabled === true, checkedAt: Number.isSafeInteger(value.checkedAt) ? Number(value.checkedAt) : 0 };
  });
}
export function writeUpdatePreferences(value: UpdatePreferences): Promise<void> {
  return serializeWrite(async () => {
    await (await getDatabase()).runAsync('INSERT INTO preferences(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key, JSON.stringify(value));
  });
}
