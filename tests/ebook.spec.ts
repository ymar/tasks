import { test, expect } from '@playwright/test';
import { zipSync, strToU8 } from 'fflate';
import { ebookToMarkdown, readEpub, readMobi } from '../src/lib/ebook';
import { parseMarkdownImport } from '../src/lib/object-logic';

/** A made-up ISBN per test run, so earlier runs' books don't count as duplicates. */
const isbn13 = () => '979' + String(Math.floor(Math.random() * 1e10)).padStart(10, '0');
const uid = () => 'e' + Math.random().toString(36).slice(2, 7).padEnd(5, '0');

function epub(title: string, author: string, isbn = '978-0-7352-1448-4') {
  return zipSync({
    mimetype: strToU8('application/epub+zip'),
    'META-INF/container.xml': strToU8('<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
    'OEBPS/content.opf': strToU8(`<?xml version="1.0"?><package><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:title>${title}</dc:title><dc:creator opf:role="aut" opf:file-as="x">${author}</dc:creator><dc:creator opf:role="ill">Some Illustrator</dc:creator>
      <dc:description>&lt;p&gt;A book about &lt;b&gt;range&lt;/b&gt;.&lt;/p&gt;&lt;p&gt;Second para.&lt;/p&gt;</dc:description>
      <dc:publisher>Riverhead</dc:publisher><dc:date>2019-05-28</dc:date><dc:identifier opf:scheme="ISBN">${isbn}</dc:identifier>
      <dc:language>en</dc:language><dc:subject>Psychology</dc:subject></metadata></package>`),
    'OEBPS/ch1.xhtml': strToU8('<html><body>Chapter text that is never read.</body></html>'),
  });
}

/** A minimal MOBI: PDB header, one record with a MOBI header, EXTH and the full name. */
function mobi(title: string, author: string) {
  const enc = new TextEncoder();
  const exthRecs: [number, string][] = [[100, author], [101, 'Penguin'], [104, '9780141033570'], [106, '2011-10-25'], [103, '<p>Two systems.</p>']];
  const recBytes = exthRecs.map(([t, s]) => { const d = enc.encode(s); const b = new Uint8Array(8 + d.length); const v = new DataView(b.buffer); v.setUint32(0, t); v.setUint32(4, 8 + d.length); b.set(d, 8); return b; });
  const exthLen = 12 + recBytes.reduce((n, b) => n + b.length, 0);
  const headerLen = 232;
  const name = enc.encode(title);
  const r0Len = 16 + headerLen + exthLen + name.length;
  const r0 = 88;
  const out = new Uint8Array(r0 + r0Len);
  const v = new DataView(out.buffer);
  out.set(enc.encode('short_name'), 0);
  out.set(enc.encode('BOOKMOBI'), 60);
  v.setUint16(76, 1);
  v.setUint32(78, r0);
  out.set(enc.encode('MOBI'), r0 + 16);
  v.setUint32(r0 + 20, headerLen);
  v.setUint32(r0 + 28, 65001);
  v.setUint32(r0 + 84, 16 + headerLen + exthLen);
  v.setUint32(r0 + 88, name.length);
  v.setUint32(r0 + 128, 0x40);
  const ex = r0 + 16 + headerLen;
  out.set(enc.encode('EXTH'), ex);
  v.setUint32(ex + 4, exthLen);
  v.setUint32(ex + 8, recBytes.length);
  let p = ex + 12;
  for (const b of recBytes) { out.set(b, p); p += b.length; }
  out.set(name, p);
  return out;
}

test.describe('ebook details', () => {
  test('epub: title, author (not the illustrator), description, publisher, year, ISBN', () => {
    const m = readEpub(epub('Range', 'Epstein, David'));
    expect(m).toMatchObject({ title: 'Range', authors: ['David Epstein'], publisher: 'Riverhead', year: '2019', isbn: '9780735214484', language: 'en', subjects: ['Psychology'] });
    expect(m.description).toBe('A book about range.\n\nSecond para.');
  });
  test('mobi: full name and EXTH records', () => {
    const m = readMobi(mobi('Thinking, Fast and Slow', 'Daniel Kahneman'));
    expect(m).toMatchObject({ title: 'Thinking, Fast and Slow', authors: ['Daniel Kahneman'], publisher: 'Penguin', isbn: '9780141033570', year: '2011', description: 'Two systems.' });
  });
  test('the markdown it turns into reads back the same', () => {
    const md = ebookToMarkdown(readMobi(mobi('Thinking, Fast and Slow', 'Daniel Kahneman')), 'tfs.mobi');
    const r = parseMarkdownImport(md, 'tfs.mobi');
    expect(r.title).toBe('Thinking, Fast and Slow');
    expect(r.fields.author).toBe('Daniel Kahneman');
    expect(r.body).toContain('Two systems.');
  });
});

test('drop an epub and a mobi on Books: two books with their authors', async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  const id = uid();
  await page.goto('/types/book');
  await page.getByLabel('Markdown file').setInputFiles([
    { name: `range-${id}.epub`, mimeType: 'application/epub+zip', buffer: Buffer.from(epub(`Range ${id}`, 'Epstein, David', isbn13())) },
    { name: `tfs-${id}.mobi`, mimeType: 'application/x-mobipocket-ebook', buffer: Buffer.from(mobi(`Thinking ${id}`, 'Daniel Kahneman')) },
  ]);
  await expect(page.locator('[data-dropzone] [role=status]')).toContainText('2 added.');
  await expect(page.locator('tr', { hasText: `Range ${id}` })).toContainText('David Epstein');
  await expect(page.locator('tr', { hasText: `Thinking ${id}` })).toContainText('Daniel Kahneman');
  await page.getByRole('link', { name: `Range ${id}` }).click();
  await expect(page.locator('[data-notes-preview]')).toContainText('A book about range.');
});

test.describe('duplicates and covers', () => {
  test('same thing: ISBN decides, else title (subtitle and "The" ignored) and author', async () => {
    const { sameThing } = await import('../src/lib/object-logic');
    expect(sameThing({ title: 'Range', isbn: '978-0-7352-1448-4' }, { title: 'Other', isbn: '9780735214484' })).toBe(true);
    expect(sameThing({ title: 'Range', isbn: '9780735214484' }, { title: 'Range', isbn: '9780000000002' })).toBe(false);
    expect(sameThing({ title: 'The Mom Test: How to talk to customers', author: 'Rob Fitzpatrick' }, { title: 'Mom Test', author: 'Fitzpatrick, Rob' })).toBe(true);
    expect(sameThing({ title: 'Range', author: 'David Epstein' }, { title: 'Range', author: 'Someone Else' })).toBe(false);
    expect(sameThing({ title: 'Range' }, { title: 'Range', author: 'David Epstein' })).toBe(true);
  });
  test('cover: Open Library by ISBN, then search, then Google Books', async () => {
    const { findCover } = await import('../src/lib/covers');
    const res = (status: number, body?: unknown) => new Response(body ? JSON.stringify(body) : null, { status });
    const calls: string[] = [];
    const byIsbn = await findCover({ isbn: '978-0-7352-1448-4', title: 'Range' }, async (u) => { calls.push(u); return res(200); });
    expect(byIsbn?.url).toBe('https://covers.openlibrary.org/b/isbn/9780735214484-L.jpg');
    const bySearch = await findCover({ isbn: '9780735214484', title: 'Range', author: 'David Epstein' }, async (u) =>
      u.includes('/b/isbn/') ? res(404) : u.includes('search.json') ? res(200, { docs: [{ cover_i: 42, isbn: ['0735214484', '9780735214484'] }] }) : res(500));
    expect(bySearch).toMatchObject({ url: 'https://covers.openlibrary.org/b/id/42-L.jpg', isbn: '9780735214484' });
    const byGoogle = await findCover({ title: 'Range' }, async (u) =>
      u.includes('googleapis') ? res(200, { items: [{ volumeInfo: { imageLinks: { thumbnail: 'http://books.google.com/x?id=1&edge=curl' } } }] }) : res(200, { docs: [] }));
    expect(byGoogle?.url).toBe('https://books.google.com/x?id=1');
    expect(await findCover({ title: 'Nothing' }, async () => { throw new Error('offline'); })).toBeNull();
  });
  test('details: publisher, year and author come along, from Google Books when Open Library has none', async () => {
    const { findCover } = await import('../src/lib/covers');
    const res = (status: number, body?: unknown) => new Response(body ? JSON.stringify(body) : null, { status });
    const hit = await findCover({ title: 'Range' }, async (u) =>
      u.includes('search.json') ? res(200, { docs: [{ cover_i: 7, first_publish_year: 2019, author_name: ['David Epstein'] }] })
        : res(200, { items: [{ volumeInfo: { publisher: 'Riverhead', publishedDate: '2021-05-25', industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780735214484' }] } }] }));
    expect(hit).toMatchObject({ url: 'https://covers.openlibrary.org/b/id/7-L.jpg', year: 2019, author: 'David Epstein', publisher: 'Riverhead', isbn: '9780735214484' });
  });
});

test('importing the same book twice skips it; duplicates already there can be merged', async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  const id = uid();
  await page.goto('/types/book');
  const isbn = isbn13();
  const file = { name: `dup-${id}.epub`, mimeType: 'application/epub+zip', buffer: Buffer.from(epub(`Dup ${id}`, 'Jane Doe', isbn)) };
  await page.getByLabel('Markdown file').setInputFiles([file, { ...file, name: `dup-${id}-copy.epub` }]);
  await expect(page.locator('[data-dropzone] [role=status]')).toContainText(`1 added. 1 already there, skipped: dup-${id}-copy.epub.`);
  await expect(page.locator('tr', { hasText: `Dup ${id}` })).toHaveCount(1);
  // The ISBN went into its own property (migration 0010).
  await page.getByRole('link', { name: `Dup ${id}` }).click();
  await expect(page.getByLabel('ISBN', { exact: true })).toHaveValue(isbn);
  await expect(page.getByRole('button', { name: 'Find cover' })).toBeVisible();

  // Two made by hand with the same name show under Possible duplicates; merge them.
  for (const n of [`Twin ${id}`, `The twin ${id}`]) {
    await page.goto('/types/book');
    // Retry: the click does nothing until the page has hydrated.
    await expect(async () => {
      await page.locator('main').getByRole('button', { name: 'New book' }).first().click();
      await expect(page.getByLabel('Name of the new book')).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.getByLabel('Name of the new book').fill(n);
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Book name')).toHaveValue(n);
  }
  await page.goto('/types/book');
  const group = page.locator(`[data-dupe-group="Twin ${id}"]`);
  await expect(group).toContainText(`The twin ${id}`);
  await group.getByRole('button', { name: 'Merge into the first' }).click();
  await expect(page.locator(`[data-dupe-group="Twin ${id}"]`)).toHaveCount(0);
  await expect(page.locator('tr', { hasText: `win ${id}` })).toHaveCount(1);
});

test('Merge all folds every duplicate into the first', async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  const id = uid();
  // New book (by hand) doesn't check for duplicates, so this makes three of the same.
  for (let n = 0; n < 3; n++) {
    await page.goto('/types/book');
    await expect(async () => {
      await page.locator('main').getByRole('button', { name: 'New book' }).first().click();
      await expect(page.getByLabel('Name of the new book')).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.getByLabel('Name of the new book').fill(`Copy ${id}`);
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Book name')).toHaveValue(`Copy ${id}`);
  }
  await page.goto('/types/book');
  await expect(page.locator('tr', { hasText: `Copy ${id}` })).toHaveCount(3);
  // Retry the click until the page has hydrated; once all are merged the section goes away.
  await expect(async () => {
    const btn = page.getByRole('button', { name: /^Merge all \d+$/ });
    if (await btn.isVisible()) await btn.click();
    await expect(page.locator('tr', { hasText: `Copy ${id}` })).toHaveCount(1, { timeout: 3000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.locator(`[data-dupe-group="Copy ${id}"]`)).toHaveCount(0);
});
