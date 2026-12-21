import { test, expect, type APIRequestContext } from '@playwright/test';
import { execFileSync } from 'node:child_process';

// The AVEVA docs MCP tools against a few topics seeded into the local aveva-docs database.
const SEED = `
DELETE FROM aveva_topics WHERE publication = 'zz-demo';
DELETE FROM aveva_publications WHERE slug IN ('zz-demo', 'zz-intouch');
INSERT INTO aveva_publications (slug, title, family, version, updated_at, topics, synced_at) VALUES
  ('zz-demo', 'Demo Application Server', 'System Platform', 'Demo 2026', '2026-12-01', 2, '2026-12-21'),
  ('zz-intouch', 'AVEVA™ InTouch HMI', 'System Platform', 'InTouch HMI 2023 R2 SP2', '2026-12-01', 0, '2026-12-21');
INSERT INTO aveva_topics (id, publication, title, path, body, url, updated_at, synced_at) VALUES
  ('zz-demo/1', 'zz-demo', 'Configure redundant engines', 'Demo Application Server > Redundancy', '# Configure redundant engines\n\nA redundant engine pair fails over when the heartbeat stops.', 'https://docs.aveva.com/bundle/zz-demo/page/1.html', '2026-01-02', '2026-12-21'),
  ('zz-demo/2', 'zz-demo', 'Alarm shelving', 'Demo Application Server > Alarms', '# Alarm shelving\n\nShelve an alarm to hide it for a set time. Engines keep evaluating it.\n\n| Setting | Value |\n| --- | --- |\n| Max shelve time | 8 h |\n\n<script>alert(1)</script>', 'https://docs.aveva.com/bundle/zz-demo/page/2.html', '2026-01-02', '2026-12-21');
`;

test.beforeAll(() => {
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'aveva-docs', '--local', '--command', SEED], { stdio: 'ignore' });
});

async function call(request: APIRequestContext, name: string, args: Record<string, unknown>) {
  const res = await request.post('/mcp', {
    headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
  });
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  const content = body.result.content[0].text as string;
  return { isError: !!body.result.isError, text: content, json: () => JSON.parse(content) };
}

test('search_aveva_docs ranks title matches first and filters by family', async ({ request }) => {
  const r = (await call(request, 'search_aveva_docs', { query: 'redundant engine' })).json();
  expect(r.results[0]).toMatchObject({ id: 'zz-demo/1', publication_title: 'Demo Application Server', family: 'System Platform', path: 'Demo Application Server > Redundancy' });
  expect(r.results[0].snippet).toContain('**');

  // "engines" is in both topics; the one with it in the title wins.
  const both = (await call(request, 'search_aveva_docs', { query: 'engines' })).json();
  expect(both.results.map((x: { id: string }) => x.id)).toEqual(['zz-demo/1', 'zz-demo/2']);

  // No topic has every word: falls back to any word.
  const any = (await call(request, 'search_aveva_docs', { query: 'shelving quantum' })).json();
  expect(any.results.map((x: { id: string }) => x.id)).toEqual(['zz-demo/2']);

  // Punctuation and FTS operators are taken literally, not as syntax.
  const odd = await call(request, 'search_aveva_docs', { query: 'alarm AND "NEAR( OPC-UA' });
  expect(odd.isError).toBe(false);

  const pi = (await call(request, 'search_aveva_docs', { query: 'alarm', family: 'PI' })).json();
  expect(pi.results).toEqual([]);
});

test('get_aveva_topic returns the full Markdown; unknown ids are a readable error', async ({ request }) => {
  const t = (await call(request, 'get_aveva_topic', { id: 'zz-demo/2' })).json();
  expect(t.body).toContain('Shelve an alarm');
  expect(t.url).toBe('https://docs.aveva.com/bundle/zz-demo/page/2.html');

  const missing = await call(request, 'get_aveva_topic', { id: 'zz-demo/999' });
  expect(missing.isError).toBe(true);
  expect(missing.text).toContain('search_aveva_docs');

  const pubs = (await call(request, 'list_aveva_publications', {})).json();
  expect(pubs.publications).toContainEqual(expect.objectContaining({ slug: 'zz-demo', topics: 2 }));
});

test('AVEVA type: one object per publication, with its topics to browse, search and read', async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto('/types/aveva');
  // Named from title + version, without the brand.
  await expect(page.getByRole('link', { name: 'InTouch HMI 2023 R2 SP2', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Demo Application Server 2026', exact: true }).click();
  await expect(page.getByTestId('object-type')).toHaveText('AVEVA publication');
  await expect(page.locator('[data-prop="Topics"] input')).toHaveValue('2');

  // Browse in table-of-contents order.
  const topics = page.getByRole('list', { name: 'Topics' });
  await expect(topics.locator('[data-topic]')).toHaveText([/Configure redundant engines/, /Alarm shelving/]);

  // Search within the publication, then read a topic.
  await page.getByLabel('Search this publication').fill('shelve');
  await page.getByLabel('Search this publication').press('Enter');
  const hits = page.getByRole('list', { name: 'Matching topics' });
  await expect(hits.locator('[data-topic]')).toHaveCount(1);
  await hits.getByRole('link', { name: 'Alarm shelving' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Alarm shelving' })).toBeVisible();
  const body = page.locator('[data-topic-body]');
  await expect(body.getByRole('cell', { name: '8 h' })).toBeVisible();
  await expect(body).toContainText('<script>alert(1)</script>'); // raw HTML shows as text
  await page.getByRole('link', { name: /Demo Application Server 2026/ }).click();
  await expect(page).toHaveURL(/\/o\/aveva-zz-demo/);
});
