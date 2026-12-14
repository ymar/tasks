import { test, expect } from '@playwright/test';
import { zipSync, strToU8 } from 'fflate';
import { ebookToMarkdown, readEpub, readMobi } from '../src/lib/ebook';
import { parseMarkdownImport } from '../src/lib/object-logic';

const uid = () => 'e' + Math.random().toString(36).slice(2, 7).padEnd(5, '0');

function epub(title: string, author: string) {
  return zipSync({
    mimetype: strToU8('application/epub+zip'),
    'META-INF/container.xml': strToU8('<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
    'OEBPS/content.opf': strToU8(`<?xml version="1.0"?><package><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:title>${title}</dc:title><dc:creator opf:role="aut" opf:file-as="x">${author}</dc:creator><dc:creator opf:role="ill">Some Illustrator</dc:creator>
      <dc:description>&lt;p&gt;A book about &lt;b&gt;range&lt;/b&gt;.&lt;/p&gt;&lt;p&gt;Second para.&lt;/p&gt;</dc:description>
      <dc:publisher>Riverhead</dc:publisher><dc:date>2019-05-28</dc:date><dc:identifier opf:scheme="ISBN">978-0-7352-1448-4</dc:identifier>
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
    { name: `range-${id}.epub`, mimeType: 'application/epub+zip', buffer: Buffer.from(epub(`Range ${id}`, 'Epstein, David')) },
    { name: `tfs-${id}.mobi`, mimeType: 'application/x-mobipocket-ebook', buffer: Buffer.from(mobi(`Thinking ${id}`, 'Daniel Kahneman')) },
  ]);
  await expect(page.getByRole('status')).toContainText('2 added.');
  await expect(page.locator('tr', { hasText: `Range ${id}` })).toContainText('David Epstein');
  await expect(page.locator('tr', { hasText: `Thinking ${id}` })).toContainText('Daniel Kahneman');
  await page.getByRole('link', { name: `Range ${id}` }).click();
  await expect(page.locator('[data-notes-preview]')).toContainText('A book about range.');
});
