-- A wish list: things to buy. Only adds a type and its properties (skipped if the ids exist).
-- "Image" is a picture URL: it shows as the thumbnail in the list and gallery, without the book cover lookup.
INSERT OR IGNORE INTO object_types (id, name, plural, icon, color, position, created_at) VALUES
  ('wish', 'Wish', 'Wish list', '🎁', 3, 5, '2026-12-16T00:00:00Z');

INSERT OR IGNORE INTO object_properties (id, type_id, name, kind, options, position) VALUES
  ('wish-status',   'wish', 'Status',   'select', 'Want
Saving up
Ordered
Bought', 0),
  ('wish-priority', 'wish', 'Priority', 'select', 'Must have
Nice to have
Someday', 1),
  ('wish-price',    'wish', 'Price',    'number', '', 2),
  ('wish-link',     'wish', 'Link',     'url',    '', 3),
  ('wish-image',    'wish', 'Image',    'url',    '', 4);
