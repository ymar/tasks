import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import TaskRow from '../task-row';
import { listGoals, listWorkspaces, searchTasks, today } from '@/lib/db';
import { isIsoDay } from '@/lib/format';
import { subtree } from '@/lib/rollup';
import { GoalOptions } from '../goal-options';

export const dynamic = 'force-dynamic';

type Params = { q?: string; goal?: string; workspace?: string; status?: string; from?: string; to?: string };

export default async function SearchPage({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const q = (p.q ?? '').trim().slice(0, 200);
  const status = p.status === 'open' || p.status === 'done' ? p.status : '';
  const from = p.from && isIsoDay(p.from) ? p.from : '';
  const to = p.to && isIsoDay(p.to) ? p.to : '';
  // Search looks in every workspace, whatever the switcher says, so nothing is ever unfindable.
  const [goalList, wsList, t] = await Promise.all([listGoals(true), listWorkspaces(), today()]);
  const goal = goalList.some((g) => g.id === p.goal) ? p.goal! : '';
  const workspace = wsList.some((w) => w.id === p.workspace) ? p.workspace! : '';
  const asked = !!(q || goal || workspace || status || from || to);
  // A goal includes everything under it.
  const results = asked ? await searchTasks({ q, goals: goal ? [...subtree(goal, goalList)] : undefined, workspace, status, from, to }) : [];
  const goals = new Map(goalList.map((g) => [g.id, g]));
  const workspaces = new Map(wsList.map((w) => [w.id, w]));
  const select = 'h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm';

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Search</h1>
      <form method="get" action="/search" className="mt-6 space-y-3" role="search">
        <div className="flex gap-2">
          <Input name="q" type="search" defaultValue={q} autoFocus autoComplete="off" aria-label="Search tasks" placeholder="Words in a title or notes…" className="h-9 min-w-0 flex-1" />
          <Button type="submit" size="lg">Search</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select name="goal" defaultValue={goal} aria-label="Goal" className={select}>
            <option value="">Any goal</option>
            <GoalOptions goals={goalList} />
          </select>
          <select name="workspace" defaultValue={workspace} aria-label="Workspace" className={select}>
            <option value="">Any workspace</option>
            {wsList.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          <select name="status" defaultValue={status} aria-label="Status" className={select}>
            <option value="">Open and done</option>
            <option value="open">Open</option>
            <option value="done">Done</option>
          </select>
          <label className="flex items-center gap-1.5 text-muted-foreground">From <Input type="date" name="from" defaultValue={from} className="h-8 w-auto" /></label>
          <label className="flex items-center gap-1.5 text-muted-foreground">to <Input type="date" name="to" defaultValue={to} className="h-8 w-auto" /></label>
        </div>
      </form>

      {asked && (
        results.length === 0 ? (
          <p className="mt-8 rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">Nothing matches.</p>
        ) : (
          <>
            <p className="mt-6 mb-1.5 text-xs text-muted-foreground">{results.length === 100 ? 'First 100 matches, most recently touched first' : `${results.length} ${results.length === 1 ? 'match' : 'matches'}, most recently touched first`}</p>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{results.map((x) => <TaskRow key={x.id} task={x} today={t} goal={x.goal_id ? goals.get(x.goal_id) : undefined} workspace={workspace ? undefined : workspaces.get(x.workspace_id)} />)}</ul>
          </>
        )
      )}
    </>
  );
}
