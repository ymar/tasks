import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addGoal } from '../actions';
import { doneBetween, goalCounts, listGoals, listWorkspaces, today, weekTasks } from '@/lib/db';
import { currentScope } from '@/lib/scope';
import { addDays, shortDate } from '@/lib/format';
import { formatMinutes } from '@/lib/duration';
import { goalColor } from '@/lib/goals';
import { localDate, mondayOf } from '@/lib/week';

export const dynamic = 'force-dynamic';

export default async function GoalsPage() {
  const t = await today();
  const monday = mondayOf(t);
  const scope = await currentScope();
  const [goals, counts, done, planned, wsList] = await Promise.all([
    listGoals(true, scope), goalCounts(), doneBetween(monday, addDays(monday, 6), scope), weekTasks(monday, scope), listWorkspaces(),
  ]);
  const workspaces = new Map(wsList.map((w) => [w.id, w]));
  const here = scope ? workspaces.get(scope) : undefined;
  const active = goals.filter((g) => !g.archived_at);
  const archived = goals.filter((g) => g.archived_at);

  // Where this week's finished time went.
  const spent = new Map<string, number>();
  for (const x of done) spent.set(x.goal_id ?? '', (spent.get(x.goal_id ?? '') ?? 0) + (x.estimate ?? 0));
  const total = [...spent.values()].reduce((a, b) => a + b, 0);
  const unlinked = spent.get('') ?? 0;

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Goals{here && <span className="font-normal text-muted-foreground"> · {here.name}</span>}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Link tasks to a goal on the task page, or type <code className="rounded bg-muted px-1">#goal</code> in a new task.</p>

      <form action={addGoal} className="mt-6 flex gap-2">
        <Input name="name" required autoComplete="off" maxLength={120} aria-label="New goal" placeholder="New goal…" className="h-9 min-w-0 flex-1" />
        {!scope && (
          <select name="workspace_id" aria-label="Workspace of the goal to add" defaultValue={wsList[0]?.id} className="h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm">
            {wsList.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        )}
        <Button type="submit" size="lg">Add</Button>
      </form>

      {active.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">No goals yet. A goal is something your tasks serve: a launch, hiring, health.</p>
      ) : (
        <ul className="mt-6 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {active.map((g) => {
            const c = counts.get(g.id);
            const mins = spent.get(g.id) ?? 0;
            const onWeek = planned.some((x) => x.goal_id === g.id && !x.done_at);
            return (
              <li key={g.id} data-goal={g.id} className="flex items-center gap-3 px-3.5 py-3">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${goalColor(g.color).dot}`} aria-hidden="true" />
                <Link href={`/goals/${g.id}`} className="min-w-0 flex-1 truncate text-[15px] font-medium hover:underline">{g.name}</Link>
                {!scope && <span className="shrink-0 text-xs text-muted-foreground">{workspaces.get(g.workspace_id)?.name}</span>}
                <span className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                  {mins > 0 && <span className="tabular-nums" title="Finished this week (estimates)">{formatMinutes(mins)} this week</span>}
                  {!onWeek && !mins && <span className="text-amber-600">nothing this week</span>}
                  <span className="tabular-nums">{c?.open ?? 0} open</span>
                  {c?.last_done && <span className="hidden sm:inline" title="Last finished">last {shortDate(localDate(c.last_done, undefined))}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {total > 0 && (
        <section aria-label="This week by goal" className="mt-8">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Finished this week, by goal</h2>
          <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label="Share of finished time per goal">
            {active.filter((g) => spent.get(g.id)).map((g) => (
              <div key={g.id} className={goalColor(g.color).dot} style={{ width: `${((spent.get(g.id) ?? 0) / total) * 100}%` }} title={`${g.name}: ${formatMinutes(spent.get(g.id) ?? 0)}`} />
            ))}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {formatMinutes(total)} of estimated work finished{unlinked ? `, ${formatMinutes(unlinked)} of it not on any goal` : ''}.
          </p>
        </section>
      )}

      {archived.length > 0 && (
        <details className="mt-8">
          <summary className="cursor-pointer text-sm text-muted-foreground">Archived goals ({archived.length})</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {archived.map((g) => <li key={g.id}><Link href={`/goals/${g.id}`} className="text-muted-foreground hover:underline">{g.name}</Link></li>)}
          </ul>
        </details>
      )}
    </>
  );
}
