import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CheckinForm, GoalStatus, GoalTick, MetricFields, ProgressBar } from '../../goal-progress';
import { addGoal } from '../../actions';
import { reopen, scoreGoal } from '../actions';
import { doneBetween, goalCounts, listGoals, type Goal } from '@/lib/db';
import { formatMinutes } from '@/lib/duration';
import { addDays, shortDate } from '@/lib/format';
import { goalColor } from '@/lib/goals';
import { periodLabel, periodRange, shiftPeriod, yearOf } from '@/lib/period';
import { averageScore, formatScore, isReached, needsCheckin, suggestScore } from '@/lib/progress';
import { rollup, subtree } from '@/lib/rollup';
import { currentScope } from '@/lib/scope';

/** Scoring opens this many days before the quarter ends. */
const SCORING_DAYS = 14;

/** A quarter: its goals under their yearly goals, with check-ins, and scoring once it nears its end. */
export async function Quarter({ period, today, forceScoring }: { period: string; today: string; forceScoring: boolean }) {
  const { from, to } = periodRange(period)!;
  const scope = await currentScope();
  const [all, counts, done] = await Promise.all([listGoals(true, scope), goalCounts(), doneBetween(from, to, scope)]);
  const work = rollup(all, done);
  const active = all.filter((g) => !g.archived_at);
  const goals = active.filter((g) => g.period === period);
  const years = active.filter((g) => g.level === 'year' && g.period === yearOf(period));
  const loose = goals.filter((g) => !years.some((y) => y.id === g.parent_id));
  const scoring = forceScoring || today > addDays(to, -SCORING_DAYS);
  const next = shiftPeriod(period, 1);
  const back = `/plan/${period}`;
  const average = averageScore(goals);
  const unscored = goals.filter((g) => !g.closed_at).length;

  const card = (g: Goal) => {
    const open = [...subtree(g.id, all)].reduce((n, id) => n + (counts.get(id)?.open ?? 0), 0);
    const spent = work.get(g.id)?.total;
    const milestones = active.filter((x) => x.parent_id === g.id);
    const carried = active.find((x) => x.carried_from === g.id);
    return (
      <li key={g.id} data-goal={g.id} aria-label={g.name} className="space-y-3 px-3.5 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <div className="flex w-full min-w-0 items-center gap-3 sm:w-auto sm:flex-1">
            {g.metric_target === null && !g.closed_at && <GoalTick goal={g} />}
            <Link href={`/goals/${g.id}`} className="min-w-0 text-[15px] font-medium hover:underline sm:truncate">{g.name}</Link>
          </div>
          <span className="flex shrink-0 gap-3 text-xs text-muted-foreground">
            <GoalStatus goal={g} today={today} />
            {!!spent?.count && <span className="tabular-nums" title="Finished this quarter, milestones included">{spent.count} done{spent.minutes ? ` · ${formatMinutes(spent.minutes)}` : ''}</span>}
            <span className="tabular-nums">{open} open</span>
          </span>
        </div>
        <ProgressBar goal={g} today={today} />
        {needsCheckin(g, today) && <p className="text-xs text-amber-700 dark:text-amber-400">{g.last_checkin ? `Last updated ${shortDate(g.last_checkin)}.` : 'Not updated yet.'} Where does it stand?</p>}
        {!g.closed_at && g.metric_target !== null && <CheckinForm goal={g} back={back} />}
        {milestones.length > 0 && (
          <ul aria-label={`Milestones of ${g.name}`} className="space-y-1.5 text-sm">
            {milestones.map((m) => (
              <li key={m.id} className="flex items-center gap-2">
                <GoalTick goal={m} />
                <Link href={`/goals/${m.id}`} className={`min-w-0 flex-1 truncate hover:underline ${m.done_at ? 'text-muted-foreground line-through' : ''}`}>{m.name}</Link>
                <span className="text-xs text-muted-foreground">{m.closed_at && !m.done_at ? 'not reached' : periodLabel(m.period, false)}</span>
              </li>
            ))}
          </ul>
        )}
        {g.closed_at ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span>Closed{carried && <>, continues in <Link href={`/plan/${carried.period}`} className="text-foreground hover:underline">{periodLabel(carried.period)}</Link></>}.</span>
            <form action={reopen}>
              <input type="hidden" name="id" value={g.id} />
              <Button type="submit" variant="ghost" size="sm" aria-label={`Reopen ${g.name}`}>Reopen</Button>
            </form>
          </div>
        ) : scoring && (
          // The key resets the suggested score when a check-in moves it.
          <form key={suggestScore(g)} action={scoreGoal} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 p-2 text-sm">
            <input type="hidden" name="id" value={g.id} />
            <input type="hidden" name="back" value={back} />
            <label className="flex items-center gap-2">Score
              <Input name="score" required inputMode="decimal" autoComplete="off" defaultValue={formatScore(suggestScore(g))} aria-label={`Score for ${g.name}`} className="h-8 w-16 bg-background" />
            </label>
            <Button type="submit" name="then" value="close" size="sm">Close</Button>
            {!isReached(g) && !carried && (
              <>
                <Button type="submit" name="then" value="carry" size="sm" variant="outline">Close and carry to {periodLabel(next, false)}</Button>
                {open > 0 && (
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input type="checkbox" name="tasks" value="1" defaultChecked /> with its {open === 1 ? 'open task' : `${open} open tasks`}
                  </label>
                )}
              </>
            )}
          </form>
        )}
      </li>
    );
  };

  return (
    <>
      {scoring && goals.length > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          {unscored > 0
            ? `Time to score: ${unscored} to go. The score comes from the numbers, change it if they don’t tell the story. 0.7 on an ambitious goal is good.`
            : <>All scored. {periodLabel(period)} ends on <strong className="text-foreground" data-testid="quarter-score">{formatScore(average!)}</strong>.</>}
        </p>
      )}
      {years.length === 0 && loose.length === 0 && (
        <p className="mt-8 rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
          Nothing planned for {yearOf(period)} yet. <Link href={`/goals?year=${yearOf(period)}`} className="text-foreground underline underline-offset-2">Start with a few yearly goals</Link>, then set what each needs this quarter.
        </p>
      )}
      <div className="mt-6 space-y-4">
        {years.map((y) => {
          const mine = goals.filter((g) => g.parent_id === y.id);
          return (
            <section key={y.id} aria-label={y.name} className="overflow-hidden rounded-xl border border-border bg-card">
              <h2 className="flex items-center gap-2 border-b border-border px-3.5 py-2 text-xs font-medium text-muted-foreground">
                <span className={`h-2 w-2 rounded-full ${goalColor(y.color).dot}`} aria-hidden="true" />
                <Link href={`/goals/${y.id}`} className="truncate hover:underline">{y.name}</Link>
              </h2>
              {mine.length > 0 && <ul className="divide-y divide-border">{mine.map(card)}</ul>}
              <details open={mine.length === 0} className={`px-3.5 py-2 ${mine.length ? 'border-t border-border' : ''}`}>
                <summary className="cursor-pointer text-xs text-muted-foreground">Add a goal for {periodLabel(period, false)}</summary>
                <form action={addGoal} className="mt-2 flex flex-wrap items-center gap-2">
                  <input type="hidden" name="parent_id" value={y.id} />
                  <input type="hidden" name="period" value={period} />
                  <input type="hidden" name="back" value={back} />
                  <Input name="name" required autoComplete="off" maxLength={120} aria-label={`New goal under ${y.name}`} placeholder="What should be true by the end of the quarter?" className="h-8 min-w-48 flex-1" />
                  <MetricFields />
                  <Button type="submit" size="sm" variant="outline">Add</Button>
                </form>
              </details>
            </section>
          );
        })}
        {loose.length > 0 && (
          <section aria-label="Not under a yearly goal" className="overflow-hidden rounded-xl border border-dashed border-border">
            <h2 className="px-3.5 pt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">Not under a yearly goal</h2>
            <ul className="divide-y divide-border">{loose.map(card)}</ul>
          </section>
        )}
      </div>
    </>
  );
}
