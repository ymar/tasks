import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { addGoal, addTask, archiveGoal, editGoal } from '../../actions';
import { CheckinForm, GoalStatus, GoalTick, METRIC_ERRORS, MetricFields, ProgressBar } from '../../goal-progress';
import { deleteCheckin } from '../../plan/actions';
import TaskRow from '../../task-row';
import { GoalOptions } from '../../goal-options';
import { goalCounts, goalTasks, listCheckins, listGoals, listWorkspaces, today } from '@/lib/db';
import { formatMinutes } from '@/lib/duration';
import { shortDate } from '@/lib/format';
import { GOAL_COLORS, goalColor } from '@/lib/goals';
import { LEVEL_NAMES, childPeriods, periodLabel, periodsOfDay, periodsOfYear, yearOf } from '@/lib/period';
import { averageScore, formatScore, formatValue } from '@/lib/progress';
import { ancestors, subtree } from '@/lib/rollup';

export const dynamic = 'force-dynamic';

const ERRORS: Record<string, string> = {
  ...METRIC_ERRORS,
  period: 'Pick when the goal is for.',
  parent: 'It can’t go under that goal: a quarterly goal sits under a yearly goal of the same year, a milestone under a quarterly goal of its quarter.',
};
const select = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm';

export default async function GoalPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const [all, t, wsList, counts] = await Promise.all([listGoals(true), today(), listWorkspaces(), goalCounts()]);
  const g = all.find((x) => x.id === id);
  if (!g) notFound();
  const byId = new Map(all.map((x) => [x.id, x]));
  const under = subtree(g.id, all);
  const [{ open, done }, checkins] = await Promise.all([goalTasks([...under]), g.level === 'quarter' ? listCheckins(g.id) : []]);
  const openMinutes = open.reduce((n, x) => n + (x.estimate ?? 0), 0);
  const trail = ancestors(g.id, byId).reverse();
  const children = all.filter((x) => x.parent_id === g.id && !x.archived_at);
  const average = g.level === 'year' ? averageScore(children) : null;
  const y = Number(yearOf(g.period));
  const periods = [y - 1, y, y + 1].map(String);
  // Possible parents: anything a level up that isn't this goal or under it. The server checks the fit.
  const parents = all.filter((x) => x.level !== 'month' && !under.has(x.id) && (!x.archived_at || x.id === g.parent_id));
  const slots = childPeriods(g.period);
  const nowSlot = slots.find((s) => Object.values(periodsOfDay(t)).includes(s)) ?? slots[0];
  const sub = (x: { goal_id: string | null }) => (x.goal_id && x.goal_id !== g.id ? byId.get(x.goal_id) : undefined);

  return (
    <>
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        <Link href={`/goals?year=${yearOf(g.period)}`} className="hover:text-foreground">← Goals {yearOf(g.period)}</Link>
        {trail.map((a) => <span key={a.id}>› <Link href={`/goals/${a.id}`} className="hover:text-foreground">{a.name}</Link></span>)}
      </nav>
      <p className="mt-4 text-xs font-medium uppercase tracking-wide text-muted-foreground" data-testid="goal-kind">{LEVEL_NAMES[g.level]} · {g.level === 'year' ? g.period : <Link href={`/plan/${g.period}`} className="hover:text-foreground">{periodLabel(g.period)}</Link>}</p>
      {error && ERRORS[error] && <p role="alert" className="mt-2 text-sm text-destructive">{ERRORS[error]}</p>}

      <form action={editGoal} className="mt-1 space-y-4">
        <input type="hidden" name="id" value={g.id} />
        <div className="flex items-center gap-3">
          <span className={`h-3 w-3 shrink-0 rounded-full ${goalColor(g.color).dot}`} aria-hidden="true" />
          <Input name="name" required defaultValue={g.name} aria-label="Goal name" maxLength={120}
            className="h-auto min-w-0 flex-1 border-0 bg-transparent px-0 text-3xl font-bold tracking-tight shadow-none focus-visible:ring-0 md:text-3xl dark:bg-transparent" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="g-period">When</Label>
            <select id="g-period" name="period" defaultValue={g.period} className={select}>
              {periods.map((yr) => (
                <optgroup key={yr} label={yr}>
                  {periodsOfYear(yr).map((p) => <option key={p} value={p}>{periodLabel(p)}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="g-parent">Under</Label>
            <select id="g-parent" name="parent_id" defaultValue={g.parent_id ?? ''} className={select}>
              <option value="">Nothing (stands alone)</option>
              <GoalOptions goals={parents} />
            </select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="g-workspace">Workspace</Label>
            <select id="g-workspace" name="workspace_id" defaultValue={g.workspace_id} aria-label="Goal workspace" title="Moving a goal takes everything under it along" className={select}>
              {wsList.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="g-color">Colour</Label>
            <select id="g-color" name="color" defaultValue={g.color} className={select}>
              {GOAL_COLORS.map((c, i) => <option key={c.name} value={i}>{c.name}</option>)}
            </select>
          </div>
        </div>
        {g.level === 'quarter' && (
          <fieldset className="space-y-1.5">
            <legend className="mb-1.5 text-sm font-medium">Measured by</legend>
            <MetricFields goal={g} />
            <p className="text-xs text-muted-foreground">Leave the target empty for a goal that is simply done or not done.</p>
          </fieldset>
        )}
        <div className="space-y-1.5"><Label htmlFor="g-notes">Why it matters, and how you&apos;ll know it&apos;s done</Label>
          <Textarea id="g-notes" name="notes" defaultValue={g.notes} rows={3} />
        </div>
        <Button type="submit" variant="outline" size="sm">Save</Button>
      </form>
      {g.archived_at && <p className="mt-2 text-sm text-amber-700">Archived. Its tasks keep the link.</p>}

      {average !== null && <p className="mt-6 text-sm text-muted-foreground">Score so far: <strong className="text-foreground">{formatScore(average)}</strong>, the average of its scored quarterly goals.</p>}

      {g.level !== 'year' && (
        <section aria-label="Progress" className="mt-8 space-y-3">
          <h2 className="flex items-baseline justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground">Progress <span className="normal-case"><GoalStatus goal={g} today={t} /></span></h2>
          {(g.level === 'month' || g.metric_target === null) && !g.closed_at && (
            <div className="flex items-center gap-2 text-sm"><GoalTick goal={g} /> {g.done_at ? 'Done' : 'Not done yet'}</div>
          )}
          {g.level === 'quarter' && g.metric_target !== null && (
            <>
              <ProgressBar goal={g} today={t} />
              {!g.closed_at && <CheckinForm goal={g} back={`/goals/${g.id}`} />}
            </>
          )}
          {checkins.length > 0 && (
            <ul aria-label="Check-ins" className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-sm">
              {[...checkins].reverse().map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-3.5 py-2">
                  <span className="w-14 shrink-0 text-xs text-muted-foreground">{shortDate(c.day)}</span>
                  <span className="shrink-0 font-medium tabular-nums">{formatValue(c.value, g.metric_unit)}</span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground" title={c.note}>{c.note}</span>
                  {!g.closed_at && (
                    <form action={deleteCheckin}>
                      <input type="hidden" name="id" value={c.id} />
                      <button type="submit" aria-label={`Remove check-in of ${shortDate(c.day)}: ${formatValue(c.value, g.metric_unit)}`} className="rounded px-1 text-muted-foreground hover:text-destructive">×</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {slots.length > 0 && (
        <section aria-label={g.level === 'year' ? 'Quarterly goals' : 'Milestones'} className="mt-8">
          <h2 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">{g.level === 'year' ? 'Quarterly goals' : 'Milestones'}</h2>
          {children.length > 0 && (
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {children.map((c) => {
                const n = [...subtree(c.id, all)].reduce((k, x) => k + (counts.get(x)?.open ?? 0), 0);
                return (
                  <li key={c.id} data-goal={c.id} className="flex items-center gap-3 px-3.5 py-2.5">
                    <span className="w-20 shrink-0 text-xs text-muted-foreground">{periodLabel(c.period, false)}</span>
                    <Link href={`/goals/${c.id}`} className="min-w-0 flex-1 truncate text-[15px] hover:underline">{c.name}</Link>
                    <span className="flex shrink-0 gap-3 text-xs tabular-nums text-muted-foreground"><GoalStatus goal={c} today={t} /> {n} open</span>
                  </li>
                );
              })}
            </ul>
          )}
          <form action={addGoal} className="mt-2 flex flex-wrap gap-2">
            <input type="hidden" name="parent_id" value={g.id} />
            <input type="hidden" name="back" value={`/goals/${g.id}`} />
            <select name="period" defaultValue={nowSlot} aria-label={g.level === 'year' ? 'Quarter' : 'Month'} className="h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm">
              {slots.map((s) => <option key={s} value={s}>{periodLabel(s, false)}</option>)}
            </select>
            <Input name="name" required autoComplete="off" maxLength={120}
              aria-label={g.level === 'year' ? 'New quarterly goal' : 'New milestone'}
              placeholder={g.level === 'year' ? 'New quarterly goal… something you can measure' : 'New milestone… a checkpoint for this quarter'} className="h-9 min-w-48 flex-1" />
            {g.level === 'year' && <MetricFields />}
            <Button type="submit" size="lg" variant="outline">Add</Button>
          </form>
        </section>
      )}

      <form action={addTask} className="mt-8 flex gap-2">
        <input type="hidden" name="goal_id" value={g.id} />
        <Input name="title" required autoComplete="off" aria-label="New task for this goal" placeholder="Next step… try “Draft the outline friday 1h”" className="h-9 min-w-0 flex-1" />
        <Button type="submit" size="lg">Add</Button>
      </form>

      <h2 className="mt-8 mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Open {open.length > 0 && <span className="normal-case">· {open.length}{openMinutes ? ` · ${formatMinutes(openMinutes)} estimated` : ''}</span>}
        {under.size > 1 && <span className="normal-case"> · including everything under it</span>}
      </h2>
      {open.length ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{open.map((x) => <TaskRow key={x.id} task={x} today={t} goal={sub(x)} />)}</ul>
      ) : <p className="rounded-xl border border-dashed border-border px-6 py-6 text-center text-sm text-muted-foreground">Nothing open. Add the next step above.</p>}

      {done.length > 0 && (
        <>
          <h2 className="mt-8 mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Recently finished</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{done.map((x) => <TaskRow key={x.id} task={x} today={t} goal={sub(x)} />)}</ul>
        </>
      )}

      <form action={archiveGoal} className="mt-8 border-t border-border pt-4">
        <input type="hidden" name="id" value={g.id} />
        <input type="hidden" name="archived" value={g.archived_at ? '0' : '1'} />
        <Button variant="ghost" type="submit" className="text-muted-foreground">{g.archived_at ? 'Restore goal' : 'Archive goal'}</Button>
      </form>
    </>
  );
}
