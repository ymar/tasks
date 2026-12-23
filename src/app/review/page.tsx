import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { saveReview } from '../actions';
import TaskRow from '../task-row';
import { doneBetween, getWeek, goalCounts, listCheckins, listGoals, listPriorities, listWorkspaces, staleTasks, today, weekTasks, type Task } from '@/lib/db';
import { Priorities } from '../priorities';
import { currentScope } from '@/lib/scope';
import { periodLabel, periodsOfDay } from '@/lib/period';
import { formatNumber, formatValue, needsCheckin, valueOn } from '@/lib/progress';
import { rollup, rootOf } from '@/lib/rollup';
import { addDays, dayLabel, isIsoDay, shortDate } from '@/lib/format';
import { formatMinutes } from '@/lib/duration';
import { goalColor } from '@/lib/goals';
import { isoWeek, localDate, mondayOf, weekRange } from '@/lib/week';

export const dynamic = 'force-dynamic';

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ start?: string }> }) {
  const { start } = await searchParams;
  const t = await today();
  // By default: last week, the one a Monday review looks back on.
  const monday = start && isIsoDay(start) ? mondayOf(start) : addDays(mondayOf(t), -7);
  const sunday = addDays(monday, 6);
  const scope = await currentScope();
  const prioritiesAll = await listPriorities(monday);
  const [week, done, planned, goalList, counts, stale, wsList, checkins] = await Promise.all([
    getWeek(monday), doneBetween(monday, sunday, scope), weekTasks(monday, scope), listGoals(true, scope), goalCounts(), staleTasks(2, scope), listWorkspaces(), listCheckins(),
  ]);
  const goals = new Map(goalList.map((g) => [g.id, g]));
  const workspaces = new Map(wsList.map((w) => [w.id, w]));
  const row = (x: Task) => <TaskRow key={x.id} task={x} today={t} goal={x.goal_id ? goals.get(x.goal_id) : undefined} workspace={scope ? undefined : workspaces.get(x.workspace_id)} />;
  // Under "All workspaces": how the finished work splits between them.
  const byWs = wsList.map((w) => {
    const rows = done.filter((x) => x.workspace_id === w.id);
    return { w, count: rows.length, minutes: rows.reduce((n, x) => n + (x.estimate ?? 0), 0) };
  }).filter((v) => v.count > 0);
  const wsTotal = byWs.reduce((n, v) => n + (v.minutes || v.count), 0);
  const left = planned.filter((x) => !x.done_at);
  const doneMinutes = done.reduce((n, x) => n + (x.estimate ?? 0), 0);
  const byGoal = new Map<string, { count: number; minutes: number }>();
  // Time rolls up the goal tree: each row is a top goal, with what was done under it.
  const roll = rollup(goalList, done);
  for (const x of done) {
    const k = x.goal_id ? rootOf(x.goal_id, goals)?.id ?? '' : '';
    const v = byGoal.get(k) ?? { count: 0, minutes: 0 };
    v.count += 1;
    v.minutes += x.estimate ?? 0;
    byGoal.set(k, v);
  }
  // Goals that should have moved this week: the week's yearly goals and quarterly goals.
  const p = periodsOfDay(monday);
  const idle = goalList.filter((g) => !g.archived_at && !g.closed_at && !g.done_at && (g.period === p.year || g.period === p.quarter) && !roll.get(g.id)?.total.count);
  // Quarterly goals whose number changed this week, and running ones nobody updated in two weeks.
  const moved = goalList.flatMap((g) => {
    if (g.metric_target === null || !checkins.some((c) => c.goal_id === g.id && c.day >= monday && c.day <= sunday)) return [];
    return [{ g, before: valueOn(g, checkins, addDays(monday, -1)), after: valueOn(g, checkins, sunday) }];
  });
  const silent = goalList.filter((g) => !g.archived_at && g.period === periodsOfDay(t).quarter && needsCheckin(g, t));
  // The last week that starts in a month closes it: time for the monthly check, or to score the quarter.
  const after = periodsOfDay(addDays(monday, 7));
  const wraps = after.month !== p.month && t >= addDays(monday, 4);
  const max = Math.max(1, ...[...byGoal.values()].map((v) => v.minutes || v.count));
  const days = [...new Set(done.map((x) => x.done_day))].sort();
  const isFuture = monday > mondayOf(t);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Review · Week {isoWeek(monday)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{weekRange(monday)}{week.reviewed_at ? ' · reviewed' : ''}</p>
        </div>
        <nav aria-label="Weeks" className="flex items-center gap-1">
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={`/review?start=${addDays(monday, -7)}`} />}>←</Button>
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={`/review?start=${addDays(monday, 7)}`} />}>→</Button>
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/week?start=${monday}`} />}>Open week</Button>
        </nav>
      </div>
      {week.intention && <p className="mt-4 border-l-2 border-border pl-3 italic text-muted-foreground">{week.intention}</p>}
      {prioritiesAll.length > 0 && (
        <div className="mt-6">
          <Priorities monday={monday} mode="review" goals={goalList} tasks={planned}
            priorities={prioritiesAll.filter((x) => !scope || !x.goal_id || goals.has(x.goal_id))} />
        </div>
      )}

      <dl className="mt-6 grid grid-cols-3 gap-3">
        {[
          ['Finished', String(done.length)],
          ['Estimated time', doneMinutes ? formatMinutes(doneMinutes) : '–'],
          ['Left open', String(left.length)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-border bg-card px-3.5 py-3">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      {isFuture && <p className="mt-6 text-sm text-muted-foreground">This week hasn&apos;t happened yet.</p>}

      {!scope && byWs.length > 1 && (
        <section aria-label="By workspace" className="mt-8">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">By workspace</h2>
          <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label="Share of finished work per workspace">
            {byWs.map((v) => <div key={v.w.id} className={goalColor(v.w.color).dot} style={{ width: `${((v.minutes || v.count) / wsTotal) * 100}%` }} />)}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {byWs.map((v) => (
              <li key={v.w.id} className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${goalColor(v.w.color).dot}`} aria-hidden="true" />
                <span className="text-foreground">{v.w.name}</span> {v.count} done{v.minutes ? ` · ${formatMinutes(v.minutes)}` : ''}
              </li>
            ))}
          </ul>
        </section>
      )}

      {byGoal.size > 0 && (
        <section aria-label="Where the time went" className="mt-8">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Where the time went</h2>
          <ul className="space-y-2">
            {[...byGoal].sort((a, b) => b[1].minutes - a[1].minutes || b[1].count - a[1].count).map(([id, v]) => {
              const g = goals.get(id);
              return (
                <li key={id || 'none'} className="grid grid-cols-[8rem_1fr_auto] items-center gap-3 text-sm">
                  <span className="truncate">{g ? <Link href={`/goals/${g.id}`} className="hover:underline">{g.name}</Link> : <span className="text-muted-foreground">No goal</span>}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-muted"><span className={`block h-full ${g ? goalColor(g.color).dot : 'bg-muted-foreground/40'}`} style={{ width: `${((v.minutes || v.count) / max) * 100}%` }} /></span>
                  <span className="text-xs tabular-nums text-muted-foreground">{v.count} · {v.minutes ? formatMinutes(v.minutes) : 'no estimate'}</span>
                  {g && goalList.filter((c) => c.parent_id === g.id && roll.get(c.id)?.total.count).map((c) => {
                    const r = roll.get(c.id)!.total;
                    return (
                      <span key={c.id} data-sub-goal={c.id} className="col-span-3 flex items-center gap-2 pl-4 text-xs text-muted-foreground">
                        <span className="w-14 shrink-0">{periodLabel(c.period, false)}</span>
                        <Link href={`/goals/${c.id}`} className="min-w-0 flex-1 truncate text-foreground hover:underline">{c.name}</Link>
                        <span className="tabular-nums">{r.count} · {r.minutes ? formatMinutes(r.minutes) : 'no estimate'}</span>
                      </span>
                    );
                  })}
                </li>
              );
            })}
          </ul>
          {idle.length > 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              Nothing finished for{' '}
              {idle.map((g, i) => {
                const last = counts.get(g.id)?.last_done;
                return (
                  <span key={g.id}>{i > 0 && (i === idle.length - 1 ? ' and ' : ', ')}<Link href={`/goals/${g.id}`} className="text-foreground hover:underline">{g.name}</Link>{last ? ` (last ${shortDate(localDate(last, undefined))})` : ''}</span>
                );
              })}.
            </p>
          )}
        </section>
      )}

      {(moved.length > 0 || silent.length > 0) && (
        <section aria-label="Goal numbers" className="mt-8">
          <h2 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Goal numbers</h2>
          {moved.length > 0 && (
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {moved.map(({ g, before, after: now }) => (
                <li key={g.id} className="flex items-center gap-3 px-3.5 py-2.5 text-sm">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${goalColor(g.color).dot}`} aria-hidden="true" />
                  <Link href={`/goals/${g.id}`} className="min-w-0 flex-1 truncate hover:underline">{g.name}</Link>
                  <span className="shrink-0 tabular-nums">{formatNumber(before)} → {formatValue(now, g.metric_unit)}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">of {formatNumber(g.metric_target!)}</span>
                </li>
              ))}
            </ul>
          )}
          {silent.length > 0 && (
            <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">
              Not updated in two weeks:{' '}
              {silent.map((g, i) => <span key={g.id}>{i > 0 && ', '}<Link href={`/goals/${g.id}`} className="underline underline-offset-2">{g.name}</Link></span>)}.
            </p>
          )}
        </section>
      )}

      {wraps && (
        <p className="mt-8 rounded-xl border border-border bg-card px-3.5 py-3 text-sm">
          This week closes {periodLabel(p.month)}: <Link href={`/plan/${p.month}`} className="font-medium underline underline-offset-2">do the monthly check</Link>
          {after.quarter !== p.quarter && <> and <Link href={`/plan/${p.quarter}`} className="font-medium underline underline-offset-2">score {periodLabel(p.quarter)}</Link></>}.
        </p>
      )}

      {left.length > 0 && (
        <section aria-label="Still open" className="mt-8">
          <h2 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Still open from this week</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{left.map(row)}</ul>
        </section>
      )}

      {stale.length > 0 && (
        <section aria-label="Keep pushing" className="mt-8">
          <h2 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">You keep pushing these</h2>
          <p className="mb-2 text-sm text-muted-foreground">Do it, give it a day, park it in the Icebox, or delete it.</p>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{stale.map(row)}</ul>
        </section>
      )}

      {days.length > 0 && (
        <section aria-label="Finished" className="mt-8">
          <h2 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Finished</h2>
          {days.map((d) => (
            <div key={d} className="mb-3">
              <h3 className="mb-1 text-xs text-muted-foreground">{dayLabel(d)}</h3>
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                {done.filter((x) => x.done_day === d).map(row)}
              </ul>
            </div>
          ))}
        </section>
      )}

      <form action={saveReview} className="mt-8 space-y-3 border-t border-border pt-6">
        <input type="hidden" name="start" value={monday} />
        <div className="space-y-1.5">
          <Label htmlFor="review-notes">What went well, what to change</Label>
          <Textarea id="review-notes" name="notes" defaultValue={week.review_notes} rows={5} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="reviewed" value="1" defaultChecked={!!week.reviewed_at} className="h-4 w-4" />
          Mark this week as reviewed
        </label>
        <Button type="submit">Save review</Button>
      </form>
    </>
  );
}
