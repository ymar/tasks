-- Goals become a tree: yearly goals > quarterly goals (key results) > monthly milestones.
-- The level follows from the period key: '2027' is a year, '2027-Q1' a quarter, '2027-03' a month.
ALTER TABLE goals ADD COLUMN level TEXT NOT NULL DEFAULT 'year' CHECK (level IN ('year', 'quarter', 'month'));
ALTER TABLE goals ADD COLUMN period TEXT NOT NULL DEFAULT '2027';   -- goals from before this are 2027 yearly goals
ALTER TABLE goals ADD COLUMN parent_id TEXT REFERENCES goals(id);  -- one level up, same workspace; NULL = stands alone
ALTER TABLE goals ADD COLUMN notes TEXT NOT NULL DEFAULT '';       -- why this goal matters, how you'll know
ALTER TABLE goals ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_goals_period ON goals(level, period);
CREATE INDEX idx_goals_parent ON goals(parent_id);
