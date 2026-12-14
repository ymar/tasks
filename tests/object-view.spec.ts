import { test, expect } from '@playwright/test';
import { applyView, paramsFromQuery, parseView, viewQuery, type LinkMap } from '../src/lib/object-view';

const uid = () => 'v' + Math.random().toString(36).slice(2, 7).padEnd(5, '0');

test.describe('view logic', () => {
  const o = (id: string, title: string, props: Record<string, unknown>, created = '2026-01-01') =>
    ({ id, title, notes: '', props, created_at: `${created}T00:00:00Z`, updated_at: `${created}T00:00:00Z` });
  const books = [
    o('a', 'Range', { rating: 4, status: 'Read', author: 'David Epstein' }, '2026-03-01'),
    o('b', 'Deep Work', { rating: 5, status: 'Reading', author: 'Cal Newport' }, '2026-02-01'),
    o('c', 'Atomic Habits', { status: 'Read' }, '2026-01-01'),
  ];
  const props = [{ id: 'rating', kind: 'number' as const }, { id: 'status', kind: 'select' as const }, { id: 'author', kind: 'text' as const }, { id: 'org', kind: 'object' as const }];
  const links: LinkMap = new Map([['a', new Map([['org', [{ id: 'x', title: 'Riverhead' }]]])]]);
  const run = (q: string) => applyView(books, parseView(paramsFromQuery(q)), props, links).map((b) => b.id);

  test('sort by name, number (empties last either way), created', () => {
    expect(run('sort=title&dir=asc')).toEqual(['c', 'b', 'a']);
    expect(run('sort=rating&dir=desc')).toEqual(['b', 'a', 'c']);
    expect(run('sort=rating&dir=asc')).toEqual(['a', 'b', 'c']);
    expect(run('')).toEqual(['a', 'b', 'c']);
  });
  test('filters and search', () => {
    expect(run('f=status~is~Read&sort=title&dir=asc')).toEqual(['c', 'a']);
    expect(run('f=rating~gte~5')).toEqual(['b']);
    expect(run('f=rating~empty~')).toEqual(['c']);
    expect(run('f=author~has~cal')).toEqual(['b']);
    expect(run('f=org~is~x')).toEqual(['a']);
    expect(run('f=org~has~river')).toEqual(['a']);
    expect(run('f=created~lte~2026-02-01&sort=title&dir=asc')).toEqual(['c', 'b']);
    expect(run('q=deep')).toEqual(['b']);
  });
  test('query round trip leaves defaults out', () => {
    const v = parseView(paramsFromQuery('view=gallery&f=status~is~A~B&sort=title'));
    expect(v.filters[0]).toEqual({ p: 'status', op: 'is', v: 'A~B' });
    expect(viewQuery(v)).toBe('sort=title&view=gallery&f=status%7Eis%7EA%7EB');
  });
});

test('search, filter, sort and gallery on Books; the type remembers it', async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  const id = uid();
  await page.goto('/types/book');
  await page.getByLabel('Markdown file').setInputFiles([
    { name: `a-${id}.md`, mimeType: 'text/markdown', buffer: Buffer.from(`---\ntitle: Alpha ${id}\nauthor: Ann ${id}\n---\nx`) },
    { name: `b-${id}.md`, mimeType: 'text/markdown', buffer: Buffer.from(`---\ntitle: Beta ${id}\nauthor: Bob ${id}\n---\nx`) },
  ]);
  await expect(page.locator('[data-dropzone] [role=status]')).toContainText('2 added.');

  await page.getByLabel('Search').fill(id);
  await expect(page.locator('tr[data-object]')).toHaveCount(2);
  await page.getByLabel('Sort by').selectOption({ label: 'Name' });
  await expect(page).toHaveURL(/sort=title/);
  await page.getByRole('button', { name: /switch to/ }).click();
  await expect(page.locator('tr[data-object]').first()).toContainText(`Alpha ${id}`);

  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByLabel('Filter on').selectOption({ label: 'Author' });
  await page.getByLabel('Condition').selectOption({ label: 'contains' });
  await page.getByLabel('Value').fill(`Bob ${id}`);
  await page.getByRole('button', { name: 'Add filter' }).click();
  await expect(page.locator('[data-filter]')).toHaveText(`Author contains Bob ${id}`);
  await expect(page.locator('tr[data-object]')).toHaveCount(1);
  await expect(page.locator('[data-view-count]')).toContainText('1 of');

  await page.getByRole('button', { name: 'Gallery' }).click();
  await expect(page.locator('[data-layout=gallery] li')).toHaveCount(1);
  await expect(page.locator('[data-layout=gallery]')).toContainText(`Beta ${id}`);

  // Opening Books again, without anything in the URL, brings the same view back.
  await page.waitForTimeout(500);
  await page.goto('/types/book');
  await expect(page.locator('[data-layout=gallery] li')).toHaveCount(1);
  await expect(page.locator('[data-filter]')).toHaveText(`Author contains Bob ${id}`);

  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.locator('[data-layout=table]')).toBeVisible();
  await page.waitForTimeout(500);
  await page.goto('/types/book');
  await expect(page.locator('[data-filter]')).toHaveCount(0);
});

test('row actions: rename and delete from the ⋯ menu, select several and delete them', async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  const id = uid();
  await page.goto('/types/book');
  await page.getByLabel('Markdown file').setInputFiles(['One', 'Two', 'Three', 'Four'].map((n) => (
    { name: `${n}-${id}.md`, mimeType: 'text/markdown', buffer: Buffer.from(`# ${n} ${id}\n\nx`) })));
  await expect(page.locator('[data-dropzone] [role=status]')).toContainText('4 added.');
  const row = (n: string) => page.locator('tr[data-object]', { hasText: `${n} ${id}` });

  await page.getByRole('button', { name: `Actions: One ${id}` }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await page.getByLabel(`New name for One ${id}`).fill(`Uno ${id}`);
  await page.keyboard.press('Enter');
  await expect(row('Uno')).toHaveCount(1);

  await page.getByRole('button', { name: `Actions: Two ${id}` }).click();
  await page.getByRole('menuitem', { name: 'Delete…' }).click();
  await page.getByRole('button', { name: `Confirm delete Two ${id}` }).click();
  await expect(row('Two')).toHaveCount(0);

  await page.getByLabel(`Select Three ${id}`).check();
  await page.getByLabel(`Select Four ${id}`).check();
  await expect(page.locator('[data-selection-bar]')).toContainText('2 selected');
  await page.getByRole('button', { name: 'Delete selected' }).click();
  await page.locator('[data-selection-bar]').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row('Three')).toHaveCount(0);
  await expect(row('Four')).toHaveCount(0);
  await expect(row('Uno')).toHaveCount(1);
  await expect(page.locator('[data-selection-bar]')).toHaveCount(0);
});

test('object page: Save stays on screen with long notes, and Ctrl+S saves', async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  const id = uid();
  await page.goto('/types/book');
  await page.getByLabel('Markdown file').setInputFiles({ name: `long-${id}.md`, mimeType: 'text/markdown', buffer: Buffer.from(`# Long ${id}\n\n` + 'A paragraph of notes.\n\n'.repeat(400)) });
  await page.waitForURL(/\/o\//);
  await page.setViewportSize({ width: 1280, height: 700 });
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeInViewport();
  await page.getByLabel('Book name').fill(`Longer ${id}`);
  await page.keyboard.press('Control+s');
  await expect(page.locator('[data-save-bar] [role=status]')).toHaveText('Saved.');
  await expect(page.getByLabel('Book name')).toHaveValue(`Longer ${id}`);
});
