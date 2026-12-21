-- AVEVA publications as objects: one per publication in the aveva-docs library (binding AVEVA_DB).
-- The objects themselves are created and kept up to date from that library by ensureAvevaObjects()
-- (src/lib/aveva.ts), with ids "aveva-<publication slug>". Only adds rows.
INSERT OR IGNORE INTO object_types (id, name, plural, icon, color, position, created_at) VALUES
  ('aveva', 'AVEVA publication', 'AVEVA', '📘', 5, 6, '2026-12-21T00:00:00Z');

INSERT OR IGNORE INTO object_properties (id, type_id, name, kind, options, position) VALUES
  ('aveva-family',  'aveva', 'Family',  'select', 'System Platform
OMI
PI
CONNECT
MES', 0),
  ('aveva-version', 'aveva', 'Version', 'text',   '', 1),
  ('aveva-topics',  'aveva', 'Topics',  'number', '', 2),
  ('aveva-docs',    'aveva', 'Docs',    'url',    '', 3);
