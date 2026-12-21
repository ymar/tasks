-- aveva-docs database (binding AVEVA_DB). AVEVA documentation library: a private copy of docs.aveva.com topics for the MCP tools
-- (search_aveva_docs, get_aveva_topic). Filled by the sync script in the AVEVA_Articles repo,
-- never by the app. Its own database, so tasks-db stays small and its plain export keeps working (FTS5 tables break that).

CREATE TABLE aveva_publications (
  slug TEXT PRIMARY KEY,          -- docs.aveva.com bundle id, e.g. sp-appserver-2026
  title TEXT NOT NULL,
  family TEXT NOT NULL,           -- our grouping: System Platform, OMI, PI, CONNECT, MES
  version TEXT NOT NULL DEFAULT '',
  updated_at TEXT,                -- AVEVA's "Updated on" for the publication
  topics INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT
);

CREATE TABLE aveva_topics (
  id TEXT PRIMARY KEY,            -- "<publication>/<page id>", e.g. connect/885323
  publication TEXT NOT NULL,
  title TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',  -- breadcrumb, " > " separated
  body TEXT NOT NULL,             -- Markdown
  url TEXT NOT NULL,
  updated_at TEXT,                -- AVEVA's "Updated on" for the topic
  synced_at TEXT NOT NULL
);
CREATE INDEX aveva_topics_publication ON aveva_topics(publication);

-- Full-text index over the topics (external content: the text lives once, in aveva_topics).
-- Writers upsert with ON CONFLICT DO UPDATE so the update trigger keeps it in step.
CREATE VIRTUAL TABLE aveva_topics_fts USING fts5(
  title, path, body,
  content='aveva_topics', content_rowid='rowid',
  tokenize='porter unicode61'
);
CREATE TRIGGER aveva_topics_ai AFTER INSERT ON aveva_topics BEGIN
  INSERT INTO aveva_topics_fts(rowid, title, path, body) VALUES (new.rowid, new.title, new.path, new.body);
END;
CREATE TRIGGER aveva_topics_ad AFTER DELETE ON aveva_topics BEGIN
  INSERT INTO aveva_topics_fts(aveva_topics_fts, rowid, title, path, body) VALUES ('delete', old.rowid, old.title, old.path, old.body);
END;
CREATE TRIGGER aveva_topics_au AFTER UPDATE ON aveva_topics BEGIN
  INSERT INTO aveva_topics_fts(aveva_topics_fts, rowid, title, path, body) VALUES ('delete', old.rowid, old.title, old.path, old.body);
  INSERT INTO aveva_topics_fts(rowid, title, path, body) VALUES (new.rowid, new.title, new.path, new.body);
END;
