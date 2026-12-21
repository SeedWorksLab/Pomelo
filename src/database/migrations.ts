/**
 * Migration 12 was already present on some databases before the canvas
 * migration (11) was added. Those databases skipped 11 entirely, so the repair
 * below runs later and must work from the pre-canvas schema.
 */
export const CANVAS_REPAIR_MIGRATION_ID = 13;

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
  {
    id: 3,
    description: 'Durable incremental sync journal and account-scoped remote shadows',
    sql: `
      CREATE TABLE cloud_state (
        id INTEGER PRIMARY KEY CHECK(id = 1),
        owner TEXT,
        enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0, 1)),
        cursor INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO cloud_state(id) VALUES (1);
      CREATE TABLE note_sync (
        uuid TEXT PRIMARY KEY REFERENCES notes(uuid),
        version INTEGER NOT NULL DEFAULT 1,
        synced_version INTEGER NOT NULL DEFAULT 0,
        remote_revision INTEGER NOT NULL DEFAULT 0,
        base_json TEXT
      );
      INSERT INTO note_sync(uuid) SELECT uuid FROM notes;
      CREATE INDEX note_sync_pending ON note_sync(uuid)
        WHERE version > synced_version;
      CREATE TRIGGER notes_sync_insert AFTER INSERT ON notes BEGIN
        INSERT INTO note_sync(uuid) VALUES (NEW.uuid);
      END;
      CREATE TRIGGER notes_sync_update AFTER UPDATE ON notes BEGIN
        UPDATE note_sync SET version = version + 1 WHERE uuid = NEW.uuid;
      END;
    `,
  },
  {
    id: 4,
    description: 'Local labels, trash retention and text styles',
    sql: `
      CREATE TABLE labels (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL);
      ALTER TABLE notes ADD COLUMN label_id TEXT REFERENCES labels(id) ON DELETE SET NULL;
      ALTER TABLE notes ADD COLUMN trashed_at TEXT;
      ALTER TABLE notes ADD COLUMN format_json TEXT NOT NULL DEFAULT '{}';
      CREATE INDEX notes_trash_idx ON notes(trashed_at) WHERE trashed_at IS NOT NULL AND deleted_at IS NULL;
      CREATE INDEX notes_label_idx ON notes(label_id) WHERE deleted_at IS NULL AND trashed_at IS NULL;
    `,
  },
  {
    id: 5,
    description: 'Bind the sync journal to an exact backend origin',
    sql: `ALTER TABLE cloud_state ADD COLUMN sync_origin TEXT;
      UPDATE cloud_state SET sync_origin = 'https://qslmlcvskctvyngofipe.supabase.co' WHERE owner IS NOT NULL;`,
  },
  {
    id: 6,
    description: 'Remember explicit opt-in to publish a note’s formatting',
    sql: 'ALTER TABLE notes ADD COLUMN shared_style_sync INTEGER NOT NULL DEFAULT 0 CHECK(shared_style_sync IN (0, 1));',
  },
  {
    id: 7,
    description: 'Personal/work workspace, projects, phases and project requirements',
    sql: `
      ALTER TABLE notes ADD COLUMN workspace TEXT NOT NULL DEFAULT 'personal' CHECK(workspace IN ('personal', 'work'));
      ALTER TABLE notes ADD COLUMN project_phase_id TEXT;
      ALTER TABLE notes ADD COLUMN project_default INTEGER NOT NULL DEFAULT 0 CHECK(project_default IN (0, 1));
      CREATE INDEX notes_workspace_idx ON notes(workspace, archived, pinned DESC, position, updated_at DESC, uuid)
        WHERE deleted_at IS NULL AND trashed_at IS NULL AND project_phase_id IS NULL;

      CREATE TABLE projects (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'parked', 'finished')),
        parent_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
        position REAL NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0, 1)),
        trashed_at TEXT,
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX projects_parent_idx ON projects(parent_id, position, updated_at DESC, id) WHERE deleted_at IS NULL;

      CREATE TABLE project_requirements (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL DEFAULT '',
        done INTEGER NOT NULL DEFAULT 0 CHECK(done IN (0, 1)),
        value INTEGER NOT NULL DEFAULT 5 CHECK(value BETWEEN 1 AND 10),
        difficulty INTEGER NOT NULL DEFAULT 5 CHECK(difficulty BETWEEN 1 AND 10),
        price_eur REAL NOT NULL DEFAULT 0 CHECK(price_eur >= 0),
        position REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX project_requirements_project_idx ON project_requirements(project_id, position, id);

      CREATE TABLE project_phases (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL DEFAULT '',
        prerequisites TEXT NOT NULL DEFAULT '',
        budget_eur REAL NOT NULL DEFAULT 0 CHECK(budget_eur >= 0),
        spend_eur REAL NOT NULL DEFAULT 0 CHECK(spend_eur >= 0),
        position REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX project_phases_project_idx ON project_phases(project_id, position, id);
      CREATE INDEX notes_project_phase_idx ON notes(project_phase_id, pinned DESC, position, updated_at DESC, uuid)
        WHERE deleted_at IS NULL AND trashed_at IS NULL;
    `,
  },
  {
    id: 8,
    description: 'Sync journal for projects, phases and requirements',
    sql: `
      ALTER TABLE cloud_state ADD COLUMN project_cursor INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE project_phases ADD COLUMN deleted_at TEXT;
      ALTER TABLE project_requirements ADD COLUMN deleted_at TEXT;

      CREATE TABLE project_sync (
        kind TEXT NOT NULL CHECK(kind IN ('project','phase','requirement')),
        uuid TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        synced_version INTEGER NOT NULL DEFAULT 0,
        remote_revision INTEGER NOT NULL DEFAULT 0,
        base_json TEXT,
        PRIMARY KEY(kind, uuid)
      );
      CREATE INDEX project_sync_pending ON project_sync(kind, uuid) WHERE version > synced_version;

      INSERT OR IGNORE INTO project_sync(kind, uuid) SELECT 'project', id FROM projects;
      INSERT OR IGNORE INTO project_sync(kind, uuid) SELECT 'phase', id FROM project_phases;
      INSERT OR IGNORE INTO project_sync(kind, uuid) SELECT 'requirement', id FROM project_requirements;

      CREATE TRIGGER projects_sync_insert AFTER INSERT ON projects BEGIN
        INSERT OR IGNORE INTO project_sync(kind, uuid) VALUES ('project', NEW.id);
      END;
      CREATE TRIGGER projects_sync_update AFTER UPDATE ON projects BEGIN
        INSERT OR IGNORE INTO project_sync(kind, uuid) VALUES ('project', NEW.id);
        UPDATE project_sync SET version = version + 1 WHERE kind = 'project' AND uuid = NEW.id;
      END;
      CREATE TRIGGER phases_sync_insert AFTER INSERT ON project_phases BEGIN
        INSERT OR IGNORE INTO project_sync(kind, uuid) VALUES ('phase', NEW.id);
      END;
      CREATE TRIGGER phases_sync_update AFTER UPDATE ON project_phases BEGIN
        INSERT OR IGNORE INTO project_sync(kind, uuid) VALUES ('phase', NEW.id);
        UPDATE project_sync SET version = version + 1 WHERE kind = 'phase' AND uuid = NEW.id;
      END;
      CREATE TRIGGER requirements_sync_insert AFTER INSERT ON project_requirements BEGIN
        INSERT OR IGNORE INTO project_sync(kind, uuid) VALUES ('requirement', NEW.id);
      END;
      CREATE TRIGGER requirements_sync_update AFTER UPDATE ON project_requirements BEGIN
        INSERT OR IGNORE INTO project_sync(kind, uuid) VALUES ('requirement', NEW.id);
        UPDATE project_sync SET version = version + 1 WHERE kind = 'requirement' AND uuid = NEW.id;
      END;
    `,
  },
  {
    id: 9,
    description: 'Local notebooks, their colored sections and section-bound notes',
    sql: `
      ALTER TABLE notes ADD COLUMN notebook_section_id TEXT;
      CREATE INDEX notes_notebook_section_idx ON notes(notebook_section_id, pinned DESC, position, updated_at DESC, uuid)
        WHERE deleted_at IS NULL AND trashed_at IS NULL;

      CREATE TABLE notebooks (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL DEFAULT '' CHECK(length(name) <= 120),
        parent_id TEXT REFERENCES notebooks(id) ON DELETE SET NULL,
        position REAL NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0, 1)),
        trashed_at TEXT,
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX notebooks_parent_idx ON notebooks(parent_id, position, updated_at DESC, id) WHERE deleted_at IS NULL;

      CREATE TABLE notebook_sections (
        id TEXT PRIMARY KEY NOT NULL,
        notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
        name TEXT NOT NULL DEFAULT '' CHECK(length(name) <= 80),
        color TEXT NOT NULL DEFAULT '#638645',
        position REAL NOT NULL DEFAULT 0,
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX notebook_sections_notebook_idx ON notebook_sections(notebook_id, position, id) WHERE deleted_at IS NULL;
    `,
  },
  {
    id: 10,
    description: 'Sync journal for notebooks and their sections',
    sql: `
      ALTER TABLE cloud_state ADD COLUMN notebook_cursor INTEGER NOT NULL DEFAULT 0;

      CREATE TABLE notebook_sync (
        kind TEXT NOT NULL CHECK(kind IN ('notebook','notebook_section')),
        uuid TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        synced_version INTEGER NOT NULL DEFAULT 0,
        remote_revision INTEGER NOT NULL DEFAULT 0,
        base_json TEXT,
        PRIMARY KEY(kind, uuid)
      );
      CREATE INDEX notebook_sync_pending ON notebook_sync(kind, uuid) WHERE version > synced_version;

      INSERT OR IGNORE INTO notebook_sync(kind, uuid) SELECT 'notebook', id FROM notebooks;
      INSERT OR IGNORE INTO notebook_sync(kind, uuid) SELECT 'notebook_section', id FROM notebook_sections;

      CREATE TRIGGER notebooks_sync_insert AFTER INSERT ON notebooks BEGIN
        INSERT OR IGNORE INTO notebook_sync(kind, uuid) VALUES ('notebook', NEW.id);
      END;
      CREATE TRIGGER notebooks_sync_update AFTER UPDATE ON notebooks BEGIN
        INSERT OR IGNORE INTO notebook_sync(kind, uuid) VALUES ('notebook', NEW.id);
        UPDATE notebook_sync SET version = version + 1 WHERE kind = 'notebook' AND uuid = NEW.id;
      END;
      CREATE TRIGGER notebook_sections_sync_insert AFTER INSERT ON notebook_sections BEGIN
        INSERT OR IGNORE INTO notebook_sync(kind, uuid) VALUES ('notebook_section', NEW.id);
      END;
      CREATE TRIGGER notebook_sections_sync_update AFTER UPDATE ON notebook_sections BEGIN
        INSERT OR IGNORE INTO notebook_sync(kind, uuid) VALUES ('notebook_section', NEW.id);
        UPDATE notebook_sync SET version = version + 1 WHERE kind = 'notebook_section' AND uuid = NEW.id;
      END;
    `,
  },
  {
    id: 11,
    description: 'Canvas note payload for infinite drawing notes',
    sql: `
      PRAGMA foreign_keys=OFF;
      CREATE TABLE notes_canvas (
        uuid TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
        archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        kind TEXT NOT NULL DEFAULT 'text' CHECK(kind IN ('text', 'checklist', 'canvas')),
        items_json TEXT NOT NULL DEFAULT '[]',
        background TEXT NOT NULL DEFAULT 'default',
        position REAL NOT NULL DEFAULT 0,
        label_id TEXT REFERENCES labels(id) ON DELETE SET NULL,
        trashed_at TEXT,
        format_json TEXT NOT NULL DEFAULT '{}',
        shared_style_sync INTEGER NOT NULL DEFAULT 0 CHECK (shared_style_sync IN (0, 1)),
        workspace TEXT NOT NULL DEFAULT 'personal' CHECK(workspace IN ('personal', 'work')),
        project_phase_id TEXT REFERENCES project_phases(id) ON DELETE SET NULL,
        project_default INTEGER NOT NULL DEFAULT 0 CHECK (project_default IN (0, 1)),
        notebook_section_id TEXT REFERENCES notebook_sections(id) ON DELETE SET NULL,
        canvas_json TEXT NOT NULL DEFAULT '',
        CHECK (length(title) <= 200),
        CHECK (length(body) <= 100000)
      );
      INSERT INTO notes_canvas(uuid, title, body, pinned, archived, created_at, updated_at, deleted_at, kind, items_json, background, position, label_id, trashed_at, format_json, shared_style_sync, workspace, project_phase_id, project_default, notebook_section_id, canvas_json)
        SELECT uuid, title, body, pinned, archived, created_at, updated_at, deleted_at, kind, items_json, background, position, label_id, trashed_at, format_json, shared_style_sync, workspace, project_phase_id, project_default, notebook_section_id, ''
        FROM notes;
      DROP TABLE notes;
      ALTER TABLE notes_canvas RENAME TO notes;
      CREATE INDEX notes_feed_idx ON notes (archived, pinned DESC, updated_at DESC, uuid) WHERE deleted_at IS NULL;
      CREATE INDEX notes_order_idx ON notes(archived, pinned DESC, position, updated_at DESC, uuid) WHERE deleted_at IS NULL;
      CREATE INDEX notes_label_idx ON notes(label_id) WHERE deleted_at IS NULL AND label_id IS NOT NULL;
      CREATE INDEX notes_trash_idx ON notes(trashed_at) WHERE deleted_at IS NULL AND trashed_at IS NOT NULL;
      CREATE INDEX notes_project_phase_idx ON notes(project_phase_id, position, updated_at DESC, uuid) WHERE deleted_at IS NULL AND project_phase_id IS NOT NULL;
      CREATE INDEX notes_notebook_section_idx ON notes(notebook_section_id, position, updated_at DESC, uuid) WHERE deleted_at IS NULL AND notebook_section_id IS NOT NULL;
      CREATE TRIGGER notes_sync_insert AFTER INSERT ON notes BEGIN
        INSERT OR IGNORE INTO note_sync(uuid) VALUES (NEW.uuid);
      END;
      CREATE TRIGGER notes_sync_update AFTER UPDATE ON notes BEGIN
        INSERT OR IGNORE INTO note_sync(uuid) VALUES (NEW.uuid);
        UPDATE note_sync SET version = version + 1 WHERE uuid = NEW.uuid;
      END;
      PRAGMA foreign_keys=ON;
    `,
  },
  {
    id: 12,
    description: 'Keep note sync journal writes compatible with remote note upserts',
    sql: `
      DROP TRIGGER IF EXISTS notes_sync_insert;
      DROP TRIGGER IF EXISTS notes_sync_update;
      CREATE TRIGGER notes_sync_insert AFTER INSERT ON notes BEGIN
        INSERT OR IGNORE INTO note_sync(uuid) VALUES (NEW.uuid);
      END;
      CREATE TRIGGER notes_sync_update AFTER UPDATE ON notes BEGIN
        UPDATE note_sync SET version = version + 1 WHERE uuid = NEW.uuid;
      END;
    `,
  },
  {
    id: CANVAS_REPAIR_MIGRATION_ID,
    description: 'Repair canvas payload for databases that skipped migration 11',
    sql: `
      PRAGMA foreign_keys=OFF;
      CREATE TABLE notes_canvas_repair (
        uuid TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
        archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        kind TEXT NOT NULL DEFAULT 'text' CHECK(kind IN ('text', 'checklist', 'canvas')),
        items_json TEXT NOT NULL DEFAULT '[]',
        background TEXT NOT NULL DEFAULT 'default',
        position REAL NOT NULL DEFAULT 0,
        label_id TEXT REFERENCES labels(id) ON DELETE SET NULL,
        trashed_at TEXT,
        format_json TEXT NOT NULL DEFAULT '{}',
        shared_style_sync INTEGER NOT NULL DEFAULT 0 CHECK (shared_style_sync IN (0, 1)),
        workspace TEXT NOT NULL DEFAULT 'personal' CHECK(workspace IN ('personal', 'work')),
        project_phase_id TEXT REFERENCES project_phases(id) ON DELETE SET NULL,
        project_default INTEGER NOT NULL DEFAULT 0 CHECK (project_default IN (0, 1)),
        notebook_section_id TEXT REFERENCES notebook_sections(id) ON DELETE SET NULL,
        canvas_json TEXT NOT NULL DEFAULT '',
        CHECK (length(title) <= 200),
        CHECK (length(body) <= 100000)
      );
      INSERT INTO notes_canvas_repair(uuid, title, body, pinned, archived, created_at, updated_at, deleted_at, kind, items_json, background, position, label_id, trashed_at, format_json, shared_style_sync, workspace, project_phase_id, project_default, notebook_section_id, canvas_json)
        SELECT uuid, title, body, pinned, archived, created_at, updated_at, deleted_at,
          CASE WHEN kind IN ('text', 'checklist', 'canvas') THEN kind ELSE 'text' END,
          items_json, background, position, label_id, trashed_at, format_json, shared_style_sync, workspace,
          project_phase_id, project_default, notebook_section_id, ''
        FROM notes;
      DROP TABLE notes;
      ALTER TABLE notes_canvas_repair RENAME TO notes;
      CREATE INDEX notes_feed_idx ON notes (archived, pinned DESC, updated_at DESC, uuid) WHERE deleted_at IS NULL;
      CREATE INDEX notes_order_idx ON notes(archived, pinned DESC, position, updated_at DESC, uuid) WHERE deleted_at IS NULL;
      CREATE INDEX notes_label_idx ON notes(label_id) WHERE deleted_at IS NULL AND trashed_at IS NULL;
      CREATE INDEX notes_trash_idx ON notes(trashed_at) WHERE trashed_at IS NOT NULL AND deleted_at IS NULL;
      CREATE INDEX notes_workspace_idx ON notes(workspace, archived, pinned DESC, position, updated_at DESC, uuid)
        WHERE deleted_at IS NULL AND trashed_at IS NULL AND project_phase_id IS NULL;
      CREATE INDEX notes_project_phase_idx ON notes(project_phase_id, pinned DESC, position, updated_at DESC, uuid)
        WHERE deleted_at IS NULL AND trashed_at IS NULL;
      CREATE INDEX notes_notebook_section_idx ON notes(notebook_section_id, pinned DESC, position, updated_at DESC, uuid)
        WHERE deleted_at IS NULL AND trashed_at IS NULL;
      CREATE TRIGGER notes_sync_insert AFTER INSERT ON notes BEGIN
        INSERT OR IGNORE INTO note_sync(uuid) VALUES (NEW.uuid);
      END;
      CREATE TRIGGER notes_sync_update AFTER UPDATE ON notes BEGIN
        UPDATE note_sync SET version = version + 1 WHERE uuid = NEW.uuid;
      END;
      PRAGMA foreign_keys=ON;
    `,
  },
  {
    id: 14,
    description: 'Make sync-journal triggers conflict-free on the web SQLite worker',
    sql: `
      DROP TRIGGER IF EXISTS notes_sync_insert;
      CREATE TRIGGER notes_sync_insert AFTER INSERT ON notes BEGIN
        INSERT INTO note_sync(uuid)
        SELECT NEW.uuid WHERE NOT EXISTS (SELECT 1 FROM note_sync WHERE uuid = NEW.uuid);
      END;
      DROP TRIGGER IF EXISTS notes_sync_update;
      CREATE TRIGGER notes_sync_update AFTER UPDATE ON notes BEGIN
        UPDATE note_sync SET version = version + 1 WHERE uuid = NEW.uuid;
      END;

      DROP TRIGGER IF EXISTS projects_sync_insert;
      CREATE TRIGGER projects_sync_insert AFTER INSERT ON projects BEGIN
        INSERT INTO project_sync(kind, uuid)
        SELECT 'project', NEW.id WHERE NOT EXISTS (
          SELECT 1 FROM project_sync WHERE kind = 'project' AND uuid = NEW.id);
      END;
      DROP TRIGGER IF EXISTS projects_sync_update;
      CREATE TRIGGER projects_sync_update AFTER UPDATE ON projects BEGIN
        INSERT INTO project_sync(kind, uuid)
        SELECT 'project', NEW.id WHERE NOT EXISTS (
          SELECT 1 FROM project_sync WHERE kind = 'project' AND uuid = NEW.id);
        UPDATE project_sync SET version = version + 1 WHERE kind = 'project' AND uuid = NEW.id;
      END;

      DROP TRIGGER IF EXISTS phases_sync_insert;
      CREATE TRIGGER phases_sync_insert AFTER INSERT ON project_phases BEGIN
        INSERT INTO project_sync(kind, uuid)
        SELECT 'phase', NEW.id WHERE NOT EXISTS (
          SELECT 1 FROM project_sync WHERE kind = 'phase' AND uuid = NEW.id);
      END;
      DROP TRIGGER IF EXISTS phases_sync_update;
      CREATE TRIGGER phases_sync_update AFTER UPDATE ON project_phases BEGIN
        INSERT INTO project_sync(kind, uuid)
        SELECT 'phase', NEW.id WHERE NOT EXISTS (
          SELECT 1 FROM project_sync WHERE kind = 'phase' AND uuid = NEW.id);
        UPDATE project_sync SET version = version + 1 WHERE kind = 'phase' AND uuid = NEW.id;
      END;

      DROP TRIGGER IF EXISTS requirements_sync_insert;
      CREATE TRIGGER requirements_sync_insert AFTER INSERT ON project_requirements BEGIN
        INSERT INTO project_sync(kind, uuid)
        SELECT 'requirement', NEW.id WHERE NOT EXISTS (
          SELECT 1 FROM project_sync WHERE kind = 'requirement' AND uuid = NEW.id);
      END;
      DROP TRIGGER IF EXISTS requirements_sync_update;
      CREATE TRIGGER requirements_sync_update AFTER UPDATE ON project_requirements BEGIN
        INSERT INTO project_sync(kind, uuid)
        SELECT 'requirement', NEW.id WHERE NOT EXISTS (
          SELECT 1 FROM project_sync WHERE kind = 'requirement' AND uuid = NEW.id);
        UPDATE project_sync SET version = version + 1 WHERE kind = 'requirement' AND uuid = NEW.id;
      END;

      DROP TRIGGER IF EXISTS notebooks_sync_insert;
      CREATE TRIGGER notebooks_sync_insert AFTER INSERT ON notebooks BEGIN
        INSERT INTO notebook_sync(kind, uuid)
        SELECT 'notebook', NEW.id WHERE NOT EXISTS (
          SELECT 1 FROM notebook_sync WHERE kind = 'notebook' AND uuid = NEW.id);
      END;
      DROP TRIGGER IF EXISTS notebooks_sync_update;
      CREATE TRIGGER notebooks_sync_update AFTER UPDATE ON notebooks BEGIN
        INSERT INTO notebook_sync(kind, uuid)
        SELECT 'notebook', NEW.id WHERE NOT EXISTS (
          SELECT 1 FROM notebook_sync WHERE kind = 'notebook' AND uuid = NEW.id);
        UPDATE notebook_sync SET version = version + 1 WHERE kind = 'notebook' AND uuid = NEW.id;
      END;

      DROP TRIGGER IF EXISTS notebook_sections_sync_insert;
      CREATE TRIGGER notebook_sections_sync_insert AFTER INSERT ON notebook_sections BEGIN
        INSERT INTO notebook_sync(kind, uuid)
        SELECT 'notebook_section', NEW.id WHERE NOT EXISTS (
          SELECT 1 FROM notebook_sync WHERE kind = 'notebook_section' AND uuid = NEW.id);
      END;
      DROP TRIGGER IF EXISTS notebook_sections_sync_update;
      CREATE TRIGGER notebook_sections_sync_update AFTER UPDATE ON notebook_sections BEGIN
        INSERT INTO notebook_sync(kind, uuid)
        SELECT 'notebook_section', NEW.id WHERE NOT EXISTS (
          SELECT 1 FROM notebook_sync WHERE kind = 'notebook_section' AND uuid = NEW.id);
        UPDATE notebook_sync SET version = version + 1 WHERE kind = 'notebook_section' AND uuid = NEW.id;
      END;
    `,
  },
  {
    id: 15,
    description: 'Queue already-trashed notes for their first trash-state sync',
    sql: `
      INSERT INTO note_sync(uuid)
      SELECT n.uuid FROM notes n
      WHERE n.trashed_at IS NOT NULL AND n.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM note_sync s WHERE s.uuid = n.uuid);
      UPDATE note_sync SET version = version + 1
      WHERE uuid IN (SELECT uuid FROM notes WHERE trashed_at IS NOT NULL AND deleted_at IS NULL);
    `,
  },
  {
    id: 16,
    description: 'Re-pull clean notes once to restore dropped project and notebook references',
    sql: `
      UPDATE cloud_state SET cursor = 0;
      UPDATE note_sync SET remote_revision = 0 WHERE version = synced_version;
    `,
  },
] as const;
