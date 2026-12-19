import type { SQLiteDatabase } from 'expo-sqlite';
import { unwrapSqliteErrors } from '../../src/database/database';

function fakeDb(executeError?: Error) {
  const statement = {
    executeAsync: jest.fn(async () => {
      if (executeError) throw executeError;
      return { lastInsertRowId: 7, changes: 1 };
    }),
    finalizeAsync: jest.fn(async () => {
      throw new Error('Error finalizing statement');
    }),
  };
  const db = { prepareAsync: jest.fn(async () => statement) } as unknown as SQLiteDatabase;
  return { db, statement };
}

it('does not fail a successful write because web finalization reports an error', async () => {
  const { db, statement } = fakeDb();

  await expect(unwrapSqliteErrors(db).runAsync('UPDATE notes SET title = ?', 'x'))
    .resolves.toEqual({ lastInsertRowId: 7, changes: 1 });
  expect(statement.finalizeAsync).toHaveBeenCalledTimes(1);
});

it('preserves the real SQLite error instead of the masked finalization error', async () => {
  const { db } = fakeDb(new Error('FOREIGN KEY constraint failed'));

  await expect(unwrapSqliteErrors(db).runAsync('UPDATE notes SET title = ?', 'x'))
    .rejects.toThrow(/FOREIGN KEY constraint failed in SQL: UPDATE notes/);
});
