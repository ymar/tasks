/**
 * Book covers from open APIs: Open Library by ISBN, then Open Library search by title and
 * author, then Google Books. Only the image URL is kept; nothing is downloaded or stored.
 */
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

// Open Library asks API users to identify themselves; a generic name, no personal details.
const HEADERS = { 'User-Agent': 'tasks-app/1.0 (personal book list)' };
const opts = (method = 'GET'): RequestInit => ({ method, headers: HEADERS, signal: AbortSignal.timeout(5000) });

export interface CoverHit { url: string; isbn?: string; source: 'openlibrary' | 'google' }

/** Off in tests and local runs without network: COVER_LOOKUP=off. */
export const coverLookupOn = () => (typeof process === 'undefined' ? true : process.env?.COVER_LOOKUP !== 'off');

export async function findCover(q: { isbn?: string; title: string; author?: string }, f: Fetch = fetch): Promise<CoverHit | null> {
  const isbn = (q.isbn ?? '').replace(/[^0-9Xx]/g, '');
  try {
    if (isbn) {
      // default=false makes a missing cover a 404 instead of a blank image.
      const r = await f(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`, opts('HEAD'));
      if (r.ok) return { url: `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`, isbn, source: 'openlibrary' };
    }
  } catch { /* try the next source */ }
  try {
    const p = new URLSearchParams({ title: q.title, limit: '1', fields: 'cover_i,isbn' });
    if (q.author) p.set('author', q.author);
    const r = await f(`https://openlibrary.org/search.json?${p}`, opts());
    if (r.ok) {
      const doc = ((await r.json()) as { docs?: { cover_i?: number; isbn?: string[] }[] }).docs?.[0];
      if (doc?.cover_i) return { url: `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`, isbn: doc.isbn?.find((x) => x.length === 13) ?? doc.isbn?.[0], source: 'openlibrary' };
    }
  } catch { /* try the next source */ }
  try {
    const terms = isbn ? `isbn:${isbn}` : [`intitle:${q.title}`, q.author ? `inauthor:${q.author}` : ''].filter(Boolean).join('+');
    const r = await f(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(terms)}&maxResults=1`, opts());
    if (r.ok) {
      const v = ((await r.json()) as { items?: { volumeInfo?: { imageLinks?: { thumbnail?: string }; industryIdentifiers?: { type: string; identifier: string }[] } }[] }).items?.[0]?.volumeInfo;
      const t = v?.imageLinks?.thumbnail;
      if (t) return { url: t.replace(/^http:/, 'https:').replace('&edge=curl', ''), isbn: v?.industryIdentifiers?.find((x) => x.type === 'ISBN_13')?.identifier, source: 'google' };
    }
  } catch { /* nothing found */ }
  return null;
}
