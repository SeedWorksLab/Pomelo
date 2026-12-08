import type { SQLiteDatabase } from 'expo-sqlite';
import type { Label } from '../models/note';
import { getDatabase } from './database';
import { serializeWrite } from './write-queue';

export async function getLabels(db?: SQLiteDatabase): Promise<Label[]> {
  if (!db) return serializeWrite(async () => getLabels(await getDatabase()));
  return db.getAllAsync<Label>('SELECT id, name, color FROM labels ORDER BY name COLLATE NOCASE, id');
}

export async function createLabel(name: string, color: string, db?: SQLiteDatabase): Promise<void> {
  if (!db) return serializeWrite(async () => createLabel(name, color, await getDatabase()));
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 80 || !/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Invalid label.');
  await db.runAsync(`INSERT INTO labels(id, name, color) VALUES (
    lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
    substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (random() & 3) + 1, 1) ||
    substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))), ?, ?)`, trimmed, color);
}
