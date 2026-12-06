# Tasks

A calm, single-user task list. Next.js 16 on Cloudflare Workers (OpenNext adapter), D1 for storage, Tailwind 4.

- Views: Today, Week (next seven days), Inbox, Scheduled, Done. Tick, move (today, tomorrow, someday), edit, delete.
- Repeating tasks: type "every day / weekday / week / month / year" in the title, or set Repeat on the edit page. Ticking moves the date on instead of finishing the task.
- Quick add understands the title: `Call Julie !! friday 2pm 30m` sets priority, date, time and estimate.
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
npx wrangler d1 migrations apply tasks-db --remote
npm run cf:build && npx wrangler deploy
```

Task logic (`src/lib/task-logic.ts`, `duration.ts`, `format.ts`) is shared with the knowledgebase app.
