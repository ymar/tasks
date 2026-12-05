-- One table. A task is open until done_at is set; deleted_at is a soft delete (kept so it can be restored).
CREATE TABLE tasks (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  notes      TEXT NOT NULL DEFAULT '',
  priority   TEXT CHECK (priority IN ('High', 'Medium', 'Low')),
  date       TEXT,          -- planned for (YYYY-MM-DD)
  time       TEXT,          -- HH:MM
  deadline   TEXT,          -- due (YYYY-MM-DD)
  estimate   INTEGER,       -- minutes
  done_at    TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX idx_tasks_open ON tasks(date, deadline) WHERE done_at IS NULL AND deleted_at IS NULL;
CREATE INDEX idx_tasks_done ON tasks(done_at) WHERE done_at IS NOT NULL AND deleted_at IS NULL;
