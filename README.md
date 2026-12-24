# Tasks

A calm, single-user task list. Next.js 16 on Cloudflare Workers (OpenNext adapter), D1 for storage, Tailwind 4.

- Views: Today, Week (next seven days), Inbox, Scheduled, Done. Tick, move (today, tomorrow, someday), edit, delete.
- Repeating tasks: type "every day / weekday / week / month / year" in the title, or set Repeat on the edit page. Ticking moves the date on instead of finishing the task.
- Quick add understands the title: `Call Julie !! friday 2pm 30m` sets priority, date, time and estimate.
- Weekly planning: a Week board (Mon–Fri, weekend, unplanned) with an intention line and planned hours per day against capacity. Goals that tasks serve (`#goal` in quick add), "Wrap up today" and a rollover that count how often a task was pushed on, a weekly Review (time per goal, what's still open, what you keep pushing), an Archive of past weeks, Search, and a Ctrl+K command palette.
- Workspaces: Personal and Work. The switcher at the top of the sidebar shows one or all; `@work` in quick add files a task there, and a task with a goal follows the goal. The week board's capacity always counts every workspace, because the hours are shared. Search looks everywhere.
- Goal tree: yearly goals, quarterly goals under them, and monthly milestones under those (Goals, with a year switcher; in December it opens on next year). Tasks can link to any level, and finished work rolls up the tree in the weekly review and on every goal's page.
- Measurable goals: a quarterly goal can have a start, target and unit. Update its value on the Quarter page (`/plan`) or its own page; a bar shows how far it is and whether it keeps pace with the quarter. A month (`/plan/2027-03`) is the monthly check: weeks reviewed, priorities done, what moved per goal, milestones. In the last two weeks of a quarter its page asks for a score from 0 to 1 per goal, suggested from the numbers, and can carry an unfinished goal into the next quarter with its open tasks. A yearly goal shows the average of its scores.
- Weekly priorities: three to five per week on the week board, each tied to a goal, showing how the week's tasks under that goal stand. Today shows them above the day, and the review shows which were done and which were missed.
- Reminders: a task with a time sends a notification to your phone or computer when that time comes (Settings, Reminders). On an iPhone, first add the app to the Home Screen. A cron trigger runs every minute and sends Web Push; the push keys are made on first use and kept in D1.
- Objects, like Capacities: typed things besides tasks (People, Organizations, Meetings, Projects, Books to start, add your own under Object types), each type with its own properties (text, number, date, checkbox, choice, URL, link to other objects). Create one with Ctrl+Shift+N or "+ New" (pick a type, name it), a type's "+" in the sidebar, "New meeting" in Ctrl+K, or inline: `/meeting/Weekly standup/` in a task title or any notes makes or finds it and links it. Objects link to each other and to tasks, and every object page shows its tasks and what links to it.
- No auth code. Put Cloudflare Access in front before exposing it.

## Develop

```bash
npm install
npm run db:migrate   # local D1 (wrangler state in .wrangler/)
npm run dev          # http://localhost:3100
npm test             # Playwright: fresh local D1, next dev, tests/
```

## Deploy

```bash
npx wrangler d1 create tasks-db      # then put the database_id in wrangler.jsonc
npx wrangler d1 migrations apply tasks-db --remote   # before deploying code that needs a new migration
npm run build && npx wrangler deploy
```

Task logic (`src/lib/task-logic.ts`, `duration.ts`, `format.ts`) is shared with the knowledgebase app.

## MCP server

`https://tasks.ymar.nl/mcp` is a remote MCP server (Streamable HTTP), so Claude can list, add, change and complete tasks, read goals, and read or update the week plan. Tools live in `src/lib/mcp-tools.ts`; the endpoint is `src/app/mcp/route.ts`.

Login is OAuth 2.1, served by the Worker itself (`src/worker`, using `@cloudflare/workers-oauth-provider`). The authorize page stays behind Cloudflare Access, so connecting means signing in to Access and clicking Allow. The Worker reads who signed in from Worker-level Access (`ctx.access`), or else verifies the Access JWT against `ACCESS_AUD`. Tokens and client registrations live in the `OAUTH_KV` KV namespace.

One-time setup:

1. **Let MCP clients past Access on the OAuth paths.** Zero Trust > Access controls > Applications > Add > Self-hosted. Destinations: `tasks.ymar.nl/mcp`, `tasks.ymar.nl/oauth`, `tasks.ymar.nl/.well-known`. One policy, action **Bypass**, include **Everyone**. Don't add `/authorize`: that one must stay behind the normal login. A hostname app takes precedence over the Worker-level Access app, and the Worker checks the OAuth token on `/mcp` itself.
2. Only if the login ever moves from Worker-level Access to a hostname-based Access app: give the Worker that app's AUD tag with `npx.cmd wrangler secret put ACCESS_AUD`.
3. In Claude: Settings > Connectors > Add custom connector, URL `https://tasks.ymar.nl/mcp`. Claude Code: `claude mcp add --transport http tasks https://tasks.ymar.nl/mcp`.

The MCP server only answers on `MCP_ORIGIN` (wrangler.jsonc), not on workers.dev. Under `npm run dev` the `/mcp` route is open on localhost for testing, e.g. with `npx @modelcontextprotocol/inspector`.

### AVEVA docs library

`search_aveva_docs`, `get_aveva_topic` and `list_aveva_publications` read a private copy of docs.aveva.com in a second D1 database, `aveva-docs` (binding `AVEVA_DB`, schema in `migrations-aveva/`, full-text search with FTS5). It is separate so tasks-db stays small and its plain `wrangler d1 export` keeps working. The app never writes to it: the `sync_api.js` and `load_d1.js` scripts in the AVEVA_Articles repo fill it. Schema changes: `npx wrangler d1 migrations apply aveva-docs --remote`.
