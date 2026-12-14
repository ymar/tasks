-- Book details that imports and the cover lookup fill: a cover image URL, ISBN, publisher, year.
-- Only adds property rows to the Book type (skipped if a property with that id exists).
INSERT OR IGNORE INTO object_properties (id, type_id, name, kind, options, position) VALUES
  ('book-cover',     'book', 'Cover',     'url',    '', 3),
  ('book-isbn',      'book', 'ISBN',      'text',   '', 4),
  ('book-publisher', 'book', 'Publisher', 'text',   '', 5),
  ('book-year',      'book', 'Year',      'number', '', 6);
