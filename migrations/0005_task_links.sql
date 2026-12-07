-- Task links: steps (a checklist of smaller steps inside a task) and "blocked by" between tasks.
-- Touches no existing table, so it applies cleanly next to other migrations.

-- A step belongs to one task. position orders the checklist; done_at set = ticked.
CREATE TABLE subtasks (
  id         TEXT PRIMARY KEY,
  task_id    TEXT NOT NULL REFERENCES tasks(id),
  title      TEXT NOT NULL,
  position   INTEGER NOT NULL DEFAULT 0,
  done_at    TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_subtasks_task ON subtasks(task_id, position);

-- task_id can't start until blocker_id is done. One row per pair.
CREATE TABLE task_blockers (
  task_id    TEXT NOT NULL REFERENCES tasks(id),
  blocker_id TEXT NOT NULL REFERENCES tasks(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY (task_id, blocker_id),
  CHECK (task_id <> blocker_id)
);
CREATE INDEX idx_blockers_blocker ON task_blockers(blocker_id);
