/**
 * Read the details of an ebook (.epub, .mobi, .azw3) without keeping the book: title, authors,
 * description, publisher, year, ISBN, language, subjects. Pure code on bytes, so it runs in the
 * browser (on drop) and in tests. Nothing here reads the book's text.
 */
import { unzipSync, strFromU8 } from 'fflate';
import { cleanAuthors } from './object-logic';

export interface EbookMeta {
  title: string;
  authors: string[];
  description: string;
  publisher: string;
  year: string;
  isbn: string;
  language: string;
  subjects: string[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '—', ndash: '–', hellip: '…' };
const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()] ?? m);

/** Descriptions are often HTML (sometimes escaped twice): plain paragraphs out. */
export function htmlToText(html: string): string {
  let s = html;
  if (/&lt;\/?[a-z]/i.test(s)) s = decodeEntities(s);
  s = s.replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\/\s*(p|div|li|h\d)\s*>/gi, '\n\n').replace(/<li[^>]*>/gi, '- ').replace(/<[^>]+>/g, '');
  return decodeEntities(s).replace(/[ \t]+/g, ' ').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const empty = (): EbookMeta => ({ title: '', authors: [], description: '', publisher: '', year: '', isbn: '', language: '', subjects: [] });
const yearOf = (d: string) => d.match(/\b(1[5-9]\d\d|20\d\d)\b/)?.[1] ?? '';
const isbnOf = (s: string) => {
  const d = s.replace(/^urn:isbn:|^isbn:?/i, '').replace(/[^0-9Xx]/g, '');
  return d.length === 13 || d.length === 10 ? d.toUpperCase() : '';
};
/** "Patchett, Ann" -> "Ann Patchett". */
const personName = (s: string) => {
  const t = s.trim();
  const m = t.match(/^([^,]+),\s*([^,]+)$/);
  return m ? `${m[2]} ${m[1]}` : t;
};

// ---------------------------------------------------------------- EPUB

export function readEpub(bytes: Uint8Array): EbookMeta {
  const files = unzipSync(bytes, { filter: (f) => f.name === 'META-INF/container.xml' || /\.opf$/i.test(f.name) });
  const container = files['META-INF/container.xml'] ? strFromU8(files['META-INF/container.xml']) : '';
  const path = container.match(/full-path\s*=\s*"([^"]+)"/)?.[1];
  const opfName = path && files[path] ? path : Object.keys(files).find((n) => /\.opf$/i.test(n));
  if (!opfName) throw new Error('No package file in this EPUB.');
  const opf = strFromU8(files[opfName]);
  const meta = empty();
  // <dc:title id="t">…</dc:title>, also without the dc: prefix in some files.
  const all = (tag: string) =>
    [...opf.matchAll(new RegExp(`<(?:dc:)?${tag}\\b([^>]*)>([\\s\\S]*?)</(?:dc:)?${tag}>`, 'gi'))].map((m) => ({ attrs: m[1], text: decodeEntities(m[2].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).trim() }));
  meta.title = all('title')[0]?.text ?? '';
  meta.authors = all('creator')
    .filter((c) => !/role\s*=\s*"(?!aut)/i.test(c.attrs))
    .map((c) => personName(c.text))
    .filter(Boolean);
  meta.description = htmlToText(all('description')[0]?.text ?? '');
  meta.publisher = all('publisher')[0]?.text ?? '';
  meta.year = yearOf(all('date')[0]?.text ?? '');
  meta.language = all('language')[0]?.text ?? '';
  meta.subjects = all('subject').map((s) => s.text).filter(Boolean).slice(0, 10);
  for (const id of all('identifier')) {
    if (/isbn/i.test(id.attrs) || /isbn/i.test(id.text) || isbnOf(id.text)) { meta.isbn = isbnOf(id.text); if (meta.isbn) break; }
  }
  return meta;
}

// ---------------------------------------------------------------- MOBI / AZW3

const EXTH = { author: 100, publisher: 101, description: 103, isbn: 104, subject: 105, date: 106, title: 503, language: 524 } as const;

export function readMobi(bytes: Uint8Array): EbookMeta {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const type = String.fromCharCode(...bytes.subarray(60, 68));
  if (type !== 'BOOKMOBI' && type !== 'TEXtREAd') throw new Error('Not a MOBI file.');
  const r0 = v.getUint32(78);
  const meta = empty();
  const pdbName = new TextDecoder('latin1').decode(bytes.subarray(0, 32)).replace(/\0.*$/s, '').replace(/_/g, ' ').trim();
  if (String.fromCharCode(...bytes.subarray(r0 + 16, r0 + 20)) !== 'MOBI') { meta.title = pdbName; return meta; }
  const headerLen = v.getUint32(r0 + 20);
  const encoding = v.getUint32(r0 + 28) === 65001 ? 'utf-8' : 'windows-1252';
  const dec = new TextDecoder(encoding);
  const nameOff = v.getUint32(r0 + 84);
  const nameLen = v.getUint32(r0 + 88);
  meta.title = dec.decode(bytes.subarray(r0 + nameOff, r0 + nameOff + nameLen)).trim() || pdbName;
  const hasExth = (v.getUint32(r0 + 128) & 0x40) !== 0;
  const ex = r0 + 16 + headerLen;
  if (hasExth && String.fromCharCode(...bytes.subarray(ex, ex + 4)) === 'EXTH') {
    const count = v.getUint32(ex + 8);
    let p = ex + 12;
    for (let i = 0; i < count && p + 8 <= bytes.length; i++) {
      const t = v.getUint32(p);
      const len = v.getUint32(p + 4);
      if (len < 8) break;
      const val = dec.decode(bytes.subarray(p + 8, p + len)).replace(/\0+$/, '').trim();
      if (t === EXTH.author && val) meta.authors.push(personName(val));
      else if (t === EXTH.publisher) meta.publisher ||= val;
      else if (t === EXTH.description) meta.description ||= htmlToText(val);
      else if (t === EXTH.isbn) meta.isbn ||= isbnOf(val);
      else if (t === EXTH.subject && val) meta.subjects.push(val);
      else if (t === EXTH.date) meta.year ||= yearOf(val);
      else if (t === EXTH.title && val) meta.title = val;
      else if (t === EXTH.language) meta.language ||= val;
      p += len;
    }
  }
  return meta;
}

export const EBOOK_RE = /\.(epub|mobi|azw3?|prc)$/i;

export function readEbook(name: string, bytes: Uint8Array): EbookMeta {
  return /\.epub$/i.test(name) ? readEpub(bytes) : readMobi(bytes);
}

/**
 * The details as a markdown file with front matter, so they go through the same import as a
 * dropped .md: front matter fills the properties with those names (Author, Publisher, Year,
 * ISBN, Language), and the description becomes the notes.
 */
export function ebookToMarkdown(m: EbookMeta, filename: string): string {
  const one = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
  const title = one(m.title) || filename.replace(EBOOK_RE, '').replace(/[_-]+/g, ' ').trim();
  const fm: [string, string][] = [
    ['title', title],
    ['author', cleanAuthors(one(m.authors.join('; ')))],
    ['publisher', one(m.publisher)],
    ['year', m.year],
    ['isbn', m.isbn],
    ['language', one(m.language)],
  ];
  const head = fm.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n');
  // Also in the notes, so nothing is lost when the type has no Publisher, Year or ISBN property.
  const facts = [m.publisher && one(m.publisher), m.year, m.isbn && `ISBN ${m.isbn}`].filter(Boolean).join(' · ');
  const body = [m.description, facts, m.subjects.length ? `Subjects: ${m.subjects.join(', ')}` : '', `Imported from ${filename}`].filter(Boolean).join('\n\n');
  return `---\n${head}\n---\n${body}\n`;
}
