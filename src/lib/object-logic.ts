/** Pure helpers for objects: no database, so pages, actions and tests can share them. */
import { slug } from './goals';

export const PROPERTY_KINDS = ['text', 'number', 'date', 'checkbox', 'select', 'url', 'object'] as const;
export type PropertyKind = (typeof PROPERTY_KINDS)[number];
export const KIND_NAMES: Record<PropertyKind, string> = {
  text: 'Text',
  number: 'Number',
  date: 'Date',
  checkbox: 'Checkbox',
  select: 'Choice',
  url: 'Link (URL)',
  object: 'Object link',
};
export const isKind = (k: string): k is PropertyKind => (PROPERTY_KINDS as readonly string[]).includes(k);

/** The choices of a select property: one per line, blanks dropped. */
/** A URL property that holds a picture: "Cover" (books, with a cover lookup) or "Image" (anything else). */
export const isPicture = (p: { kind: string; name: string }) => p.kind === 'url' && ['cover', 'image'].includes(p.name.toLowerCase());
/** Only a "Cover" gets the Open Library / Google Books lookup. */
export const isBookCover = (p: { kind: string; name: string }) => p.kind === 'url' && p.name.toLowerCase() === 'cover';

export const choices = (options: string) => options.split('\n').map((s) => s.trim()).filter(Boolean);

/** A type matches by its singular or plural name, or its id, ignoring case and spacing. */
export function findType<T extends { id: string; name: string; plural: string }>(word: string, types: T[]): T | undefined {
  const w = slug(word);
  if (!w) return undefined;
  return types.find((t) => slug(t.name) === w || slug(t.plural) === w || t.id === w);
}

export interface ObjectRef {
  typeId: string;
  title: string;
}

/**
 * Capacities' inline syntax: "/meeting/Weekly standup/" or "+meeting/Weekly standup/" makes (or
 * finds) a Meeting called "Weekly standup". Each one is replaced by the plain name, and returned
 * so the caller can link it. Only known types count, so "a/b/c" in ordinary text stays as written.
 */
export function takeObjectRefs<T extends { id: string; name: string; plural: string }>(text: string, types: T[]): { text: string; refs: ObjectRef[] } {
  const refs: ObjectRef[] = [];
  const out = text.replace(/(^|\s)[/+]([\p{L}\p{N} _-]{1,40})\/([^/\n]{1,200})\/(?=\s|$|[.,;:!?)])/gu, (m, pre: string, word: string, name: string) => {
    const t = findType(word.trim(), types);
    const title = name.trim();
    if (!t || !title) return m;
    if (!refs.some((r) => r.typeId === t.id && r.title.toLowerCase() === title.toLowerCase())) refs.push({ typeId: t.id, title });
    return pre + title;
  });
  return { text: refs.length ? out.replace(/[ \t]{2,}/g, ' ').trim() : text, refs };
}

/** A property value as stored in objects.props, from a form field. Empty means "not set". */
export function parseValue(kind: PropertyKind, raw: string, options = ''): string | number | boolean | null {
  const v = raw.trim();
  switch (kind) {
    case 'checkbox':
      return v === 'on' || v === '1' || v === 'true';
    case 'number': {
      if (!v) return null;
      const n = Number(v.replace(',', '.'));
      return Number.isFinite(n) ? n : null;
    }
    case 'date':
      return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
    case 'select':
      return choices(options).includes(v) ? v : null;
    case 'url':
      if (!v) return null;
      return /^https?:\/\//i.test(v) ? v.slice(0, 2000) : `https://${v}`.slice(0, 2000);
    case 'text':
      return v ? v.slice(0, 2000) : null;
    default:
      return null;
  }
}

/** How a value reads in a table cell. */
export function showValue(kind: PropertyKind, v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  if (kind === 'checkbox') return v ? '✓' : '';
  if (kind === 'url') return String(v).replace(/^https?:\/\//i, '').replace(/\/$/, '');
  return String(v);
}

export function parseProps(json: string): Record<string, unknown> {
  try {
    const p = JSON.parse(json);
    return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  } catch {
    return {};
  }
}

export interface MarkdownImport {
  title: string;
  /** Front matter and "Author: …" style lines, lower-cased keys. */
  fields: Record<string, string>;
  body: string;
  /** Where the title came from: front matter, the first heading, the file name, or nowhere. */
  titleFrom: 'fields' | 'heading' | 'file' | 'none';
}

/**
 * Read a dropped markdown file (a Kindle, Readwise or Obsidian export, or plain notes): the title
 * from front matter, else the first "# heading", else the file name; fields from front matter and
 * from "- Author: [[Name]]" lines in the metadata. The body keeps everything but the front matter
 * and the heading used as title.
 */
export function parseMarkdownImport(text: string, filename = ''): MarkdownImport {
  let body = text.replace(/\r\n?/g, '\n').replace(/^﻿/, '');
  const fields: Record<string, string> = {};
  const clean = (v: string) => v.trim().replace(/^["']|["']$/g, '').replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, '$1').trim();
  const fm = body.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm) {
    for (const line of fm[1].split('\n')) {
      const m = line.match(/^([A-Za-z][\w -]*):\s*(.*)$/);
      if (m && m[2].trim()) fields[m[1].trim().toLowerCase()] = clean(m[2]);
    }
    body = body.slice(fm[0].length);
  }
  // "- Author: [[Ann Patchett]]" or "**Author**: …" lines near the top (Readwise and Kindle exports).
  for (const line of body.split('\n').slice(0, 40)) {
    // The colon can sit inside the bold too: "**Author:** Name".
    const m = line.match(/^\s*(?:[-*]\s*)?\**([A-Za-z][\w ]{1,30}?)(?:\**:\**|:\**)\s*(.+)$/);
    if (m && !/^https?$/i.test(m[1])) {
      const k = m[1].trim().toLowerCase();
      if (!(k in fields) && ['author', 'authors', 'full title', 'title', 'category', 'url', 'source'].includes(k)) fields[k] = clean(m[2]);
    }
  }
  if (fields.authors && !fields.author) fields.author = fields.authors;
  if (fields.author) fields.author = cleanAuthors(fields.author);
  let title = fields.title || fields['full title'] || '';
  let titleFrom: MarkdownImport['titleFrom'] = title ? 'fields' : 'none';
  // The first "# heading" is the title, unless front matter named one; then it goes only if it repeats it.
  const h = body.match(/^#\s+(.+)$/m);
  if (h && (!title || clean(h[1]).toLowerCase() === title.toLowerCase())) {
    if (!title) { title = clean(h[1]); titleFrom = 'heading'; }
    body = body.replace(h[0], '');
  }
  if (!title) {
    title = filename.replace(/\.(md|markdown|txt)$/i, '').replace(/[_-]+/g, ' ').trim();
    if (title) titleFrom = 'file';
  }
  return { title: title.slice(0, 300) || 'Untitled', fields, body: body.replace(/^\n+/, '').trimEnd(), titleFrom };
}

// ---------------------------------------------------------------- duplicates

/** "The Mom Test: How to talk to customers" -> "mom test": what two copies of a title share. */
export function titleKey(title: string): string {
  return title.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .split(/\s[:(–—-]\s?|[:(]/)[0]
    .replace(/^(the|a|an|de|het|een)\s+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
/** Last names only, sorted: "Epstein, David" and "David Epstein" match. */
export function authorKey(author: string): string {
  let a = author.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  // One "Last, First" name: put it in order before a list is split on commas.
  const lf = a.match(/^\s*([^,&;]+),\s*([^,&;]+)$/);
  if (lf && !/ and /.test(a)) a = `${lf[2]} ${lf[1]}`;
  return a
    .split(/,|&| and |;/).map((a) => a.trim()).filter(Boolean)
    .map((a) => (a.includes(' ') ? a.split(/\s+/).pop()! : a)).sort().join('|');
}
export const isbnKey = (s: string) => s.replace(/[^0-9Xx]/g, '').toUpperCase();

/** Same thing twice? ISBNs decide when both have one; otherwise the title, and the author when both have one. */
export function sameThing(a: { title: string; author?: string; isbn?: string }, b: { title: string; author?: string; isbn?: string }): boolean {
  const ia = isbnKey(a.isbn ?? '');
  const ib = isbnKey(b.isbn ?? '');
  if (ia && ib) return ia === ib;
  if (!titleKey(a.title) || titleKey(a.title) !== titleKey(b.title)) return false;
  return !a.author || !b.author || authorKey(a.author) === authorKey(b.author);
}

/**
 * Tidy a list of author names from book metadata: "Last, First" becomes "First Last", roles like
 * "(Editor)", markdown stars and stray separators go, ALL CAPS gets normal case, repeats are
 * dropped. Several authors are joined with ", ".
 */
export function cleanAuthors(raw: string): string {
  const s = raw.replace(/[*_]+/g, ' ').replace(/\((?:ed|eds|editor|editors|author|authors|translator|foreword|illustrator)[^)]*\)/gi, ' ').replace(/\s+/g, ' ').trim().replace(/^[;,.\s]+|[;,\s]+$/g, '');
  if (!s) return '';
  const words = (x: string) => x.trim().split(/\s+/).filter(Boolean).length;
  const flip = (x: string) => {
    const m = x.trim().match(/^([^,]+),\s*([^,]+)$/);
    // "Larson, Will", "Bungay Stanier, Michael", "Fields, David A.": one side is a single name (an initial doesn't count).
    if (m && (words(m[1]) === 1 || words(m[2].replace(/\b[A-Z]\.\s*/g, '')) <= 1)) return `${m[2].trim()} ${m[1].trim()}`;
    return x.trim();
  };
  let parts: string[];
  if (s.includes(';')) parts = s.split(';').map(flip);
  else {
    const one = flip(s);
    parts = (one !== s ? [one] : s.split(/,|\s+(?:and|&|en|und|et)\s+/i)).map((x) => x.trim());
    if (parts.length === 1) parts = parts[0].split(/\s+(?:and|&)\s+/i);
  }
  const tidy = (n: string) => {
    let t = n.replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').trim().replace(/[;,]+$/, '');
    if (t === t.toUpperCase() && /[A-Z]{2}/.test(t)) t = t.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
    return t;
  };
  const seen = new Set<string>();
  return parts.map(tidy).filter((n) => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase())).join(', ');
}
