-- Weekly planning: goals tasks can serve, a line per week (intention, review), and settings.

-- A goal is something tasks serve. color indexes the palette in src/lib/goals.ts.
CREATE TABLE goals (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  color       INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  archived_at TEXT
);

-- The goal a task serves (optional), and how many times it was pushed on unfinished.
ALTER TABLE tasks ADD COLUMN goal_id TEXT REFERENCES goals(id);
ALTER TABLE tasks ADD COLUMN carries INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_tasks_goal ON tasks(goal_id) WHERE deleted_at IS NULL;

-- One row per week that has an intention or a review. start = the Monday (YYYY-MM-DD).
CREATE TABLE weeks (
  start        TEXT PRIMARY KEY,
  intention    TEXT NOT NULL DEFAULT '',
  review_notes TEXT NOT NULL DEFAULT '',
  reviewed_at  TEXT
);

-- Small key/value settings, e.g. day_hours (planning capacity per weekday).
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
