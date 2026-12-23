import Link from 'next/link';
import { GoalStatus, GoalTick } from '../../goal-progress';
import { doneBetween, listCheckins, listGoals, listWeekRows, prioritiesBetween } from '@/lib/db';
import { formatMinutes } from '@/lib/duration';
import { goalColor } from '@/lib/goals';
import { addDays } from '@/lib/format';
import { mondaysIn, parentPeriod, periodLabel, periodRange } from '@/lib/period';
import { formatNumber, formatValue, isReached, valueOn } from '@/lib/progress';
import { rollup } from '@/lib/rollup';
import { currentScope } from '@/lib/scope';
import { isoWeek, weekRange } from '@/lib/week';

const H2 = 'mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground';
const LIST = 'divide-y divide-border overflow-hidden rounded-xl border border-border bg-card';

/** The monthly check: the weekly reviews rolled up, what moved per quarterly goal, and the milestones. */
export async function Month({ period, today }: { period: string; today: string }) {
  const { from, to } = periodRange(period)!;
  const mondays = mondaysIn(period);
  const scope = await currentScope();
  const [all, checkins, done, weekRows, prioritiesAll] = await Promise.all([
    listGoals(true, scope), listCheckins(), doneBetween(from, to, scope), listWeekRows(), prioritiesBetween(mondays[0], mondays[mondays.length - 1]),
  ]);
  const ids = new Set(all.map((g) => g.id));
  const priorities = prioritiesAll.filter((p) => !scope || !p.goal_id || ids.has(p.goal_id));
  const work = rollup(all, done);
  const quarter = parentPeriod(period)!;
  const goals = all.filter((g) => !g.archived_at && g.period === quarter);
  const milestones = all.filter((g) => !g.archived_at && g.period === period);
  const weeks = new Map(weekRows.map((w) => [w.start, w]));
  const minutes = done.reduce((n, x) => n + (x.estimate ?? 0), 0);
  const started = today >= from;

  return (
    <>
      {started && (
        <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Weeks reviewed', `${mondays.filter((m) => weeks.get(m)?.reviewed_at).length} of ${mondays.length}`],
            ['Priorities done', priorities.length ? `${priorities.filter((p) => p.done_at).length} of ${priorities.length}` : '–'],
            ['Tasks finished', String(done.length)],
            ['Estimated time', minutes ? formatMinutes(minutes) : '–'],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl border border-border bg-card px-3.5 py-3">
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="mt-0.5 text-xl font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      <section aria-label="Quarterly goals" className="mt-8">
        <h2 className={H2}>Quarterly goals</h2>
        {goals.length ? (
          <ul className={LIST}>
            {goals.map((g) => {
              const spent = work.get(g.id)?.total;
              const [before, after] = [valueOn(g, checkins, addDays(from, -1)), valueOn(g, checkins, to)];
              const updated = checkins.some((c) => c.goal_id === g.id && c.day >= from && c.day <= to);
              return (
                <li key={g.id} data-goal={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5">
                  <div className="flex w-full min-w-0 items-center gap-3 sm:w-auto sm:flex-1">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${goalColor(g.color).dot}`} aria-hidden="true" />
                    <Link href={`/goals/${g.id}`} className="min-w-0 truncate text-[15px] hover:underline">{g.name}</Link>
                  </div>
                  <span className="flex flex-wrap gap-x-3 text-xs tabular-nums text-muted-foreground">
                    {started && g.metric_target !== null && (updated
                      ? <span className="text-foreground" title="From the start to the end of the month">{formatNumber(before)} → {formatValue(after, g.metric_unit)}</span>
                      : <span className="text-amber-700 dark:text-amber-400">not updated</span>)}
                    {started && (spent?.count
                      ? <span>{spent.count} done{spent.minutes ? ` · ${formatMinutes(spent.minutes)}` : ''}</span>
                      : !isReached(g) && <span className="text-amber-700 dark:text-amber-400">nothing finished</span>)}
                    <GoalStatus goal={g} today={today} />
                  </span>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-sm text-muted-foreground">None for {periodLabel(quarter)}. <Link href={`/plan/${quarter}`} className="text-foreground underline underline-offset-2">Set them</Link>.</p>}
        {goals.some((g) => !g.closed_at && g.metric_target !== null) && <p className="mt-2 text-sm"><Link href={`/plan/${quarter}`} className="text-muted-foreground hover:text-foreground hover:underline">Update the numbers on {periodLabel(quarter)} →</Link></p>}
      </section>

      {milestones.length > 0 && (
        <section aria-label="Milestones" className="mt-8">
          <h2 className={H2}>Milestones · {milestones.filter((m) => m.done_at).length} of {milestones.length} done</h2>
          <ul className={LIST}>
            {milestones.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-3.5 py-2.5">
                <GoalTick goal={m} />
                <Link href={`/goals/${m.id}`} title={m.path} className={`min-w-0 flex-1 truncate text-[15px] hover:underline ${m.done_at ? 'text-muted-foreground line-through' : ''}`}>{m.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Weeks" className="mt-8">
        <h2 className={H2}>Weeks that started this month</h2>
        <ul className={LIST}>
          {mondays.map((m) => {
            const w = weeks.get(m);
            const p = priorities.filter((x) => x.week_start === m);
            return (
              <li key={m} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5 text-sm">
                <Link href={`/review?start=${m}`} title={weekRange(m)} className="w-16 shrink-0 hover:underline">Week {isoWeek(m)}</Link>
                <span className="min-w-0 flex-1 truncate italic text-muted-foreground">{w?.intention}</span>
                <span className="flex gap-3 text-xs tabular-nums text-muted-foreground">
                  {p.length > 0 && <span>{p.filter((x) => x.done_at).length}/{p.length} priorities</span>}
                  {w?.reviewed_at ? <span>reviewed</span> : addDays(m, 6) < today && <span className="text-amber-700 dark:text-amber-400">not reviewed</span>}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
