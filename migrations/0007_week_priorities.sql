-- Three to five priorities per week, each usually serving a goal (often a quarterly goal).
-- Tasks still link to goals; a priority shows the week's tasks under its goal.
CREATE TABLE week_priorities (
  id         TEXT PRIMARY KEY,
  week_start TEXT NOT NULL,                 -- the Monday, same key as weeks.start
  title      TEXT NOT NULL,
  goal_id    TEXT REFERENCES goals(id),
  position   INTEGER NOT NULL DEFAULT 0,
  done_at    TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_priorities_week ON week_priorities(week_start, position);
