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
  {
    id: 2,
    description: 'Checklist content, local appearance, manual ordering and preferences',
    sql: `
      ALTER TABLE notes ADD COLUMN kind TEXT NOT NULL DEFAULT 'text' CHECK(kind IN ('text', 'checklist'));
      ALTER TABLE notes ADD COLUMN items_json TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE notes ADD COLUMN background TEXT NOT NULL DEFAULT 'default';
      ALTER TABLE notes ADD COLUMN position REAL NOT NULL DEFAULT 0;
      WITH ranked AS (SELECT uuid, row_number() OVER (ORDER BY updated_at DESC, uuid) AS rank FROM notes)
        UPDATE notes SET position = (SELECT rank FROM ranked WHERE ranked.uuid = notes.uuid);
      CREATE TABLE preferences (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
      CREATE INDEX notes_order_idx ON notes(archived, pinned DESC, position, updated_at DESC, uuid)
        WHERE deleted_at IS NULL;
    `,
  },
] as const;
