import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addGoal } from '../actions';
import { GoalStatus, METRIC_ERRORS, MetricFields } from '../goal-progress';
import { doneBetween, goalCounts, listGoals, listWorkspaces, today, weekTasks, type Goal } from '@/lib/db';
import { addDays, shortDate } from '@/lib/format';
import { formatMinutes } from '@/lib/duration';
import { goalColor } from '@/lib/goals';
import { childPeriods, periodLabel, periodsOfDay, planningYear, yearOf } from '@/lib/period';
import { averageScore, formatScore, isReached } from '@/lib/progress';
import { rollup, subtree } from '@/lib/rollup';
import { currentScope } from '@/lib/scope';
import { localDate, mondayOf } from '@/lib/week';

export const dynamic = 'force-dynamic';

const ERRORS: Record<string, string> = {
  ...METRIC_ERRORS,
  period: 'Pick when the goal is for.',
  parent: 'That goal can’t go there: a quarterly goal sits under a yearly goal of the same year, a milestone under a quarterly goal of its quarter.',
};

export default async function GoalsPage({ searchParams }: { searchParams: Promise<{ year?: string; error?: string }> }) {
  const p = await searchParams;
  const t = await today();
  const year = p.year && /^\d{4}$/.test(p.year) ? p.year : planningYear(t);
  const monday = mondayOf(t);
  const scope = await currentScope();
  const [all, counts, done, planned, wsList] = await Promise.all([
    listGoals(true, scope), goalCounts(), doneBetween(monday, addDays(monday, 6), scope), weekTasks(monday, scope), listWorkspaces(),
  ]);
  const workspaces = new Map(wsList.map((w) => [w.id, w]));
  const here = scope ? workspaces.get(scope) : undefined;
  const goals = all.filter((g) => yearOf(g.period) === year);
  const active = goals.filter((g) => !g.archived_at);
  const archived = goals.filter((g) => g.archived_at);
  const roots = active.filter((g) => g.level === 'year');
  const loose = active.filter((g) => g.level !== 'year' && !active.some((x) => x.id === g.parent_id));
  const kids = (g: Goal) => active.filter((x) => x.parent_id === g.id);

  // This week's finished time, rolled up the tree, and what's open under each goal.
  const week = rollup(all, done);
  const openUnder = (g: Goal) => [...subtree(g.id, all)].reduce((n, id) => n + (counts.get(id)?.open ?? 0), 0);
  const plannedUnder = (g: Goal) => { const ids = subtree(g.id, all); return planned.some((x) => x.goal_id && ids.has(x.goal_id) && !x.done_at); };
  const now = periodsOfDay(t);
  const total = done.reduce((n, x) => n + (x.estimate ?? 0), 0);
  const unlinked = done.filter((x) => !x.goal_id).reduce((n, x) => n + (x.estimate ?? 0), 0);
  const thisYear = year === yearOf(t);

  const stats = (g: Goal) => {
    const mins = week.get(g.id)?.total.minutes ?? 0;
    const last = counts.get(g.id)?.last_done;
    // Only goals that run now can miss a week.
    const running = Object.values(now).includes(g.period) && !g.closed_at && !isReached(g);
    const average = g.level === 'year' ? averageScore(kids(g)) : null;
    return (
      <span className="flex w-full flex-wrap items-center gap-x-3 pl-5 text-xs text-muted-foreground sm:w-auto sm:shrink-0 sm:pl-0">
        {!scope && g.level === 'year' && <span>{workspaces.get(g.workspace_id)?.name}</span>}
        <GoalStatus goal={g} today={t} />
        {average !== null && <span className="tabular-nums text-foreground" title="Average of its scored quarterly goals, 0 to 1">scored {formatScore(average)}</span>}
        {mins > 0 && <span className="tabular-nums" title="Finished this week, including everything under it (estimates)">{formatMinutes(mins)} this week</span>}
        {running && !mins && !plannedUnder(g) && <span className="text-amber-600">nothing this week</span>}
        <span className="tabular-nums">{openUnder(g)} open</span>
        {last && <span className="hidden sm:inline" title="Last finished">last {shortDate(localDate(last, undefined))}</span>}
      </span>
    );
  };
  const line = (g: Goal, depth: number, label?: string) => (
    <li key={g.id} data-goal={g.id} data-level={g.level} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5 pr-3.5 sm:flex-nowrap" style={{ paddingLeft: `${0.875 + depth * 1.5}rem` }}>
      <span className={`shrink-0 rounded-full ${goalColor(g.color).dot} ${depth ? 'h-2 w-2' : 'h-2.5 w-2.5'}`} aria-hidden="true" />
      {label && <span className="w-16 shrink-0 text-xs text-muted-foreground">{label}</span>}
      <Link href={`/goals/${g.id}`} className={`min-w-0 flex-1 truncate hover:underline ${depth ? 'text-sm' : 'text-[15px] font-medium'}`}>{g.name}</Link>
      {stats(g)}
    </li>
  );
  const branch = (g: Goal, depth: number): React.ReactNode[] => [
    line(g, depth, g.level === 'year' ? undefined : periodLabel(g.period, false)),
    ...kids(g).flatMap((k) => branch(k, depth + 1)),
  ];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Goals {year}{here && <span className="font-normal text-muted-foreground"> · {here.name}</span>}</h1>
        <nav aria-label="Years" className="flex items-center gap-1">
          {childPeriods(year).map((q) => <Button key={q} variant="outline" size="sm" nativeButton={false} render={<Link href={`/plan/${q}`} />}>{periodLabel(q, false)}</Button>)}
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={`/goals?year=${Number(year) - 1}`} />}>← {Number(year) - 1}</Button>
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={`/goals?year=${Number(year) + 1}`} />}>{Number(year) + 1} →</Button>
        </nav>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        A few yearly goals, each broken into quarterly goals you can measure. Add milestones on a quarterly goal&apos;s page when it needs checkpoints.
        Link tasks on the task page, or type <code className="rounded bg-muted px-1">#goal</code> in a new task.
      </p>
      {p.error && ERRORS[p.error] && <p role="alert" className="mt-3 text-sm text-destructive">{ERRORS[p.error]}</p>}

      <form action={addGoal} className="mt-6 flex gap-2">
        <input type="hidden" name="period" value={year} />
        <input type="hidden" name="back" value={`/goals?year=${year}`} />
        <Input name="name" required autoComplete="off" maxLength={120} aria-label={`New yearly goal for ${year}`} placeholder={`New yearly goal for ${year}…`} className="h-9 min-w-0 flex-1" />
        {!scope && (
          <select name="workspace_id" aria-label="Workspace of the goal to add" defaultValue={wsList[0]?.id} className="h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm">
            {wsList.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        )}
        <Button type="submit" size="lg">Add</Button>
      </form>
      {roots.length > 5 && <p className="mt-2 text-sm text-amber-700">{roots.length} yearly goals. Three to five is what you can really steer by.</p>}

      {roots.length === 0 && loose.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
          No goals for {year} yet. Start with three to five outcomes you want by the end of the year, like “5 consulting clients”, not activities like “do marketing”.
        </p>
      ) : (
        <div className="mt-6 space-y-4">
          {roots.map((g) => (
            <section key={g.id} aria-label={g.name} className="overflow-hidden rounded-xl border border-border bg-card">
              <ul className="divide-y divide-border">{branch(g, 0)}</ul>
              <details className="border-t border-border px-3.5 py-2">
                <summary className="cursor-pointer text-xs text-muted-foreground">Add a quarterly goal</summary>
                <form action={addGoal} className="mt-2 flex flex-wrap gap-2">
                  <input type="hidden" name="parent_id" value={g.id} />
                  <input type="hidden" name="back" value={`/goals?year=${year}`} />
                  <select name="period" aria-label={`Quarter for a new goal under ${g.name}`} defaultValue={childPeriods(year).includes(now.quarter) ? now.quarter : `${year}-Q1`} className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm">
                    {childPeriods(year).map((q) => <option key={q} value={q}>{periodLabel(q, false)}</option>)}
                  </select>
                  <Input name="name" required autoComplete="off" maxLength={120} aria-label={`New quarterly goal under ${g.name}`} placeholder="Something you can measure, like “New clients signed”" className="h-8 min-w-48 flex-1" />
                  <MetricFields />
                  <Button type="submit" size="sm" variant="outline">Add</Button>
                </form>
              </details>
            </section>
          ))}
          {loose.length > 0 && (
            <section aria-label="Not under a yearly goal" className="overflow-hidden rounded-xl border border-dashed border-border">
              <h2 className="px-3.5 pt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">Not under a yearly goal</h2>
              <ul className="divide-y divide-border">{loose.flatMap((g) => branch(g, 0))}</ul>
            </section>
          )}
        </div>
      )}

      {thisYear && total > 0 && (
        <section aria-label="This week by goal" className="mt-8">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Finished this week, by yearly goal</h2>
          <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label="Share of finished time per yearly goal">
            {roots.filter((g) => week.get(g.id)?.total.minutes).map((g) => (
              <div key={g.id} className={goalColor(g.color).dot} style={{ width: `${((week.get(g.id)?.total.minutes ?? 0) / total) * 100}%` }} title={`${g.name}: ${formatMinutes(week.get(g.id)?.total.minutes ?? 0)}`} />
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
            {archived.map((g) => <li key={g.id}><Link href={`/goals/${g.id}`} className="text-muted-foreground hover:underline">{g.path}</Link></li>)}
          </ul>
        </details>
      )}
    </>
  );
}
