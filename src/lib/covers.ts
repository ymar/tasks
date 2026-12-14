/**
 * Book covers from open APIs: Open Library by ISBN, then Open Library search by title and
 * author, then Google Books. Only the image URL is kept; nothing is downloaded or stored.
 */
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

// Open Library asks API users to identify themselves; a generic name, no personal details.
const HEADERS = { 'User-Agent': 'tasks-app/1.0 (personal book list)' };
const opts = (method = 'GET'): RequestInit => ({ method, headers: HEADERS, signal: AbortSignal.timeout(5000) });

export interface CoverHit {
  url?: string;
  isbn?: string;
  publisher?: string;
  year?: number;
  author?: string;
  source: 'openlibrary' | 'google';
}

type OLDoc = { cover_i?: number; isbn?: string[]; publisher?: string[]; first_publish_year?: number; author_name?: string[] };
type GVol = {
  imageLinks?: { thumbnail?: string };
  industryIdentifiers?: { type: string; identifier: string }[];
  publisher?: string;
  publishedDate?: string;
  authors?: string[];
};

/** Off in tests and local runs without network: COVER_LOOKUP=off. */
export const coverLookupOn = () => (typeof process === 'undefined' ? true : process.env?.COVER_LOOKUP !== 'off');

/**
 * A book's cover and details (ISBN, publisher, year, author). Each source only fills what the
 * earlier ones left empty. Null when nothing was found at all.
 */
export async function findCover(q: { isbn?: string; title: string; author?: string }, f: Fetch = fetch): Promise<CoverHit | null> {
  const isbn = (q.isbn ?? '').replace(/[^0-9Xx]/g, '');
  const hit: Partial<CoverHit> = {};
  const add = (more: Partial<CoverHit>) => {
    for (const [k, v] of Object.entries(more) as [keyof CoverHit, never][]) if (v !== undefined && v !== '' && hit[k] === undefined) hit[k] = v;
  };
  const done = () => hit.url && hit.isbn && hit.publisher && hit.year;
  try {
    if (isbn) {
      // default=false makes a missing cover a 404 instead of a blank image.
      const r = await f(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`, opts('HEAD'));
      if (r.ok) add({ url: `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`, isbn, source: 'openlibrary' });
    }
  } catch { /* try the next source */ }
  try {
    const p = new URLSearchParams({ limit: '1', fields: 'cover_i,isbn,publisher,first_publish_year,author_name' });
    if (isbn) p.set('isbn', isbn);
    else {
      p.set('title', q.title);
      if (q.author) p.set('author', q.author);
    }
    const r = await f(`https://openlibrary.org/search.json?${p}`, opts());
    if (r.ok) {
      const d = ((await r.json()) as { docs?: OLDoc[] }).docs?.[0];
      if (d) add({
        url: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : undefined,
        isbn: d.isbn?.find((x) => x.length === 13) ?? d.isbn?.[0],
        publisher: d.publisher?.[0],
        year: d.first_publish_year,
        author: d.author_name?.join(', '),
        source: 'openlibrary',
      });
    }
  } catch { /* try the next source */ }
  if (!done()) try {
    const terms = isbn ? `isbn:${isbn}` : [`intitle:${q.title}`, q.author ? `inauthor:${q.author}` : ''].filter(Boolean).join('+');
    const r = await f(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(terms)}&maxResults=1`, opts());
    if (r.ok) {
      const v = ((await r.json()) as { items?: { volumeInfo?: GVol }[] }).items?.[0]?.volumeInfo;
      const t = v?.imageLinks?.thumbnail;
      const y = Number(v?.publishedDate?.slice(0, 4));
      if (v) add({
        url: t ? t.replace(/^http:/, 'https:').replace('&edge=curl', '') : undefined,
        isbn: v.industryIdentifiers?.find((x) => x.type === 'ISBN_13')?.identifier,
        publisher: v.publisher,
        year: y > 0 ? y : undefined,
        author: v.authors?.join(', '),
        source: 'google',
      });
    }
  } catch { /* nothing found */ }
  return hit.source ? (hit as CoverHit) : null;
}
