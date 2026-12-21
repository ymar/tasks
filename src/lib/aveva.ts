/**
 * The AVEVA documentation library (the aveva-docs database, migrations-aveva/): topics copied from docs.aveva.com by the
 * sync script in the AVEVA_Articles repo. The app only reads it, for the MCP tools.
 */
import { cf } from './db';

/** The app runs without the library too (e.g. no AVEVA_DB binding); the MCP tools say so. */
export class AvevaUnavailable extends Error {}

async function database(): Promise<D1Database> {
  const db = (await cf()).AVEVA_DB;
  if (!db) throw new AvevaUnavailable('The AVEVA docs library is not set up (no AVEVA_DB binding).');
  return db;
}

export const AVEVA_FAMILIES = ['System Platform', 'OMI', 'PI', 'CONNECT', 'MES'] as const;

export interface AvevaPublication {
  slug: string;
  title: string;
  family: string;
  version: string;
  updated_at: string | null;
  topics: number;
  synced_at: string | null;
}
export interface AvevaHit {
  id: string;
  title: string;
  publication: string;
  publication_title: string;
  family: string;
  path: string;
  snippet: string;
  url: string;
}
export interface AvevaTopic {
  id: string;
  title: string;
  publication: string;
  publication_title: string;
  family: string;
  path: string;
  body: string;
  url: string;
  updated_at: string | null;
}

/**
 * Words of a free-text query as FTS5 terms. Each word is quoted, so FTS operators and
 * punctuation in the query ("OPC-UA", "C#", "AND") are taken literally. Returns '' for no words.
 */
export function ftsTerms(query: string, join: 'AND' | 'OR'): string {
  const words = query.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];
  const unique = [...new Set(words)].slice(0, 12);
  return unique.map((w) => `"${w}"`).join(` ${join} `);
}

export async function listAvevaPublications(): Promise<AvevaPublication[]> {
  const { results } = await (await database())
    .prepare('SELECT slug, title, family, version, updated_at, topics, synced_at FROM aveva_publications ORDER BY family, title, slug')
    .all<AvevaPublication>();
  return results;
}

/**
 * Best-matching topics: every word must appear; if nothing matches, any word may. Ranked by
 * bm25 with the title weighted over the breadcrumb, and both over the body.
 */
export async function searchAveva(o: { query: string; family?: string; publication?: string; limit?: number }): Promise<AvevaHit[]> {
  const db = await database();
  const limit = Math.min(Math.max(o.limit ?? 8, 1), 25);
  for (const join of ['AND', 'OR'] as const) {
    const match = ftsTerms(o.query, join);
    if (!match) return [];
    const where: string[] = ['aveva_topics_fts MATCH ?1'];
    const args: unknown[] = [match];
    if (o.family) { args.push(o.family); where.push(`p.family = ?${args.length}`); }
    if (o.publication) { args.push(o.publication); where.push(`t.publication = ?${args.length}`); }
    args.push(limit);
    const { results } = await db
      .prepare(
        `SELECT t.id, t.title, t.publication, p.title AS publication_title, p.family, t.path, t.url,
                snippet(aveva_topics_fts, 2, '**', '**', ' … ', 32) AS snippet
           FROM aveva_topics_fts
           JOIN aveva_topics t ON t.rowid = aveva_topics_fts.rowid
           JOIN aveva_publications p ON p.slug = t.publication
          WHERE ${where.join(' AND ')}
          ORDER BY bm25(aveva_topics_fts, 10.0, 3.0, 1.0)
          LIMIT ?${args.length}`,
      )
      .bind(...args)
      .all<AvevaHit>();
    if (results.length || join === 'OR') return results;
  }
  return [];
}

export async function getAvevaTopic(id: string): Promise<AvevaTopic | null> {
  return (await database())
    .prepare(
      `SELECT t.id, t.title, t.publication, p.title AS publication_title, p.family, t.path, t.body, t.url, t.updated_at
         FROM aveva_topics t JOIN aveva_publications p ON p.slug = t.publication
        WHERE t.id = ?1`,
    )
    .bind(id)
    .first<AvevaTopic>();
}

// ---------------------------------------------------------------- publications as objects

/** Object type and property ids from migration 0012_aveva_type.sql. */
export const AVEVA_TYPE = 'aveva';
const P = { family: 'aveva-family', version: 'aveva-version', topics: 'aveva-topics', docs: 'aveva-docs' } as const;
export const avevaObjectId = (slug: string) => `aveva-${slug}`;
export const avevaSlug = (objectId: string) => (objectId.startsWith('aveva-') ? objectId.slice(6) : null);

/**
 * A readable, unique name for a publication: the title without the AVEVA brand, plus its version
 * when the title doesn't say it ("InTouch HMI 2023 R2 SP2", "Apps, Widgets, and Controls 2026").
 */
export function publicationName(title: string, version: string): string {
  const t = title.replace(/[\u200b\u200c\u200d\ufeff]/g, '').replace(/^AVEVA(™)?\s+/i, '').replace(/™/g, '').replace(/\s+/g, ' ').trim();
  const v = version.replace(/[\u200b\u200c\u200d\ufeff]/g, '').trim();
  if (!v) return t;
  if (v.toLowerCase().startsWith(t.toLowerCase())) return v;
  const numbers = v.match(/\S*\d.*$/)?.[0] ?? '';
  if (!numbers || t.includes(numbers.split(' ')[0])) return t;
  return `${t} ${numbers}`;
}

/**
 * One AVEVA object per publication in the library, created when missing and kept in step
 * (family, version, topic count, docs link). Titles and notes the user edited are left alone, and
 * a deleted object stays deleted. Returns how many objects were added.
 */
export async function ensureAvevaObjects(): Promise<number> {
  let pubs: AvevaPublication[];
  try {
    pubs = await listAvevaPublications();
  } catch (e) {
    if (e instanceof AvevaUnavailable) return 0;
    throw e;
  }
  const db = (await cf()).DB;
  if (!(await db.prepare('SELECT 1 FROM object_types WHERE id = ?').bind(AVEVA_TYPE).first())) return 0;
  const { results } = await db.prepare('SELECT id, props FROM objects WHERE type_id = ?').bind(AVEVA_TYPE).all<{ id: string; props: string }>();
  const have = new Map(results.map((r) => [r.id, JSON.parse(r.props || '{}') as Record<string, unknown>]));
  const ws = (await db.prepare("SELECT id FROM workspaces WHERE id = 'work'").first<{ id: string }>())?.id ?? 'personal';
  const at = new Date().toISOString();
  const stmts: D1PreparedStatement[] = [];
  let added = 0;
  for (const p of pubs) {
    const id = avevaObjectId(p.slug);
    const want = { [P.family]: p.family, [P.version]: p.version, [P.topics]: p.topics, [P.docs]: `https://docs.aveva.com/bundle/${p.slug}` };
    const cur = have.get(id);
    if (!cur) {
      stmts.push(
        db.prepare('INSERT OR IGNORE INTO objects (id, type_id, title, notes, props, workspace_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(id, AVEVA_TYPE, publicationName(p.title, p.version), '', JSON.stringify(want), ws, at, at),
      );
      added++;
    } else if (Object.entries(want).some(([k, v]) => cur[k] !== v)) {
      stmts.push(db.prepare('UPDATE objects SET props = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify({ ...cur, ...want }), at, id));
    }
  }
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return added;
}

/** A publication's topics in table-of-contents order (the order they were loaded), for browsing. */
export async function avevaTopics(slug: string, limit = 60, offset = 0): Promise<{ total: number; topics: { id: string; title: string; path: string }[] }> {
  const db = await database();
  const [{ results }, total] = await Promise.all([
    db.prepare('SELECT id, title, path FROM aveva_topics WHERE publication = ?1 ORDER BY rowid LIMIT ?2 OFFSET ?3').bind(slug, limit, offset).all<{ id: string; title: string; path: string }>(),
    db.prepare('SELECT COUNT(*) AS n FROM aveva_topics WHERE publication = ?1').bind(slug).first<{ n: number }>(),
  ]);
  return { total: total?.n ?? 0, topics: results };
}
