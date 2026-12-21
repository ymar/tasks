/**
 * The AVEVA documentation library (migration 0011): topics copied from docs.aveva.com by the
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
