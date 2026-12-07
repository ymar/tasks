# Tasks

A calm, single-user task list. Next.js 16 on Cloudflare Workers (OpenNext adapter), D1 for storage, Tailwind 4.

- Views: Today, Week (next seven days), Inbox, Scheduled, Done. Tick, move (today, tomorrow, someday), edit, delete.
- Repeating tasks: type "every day / weekday / week / month / year" in the title, or set Repeat on the edit page. Ticking moves the date on instead of finishing the task.
- Quick add understands the title: `Call Julie !! friday 2pm 30m` sets priority, date, time and estimate.
- Weekly planning: a Week board (Mon–Fri, weekend, unplanned) with an intention line and planned hours per day against capacity. Goals that tasks serve (`#goal` in quick add), "Wrap up today" and a rollover that count how often a task was pushed on, a weekly Review (time per goal, what's still open, what you keep pushing), an Archive of past weeks, Search, and a Ctrl+K command palette.
- Workspaces: Personal and Work. The switcher at the top of the sidebar shows one or all; `@work` in quick add files a task there, and a task with a goal follows the goal. The week board's capacity always counts every workspace, because the hours are shared. Search looks everywhere.
- Goal tree: yearly goals, quarterly goals under them, and monthly milestones under those (Goals, with a year switcher; in December it opens on next year). Tasks can link to any level, and finished work rolls up the tree in the weekly review and on every goal's page.
- Weekly priorities: three to five per week on the week board, each tied to a goal, showing how the week's tasks under that goal stand. Today shows them above the day, and the review shows which were done and which were missed.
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
