-- Quarterly goals get a number to reach, dated check-ins on it, and a score when the quarter closes.
-- No target means the goal is done or not done (done_at), which is also how milestones work.
ALTER TABLE goals ADD COLUMN metric_unit TEXT NOT NULL DEFAULT '';   -- 'clients', '€', '%'
ALTER TABLE goals ADD COLUMN metric_start REAL;                      -- where it stood at the start; NULL = 0
ALTER TABLE goals ADD COLUMN metric_target REAL;
ALTER TABLE goals ADD COLUMN done_at TEXT;
ALTER TABLE goals ADD COLUMN score REAL CHECK (score BETWEEN 0 AND 1);
ALTER TABLE goals ADD COLUMN closed_at TEXT;                         -- scored and done with
ALTER TABLE goals ADD COLUMN carried_from TEXT REFERENCES goals(id); -- the goal of the quarter before that this one continues

-- The current value of a goal is its latest check-in, so there is no second copy to keep in step.
CREATE TABLE goal_checkins (
  id         TEXT PRIMARY KEY,
  goal_id    TEXT NOT NULL REFERENCES goals(id),
  day        TEXT NOT NULL,                 -- YYYY-MM-DD in the app's time zone
  value      REAL NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_checkins_goal ON goal_checkins(goal_id, day, created_at);

-- Notes of a monthly check ('2027-03') or a quarter's review ('2027-Q1'). Weeks keep their own table.
CREATE TABLE periods (
  key         TEXT PRIMARY KEY,
  notes       TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT
);
