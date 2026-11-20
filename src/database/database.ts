import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { MIGRATIONS } from './migrations';

let pending: Promise<SQLiteDatabase> | null = null;

export function getDatabase(): Promise<SQLiteDatabase> {
  if (!pending) {
    pending = (async () => {
      const db = await openDatabaseAsync('pomelo.db');
      try {
        await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
        const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
        if ((version?.user_version ?? 0) > MIGRATIONS.length) {
          throw new Error('This database needs a newer version of Pomelo.');
        }
        for (const migration of MIGRATIONS) {
          if (migration.id <= (version?.user_version ?? 0)) continue;
          // Initialization is isolated by the pending promise; this API also works on web.
          await db.withTransactionAsync(async () => {
            await db.execAsync(migration.sql);
            await db.execAsync(`PRAGMA user_version = ${migration.id}`);
          });
        }
        return db;
      } catch (error) {
        await db.closeAsync();
        throw error;
      }
    })().catch((error: unknown) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}
