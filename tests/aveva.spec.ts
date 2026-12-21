import { test, expect, type APIRequestContext } from '@playwright/test';
import { execFileSync } from 'node:child_process';

// The AVEVA docs MCP tools against a few topics seeded into the local aveva-docs database.
const SEED = `
DELETE FROM aveva_topics WHERE publication = 'zz-demo';
DELETE FROM aveva_publications WHERE slug = 'zz-demo';
INSERT INTO aveva_publications (slug, title, family, version, updated_at, topics, synced_at) VALUES ('zz-demo', 'Demo Application Server', 'System Platform', 'Demo 2026', '2026-12-01', 2, '2026-12-21');
INSERT INTO aveva_topics (id, publication, title, path, body, url, updated_at, synced_at) VALUES
  ('zz-demo/1', 'zz-demo', 'Configure redundant engines', 'Demo Application Server > Redundancy', '# Configure redundant engines\n\nA redundant engine pair fails over when the heartbeat stops.', 'https://docs.aveva.com/bundle/zz-demo/page/1.html', '2026-01-02', '2026-12-21'),
  ('zz-demo/2', 'zz-demo', 'Alarm shelving', 'Demo Application Server > Alarms', '# Alarm shelving\n\nShelve an alarm to hide it for a set time. Engines keep evaluating it.', 'https://docs.aveva.com/bundle/zz-demo/page/2.html', '2026-01-02', '2026-12-21');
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
