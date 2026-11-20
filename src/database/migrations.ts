export const MIGRATIONS = [
  {
    id: 1,
    description: 'Local text notes with stable identity and bounded feed index',
    sql: `
      CREATE TABLE IF NOT EXISTS notes (
        uuid TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
        archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        CHECK (length(title) <= 200),
        CHECK (length(body) <= 100000)
      );
      CREATE INDEX IF NOT EXISTS notes_feed_idx
        ON notes (archived, pinned DESC, updated_at DESC, uuid)
        WHERE deleted_at IS NULL;
    `,
  },
] as const;
