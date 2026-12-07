-- Workspaces: Personal and Work. Goals and tasks each belong to one; days stay shared.
CREATE TABLE workspaces (
  id       TEXT PRIMARY KEY,
  name     TEXT NOT NULL,
  color    INTEGER NOT NULL DEFAULT 0,  -- indexes the goal palette in src/lib/goals.ts
  position INTEGER NOT NULL DEFAULT 0
);
INSERT INTO workspaces (id, name, color, position) VALUES ('personal', 'Personal', 1, 0), ('work', 'Work', 0, 1);

-- Everything that exists today starts in Personal. A task linked to a goal follows the goal's workspace.
ALTER TABLE goals ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'personal' REFERENCES workspaces(id);
ALTER TABLE tasks ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'personal' REFERENCES workspaces(id);
CREATE INDEX idx_goals_ws ON goals(workspace_id);
CREATE INDEX idx_tasks_ws ON tasks(workspace_id) WHERE deleted_at IS NULL;
