import type { Language } from '../theme/language';
import { getDatabase } from './database';
import { serializeWrite } from './write-queue';

export const readLanguage = () => serializeWrite(async (): Promise<Language> => {
  const row = await (await getDatabase()).getFirstAsync<{ value: string }>('SELECT value FROM preferences WHERE key = ?', 'language');
  return row?.value === 'de' || row?.value === 'hu' ? row.value : 'en';
});
export const writeLanguage = (language: Language) => serializeWrite(async () => {
  await (await getDatabase()).runAsync('INSERT INTO preferences(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    'language', language);
});
