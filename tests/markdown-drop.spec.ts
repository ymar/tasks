import { test, expect } from '@playwright/test';
import { parseMarkdownImport } from '../src/lib/object-logic';

const uid = () => 'm' + Math.random().toString(36).slice(2, 7).padEnd(5, '0');

test.describe('markdown import parsing', () => {
  test('front matter wins', () => {
    const m = parseMarkdownImport('---\ntitle: "Deep Work"\nauthor: Cal Newport\n---\n# Highlights\n> Focus.', 'x.md');
    expect(m.title).toBe('Deep Work');
    expect(m.fields.author).toBe('Cal Newport');
    expect(m.body).toBe('# Highlights\n> Focus.');
  });
  test('Readwise style: heading is the title, Author line with a wiki link', () => {
    const m = parseMarkdownImport('# The Mom Test\n\n## Metadata\n- Author: [[Rob Fitzpatrick]]\n- Full Title: The Mom Test\n\n## Highlights\n- Ask about the past.', 'mom.md');
    expect(m.title).toBe('The Mom Test');
    expect(m.fields.author).toBe('Rob Fitzpatrick');
    expect(m.body.startsWith('## Metadata')).toBe(true);
  });
  test('"**Author:** Name" (colon inside the bold) gives a clean author', () => {
    expect(parseMarkdownImport('# Customer 360\n\n**Author:** Martin Kihn\n\ntext', 'c.md').fields.author).toBe('Martin Kihn');
    expect(parseMarkdownImport('# X\n\n**Author:** Larson, Will\n', 'x.md').fields.author).toBe('Will Larson');
  });
  test('author names get tidied', async () => {
    const { cleanAuthors } = await import('../src/lib/object-logic');
    expect(cleanAuthors('** Bullock, Chester; Pollard, Mark; Bullock, Chester')).toBe('Chester Bullock, Mark Pollard');
    expect(cleanAuthors('Bungay Stanier, Michael')).toBe('Michael Bungay Stanier');
    expect(cleanAuthors('Fields, David A.')).toBe('David A. Fields');
    expect(cleanAuthors('Greg Gifford and Jason Hanshaw')).toBe('Greg Gifford, Jason Hanshaw');
    expect(cleanAuthors('George Westerman, Didier Bonnet, Andrew McAfee')).toBe('George Westerman, Didier Bonnet, Andrew McAfee');
    expect(cleanAuthors('Stefanie Sword - Williams')).toBe('Stefanie Sword-Williams');
    expect(cleanAuthors('Jeffrey K. Liker;')).toBe('Jeffrey K. Liker');
    expect(cleanAuthors('JOHN SMITH (Editor)')).toBe('John Smith');
    expect(cleanAuthors('Jacco van der Kooij')).toBe('Jacco van der Kooij');
  });
  test('no heading: the file name', () => {
    expect(parseMarkdownImport('just notes', 'thinking_fast-and-slow.md').title).toBe('thinking fast and slow');
  });
});

test('drop a markdown file on Books: a new book with author and formatted notes; add more to it', async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  const id = uid();
  await page.goto('/types/book');
  await page.getByLabel('Markdown file').setInputFiles({
    name: `book-${id}.md`, mimeType: 'text/markdown',
    buffer: Buffer.from(`# Range ${id}\n\n## Metadata\n- Author: [[David Epstein]]\n\n## Highlights\n> Breadth beats early specialisation.\n`),
  });
  await expect(page.getByLabel('Book name')).toHaveValue(`Range ${id}`);
  await expect(page.getByLabel('Author', { exact: true })).toHaveValue('David Epstein');
  const preview = page.locator('[data-notes-preview]');
  await expect(preview.locator('blockquote')).toContainText('Breadth beats early specialisation.');
  await expect(preview.locator('h2', { hasText: 'Highlights' })).toBeVisible();

  // Paste more onto the same book: it lands at the end of the notes.
  await page.getByRole('button', { name: 'Paste markdown' }).click();
  await page.getByLabel('Markdown to add').fill('## Chapter 2\n- **Kind** learning environments');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(preview.locator('strong', { hasText: 'Kind' })).toBeVisible();
  await expect(preview).not.toContainText('Untitled');
  await expect(preview).not.toContainText('[[');
  await expect(preview.locator('blockquote')).toContainText('Breadth');

  // Edit shows the raw text, and saving keeps it.
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('textbox', { name: 'Notes', exact: true })).toHaveValue(/## Chapter 2/);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[data-notes-preview] h2', { hasText: 'Chapter 2' })).toBeVisible();

  await page.goto('/types/book');
  await expect(page.locator('tr', { hasText: `Range ${id}` })).toContainText('David Epstein');
});

test('a batch with a whole book (several MB of markdown) imports every file and shows progress', async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  const id = uid();
  await page.goto('/types/book');
  const big = `# Whole ${id}\n\n**Author:** Some One\n\n` + 'A long chapter of text. '.repeat(120_000); // ~2.9 MB
  const files = [
    { name: `a-${id}.md`, mimeType: 'text/markdown', buffer: Buffer.from(`# First ${id}\n\nShort.`) },
    { name: `b-${id}.md`, mimeType: 'text/markdown', buffer: Buffer.from(big) },
    { name: `c-${id}.md`, mimeType: 'text/markdown', buffer: Buffer.from(`# Last ${id}\n\nShort.`) },
  ];
  await page.getByLabel('Markdown file').setInputFiles(files);
  await expect(page.locator('[data-dropzone] [role=status]')).toContainText('3 added.', { timeout: 30_000 });
  for (const t of [`First ${id}`, `Whole ${id}`, `Last ${id}`]) await expect(page.locator('tr', { hasText: t })).toHaveCount(1);
});

test('Enrich all walks through the books one by one and reports back', async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto('/types/book');
  await page.getByLabel('Markdown file').setInputFiles({ name: `e-${uid()}.md`, mimeType: 'text/markdown', buffer: Buffer.from(`# Enrich ${uid()}\n\nx`) });
  await expect(async () => {
    await page.getByRole('button', { name: 'Enrich all' }).click();
    await expect(page.locator('[data-enrich-status]')).toContainText(/Done\. Added details to 0 of \d+|already have/, { timeout: 2000 });
  }).toPass({ timeout: 30_000 });
});
