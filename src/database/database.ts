import {
  openDatabaseAsync,
  type SQLiteBindValue,
  type SQLiteDatabase,
  type SQLiteExecuteAsyncResult,
} from 'expo-sqlite';
import { CANVAS_REPAIR_MIGRATION_ID, MIGRATIONS } from './migrations';

let pending: Promise<SQLiteDatabase> | null = null;

type SqlRow = Record<string, SQLiteBindValue>;

function sqlContext(source: string): string {
  return source.replace(/\s+/g, ' ').trim().slice(0, 120);
}

async function executeBound<T>(
  db: SQLiteDatabase,
  source: string,
  params: SQLiteBindValue[],
  read: (result: SQLiteExecuteAsyncResult<SqlRow>) => Promise<T>,
): Promise<T> {
  const statement = await db.prepareAsync(source);
  let failed = false;
  try {
    const result = await statement.executeAsync<SqlRow>(...params);
    return await read(result);
  } catch (error) {
    failed = true;
    const message = error instanceof Error ? error.message : String(error);
    // SQL text contains placeholders only; values are never included.
    throw new Error(`${message} in SQL: ${sqlContext(source)}`);
  } finally {
    try {
      await statement.finalizeAsync();
    } catch (error) {
      // expo-sqlite's web worker reports cleanup failures as "Error finalizing
      // statement", which also replaces the real error from a failed step. The
      // statement is already released, so never fail a successful operation on
      // cleanup alone; when a step really failed, keep that original error.
      if (failed) void error;
    }
  }
}

/**
 * Keep SQLite errors actionable on web, where statement finalization can mask
 * execution errors. This is applied once at database open, so every query and
 * transaction in the app uses the same behaviour.
 */
export function unwrapSqliteErrors(db: SQLiteDatabase): SQLiteDatabase {
  const runAsync = (async (source: string, ...params: SQLiteBindValue[]) =>
    executeBound(db, source, params, async (result) => ({
      lastInsertRowId: result.lastInsertRowId,
      changes: result.changes,
    }))) as SQLiteDatabase['runAsync'];
  const getFirstAsync = (async <T>(source: string, ...params: SQLiteBindValue[]) =>
    executeBound(db, source, params, (result) => result.getFirstAsync() as Promise<T | null>)) as SQLiteDatabase['getFirstAsync'];
  const getAllAsync = (async <T>(source: string, ...params: SQLiteBindValue[]) =>
    executeBound(db, source, params, (result) => result.getAllAsync() as Promise<T[]>)) as SQLiteDatabase['getAllAsync'];

  return new Proxy(db, {
    get(target, property, receiver) {
      if (property === 'runAsync') return runAsync;
      if (property === 'getFirstAsync') return getFirstAsync;
      if (property === 'getAllAsync') return getAllAsync;
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

/** Applies every migration newer than `version`. Exported for deterministic tests. */
export async function applyMigrations(db: SQLiteDatabase, version: number): Promise<void> {
  for (const migration of MIGRATIONS) {
    if (migration.id <= version) continue;
    // Migration 11 was added after migration 12 had already reached some
    // devices, so it was skipped there. Repair only when the column is
    // actually missing; never rebuild a table that already holds drawings.
    if (migration.id === CANVAS_REPAIR_MIGRATION_ID) {
      const canvasColumn = await db.getFirstAsync<{ name: string }>(
        "SELECT name FROM pragma_table_info('notes') WHERE name = 'canvas_json'",
      );
      if (canvasColumn) {
        await db.execAsync(`PRAGMA user_version = ${migration.id}`);
        continue;
      }
    }
    if (migration.sql.includes('PRAGMA foreign_keys=OFF')) {
      await db.execAsync(migration.sql);
      await db.execAsync(`PRAGMA user_version = ${migration.id}`);
      await db.execAsync('PRAGMA foreign_keys = ON;');
    } else {
      await db.withTransactionAsync(async () => {
        await db.execAsync(migration.sql);
        await db.execAsync(`PRAGMA user_version = ${migration.id}`);
      });
    }
  }
}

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
        // Initialization is isolated by the pending promise; this API also works on web.
        await applyMigrations(db, version?.user_version ?? 0);
        return unwrapSqliteErrors(db);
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
