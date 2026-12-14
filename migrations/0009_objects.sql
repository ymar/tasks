-- Objects, like Capacities: typed things (people, meetings, projects, books, ...) with their own
-- properties, linkable to each other and to tasks. Types and properties are data, so new types
-- need no migration. Touches no existing table, so it applies cleanly next to other migrations.

-- A kind of object. icon is an emoji; color indexes the goal palette in src/lib/goals.ts.
CREATE TABLE object_types (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,          -- singular: "Person"
  plural      TEXT NOT NULL,          -- "People"
  icon        TEXT NOT NULL DEFAULT '',
  color       INTEGER NOT NULL DEFAULT 0,
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

-- A field on every object of a type.
-- kind: text | number | date | checkbox | select | url | object.
-- options: for select, the choices one per line; for object, the target type id ('' = any type).
CREATE TABLE object_properties (
  id          TEXT PRIMARY KEY,
  type_id     TEXT NOT NULL REFERENCES object_types(id),
  name        TEXT NOT NULL,
  kind        TEXT NOT NULL,
  options     TEXT NOT NULL DEFAULT '',
  position    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_object_properties_type ON object_properties(type_id, position);

-- One thing. props holds the non-link property values as JSON, keyed by property id.
CREATE TABLE objects (
  id           TEXT PRIMARY KEY,
  type_id      TEXT NOT NULL REFERENCES object_types(id),
  title        TEXT NOT NULL,
  notes        TEXT NOT NULL DEFAULT '',
  props        TEXT NOT NULL DEFAULT '{}',
  workspace_id TEXT NOT NULL DEFAULT 'personal' REFERENCES workspaces(id),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  deleted_at   TEXT
);
CREATE INDEX idx_objects_type ON objects(type_id) WHERE deleted_at IS NULL;

-- Object to object. property_id is the object property that holds the link, or '' for a plain
-- "related" link. The other end sees it as a backlink.
CREATE TABLE object_links (
  from_id     TEXT NOT NULL REFERENCES objects(id),
  to_id       TEXT NOT NULL REFERENCES objects(id),
  property_id TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL,
  PRIMARY KEY (from_id, to_id, property_id),
  CHECK (from_id <> to_id)
);
CREATE INDEX idx_object_links_to ON object_links(to_id);

-- A task about an object: the meeting it prepares, the person it's for.
CREATE TABLE task_objects (
  task_id    TEXT NOT NULL REFERENCES tasks(id),
  object_id  TEXT NOT NULL REFERENCES objects(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY (task_id, object_id)
);
CREATE INDEX idx_task_objects_object ON task_objects(object_id);

-- A starting set, like Capacities ships with. Rename, change or delete them freely.
INSERT INTO object_types (id, name, plural, icon, color, position, created_at) VALUES
  ('person',       'Person',       'People',        '👤', 0, 0, '2026-12-14T00:00:00Z'),
  ('organization', 'Organization', 'Organizations', '🏢', 6, 1, '2026-12-14T00:00:00Z'),
  ('meeting',      'Meeting',      'Meetings',      '🗓️', 2, 2, '2026-12-14T00:00:00Z'),
  ('project',      'Project',      'Projects',      '📁', 4, 3, '2026-12-14T00:00:00Z'),
  ('book',         'Book',         'Books',         '📚', 1, 4, '2026-12-14T00:00:00Z');

INSERT INTO object_properties (id, type_id, name, kind, options, position) VALUES
  ('person-org',      'person',       'Organization', 'object',   'organization', 0),
  ('person-role',     'person',       'Role',         'text',     '', 1),
  ('person-email',    'person',       'Email',        'text',     '', 2),
  ('org-website',     'organization', 'Website',      'url',      '', 0),
  ('meeting-date',    'meeting',      'Date',         'date',     '', 0),
  ('meeting-people',  'meeting',      'People',       'object',   'person', 1),
  ('meeting-project', 'meeting',      'Project',      'object',   'project', 2),
  ('project-status',  'project',      'Status',       'select',   'Idea
Active
Paused
Done', 0),
  ('project-due',     'project',      'Due',          'date',     '', 1),
  ('book-author',     'book',         'Author',       'text',     '', 0),
  ('book-status',     'book',         'Status',       'select',   'To read
Reading
Read', 1),
  ('book-rating',     'book',         'Rating',       'number',   '', 2);
