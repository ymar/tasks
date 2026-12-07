import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addTask, rollOverWeek, saveDayHours, saveIntention, wrapUp } from '../actions';
import TaskRow from '../task-row';
import { carriedInto, dayHours, getWeek, listGoals, listPriorities, listTasks, listWorkspaces, today, weekTasks, type Task } from '@/lib/db';
import { Priorities } from '../priorities';
import { currentScope } from '@/lib/scope';
import { periodsOfDay } from '@/lib/period';
import { subtree } from '@/lib/rollup';
import { addDays, isIsoDay, shortDate } from '@/lib/format';
import { formatMinutes } from '@/lib/duration';
import { goalColor } from '@/lib/goals';
import { isoWeek, mondayOf, weekColumns, weekRange } from '@/lib/week';

export const dynamic = 'force-dynamic';

const minutes = (ts: Task[]) => ts.reduce((n, t) => n + (t.estimate ?? 0), 0);

export default async function WeekPage({ searchParams }: { searchParams: Promise<{ start?: string; wrapped?: string; full?: string }> }) {
  const { start, wrapped, full } = await searchParams;
  const t = await today();
  const thisMonday = mondayOf(t);
  const monday = start && isIsoDay(start) ? mondayOf(start) : thisMonday;
  const scope = await currentScope();
  const prioritiesAll = await listPriorities(monday);
  const [everything, week, hours, goalList, wsList, inbox, carried] = await Promise.all([
    weekTasks(monday), getWeek(monday), dayHours(), listGoals(true), listWorkspaces(), listTasks('inbox', scope),
    monday === thisMonday ? carriedInto(monday, scope) : Promise.resolve([] as Task[]),
  ]);
  // The board shows the chosen workspace, but a day's hours are shared: capacity counts everything.
  const tasks = scope ? everything.filter((x) => x.workspace_id === scope) : everything;
  const goals = new Map(goalList.map((g) => [g.id, g]));
  const workspaces = new Map(wsList.map((w) => [w.id, w]));
  const cols = weekColumns(monday);
  const moveDays: [string, string][] = cols.map((c) => [c.from, c.label]);
  const planned = (x: Task) => x.date ?? x.deadline ?? '';
  const isCurrent = monday === thisMonday;
  // The week's yearly and quarterly goals with nothing under them on the board.
  const p = periodsOfDay(monday);
  const idle = goalList.filter((g) => {
    if (g.archived_at || (scope && g.workspace_id !== scope) || (g.period !== p.year && g.period !== p.quarter)) return false;
    const ids = subtree(g.id, goalList);
    return !tasks.some((x) => x.goal_id && ids.has(x.goal_id));
  });

  const row = (x: Task) => <TaskRow key={x.id} task={x} today={t} goal={x.goal_id ? goals.get(x.goal_id) : undefined} workspace={scope ? undefined : workspaces.get(x.workspace_id)} days={moveDays} compact />;

  return (
    <div data-wide>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Week {isoWeek(monday)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{weekRange(monday)}</p>
        </div>
        <nav aria-label="Weeks" className="flex items-center gap-1">
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={`/week?start=${addDays(monday, -7)}`} />}>← Previous</Button>
          {!isCurrent && <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/week" />}>This week</Button>}
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={`/week?start=${addDays(monday, 7)}`} />}>Next →</Button>
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/review?start=${monday}`} />}>Review</Button>
        </nav>
      </div>

      <form action={saveIntention} className="mt-5 flex gap-2">
        <input type="hidden" name="start" value={monday} />
        <Input name="intention" defaultValue={week.intention} maxLength={300} aria-label="Intention for this week" placeholder="What is this week for?"
          className="h-9 min-w-0 flex-1 border-0 border-b border-border rounded-none bg-transparent px-0 text-base italic shadow-none focus-visible:ring-0 dark:bg-transparent" />
        <Button type="submit" variant="ghost" size="sm">Save</Button>
      </form>

      <div className="mt-5">
        <Priorities monday={monday} mode="plan" full={!!full} goals={goalList} tasks={tasks}
          priorities={prioritiesAll.filter((x) => !scope || !x.goal_id || goals.get(x.goal_id)?.workspace_id === scope)} />
      </div>

      {wrapped !== undefined && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">Day wrapped up. {Number(wrapped) === 1 ? '1 task moved' : `${Number(wrapped) || 0} tasks moved`} to the next weekday.</p>
      )}

      {carried.length > 0 && (
        <section aria-label="Left over from earlier weeks" className="mt-5 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm"><strong>{carried.length}</strong> {carried.length === 1 ? 'task' : 'tasks'} left over from earlier weeks.</p>
            <form action={rollOverWeek}>
              <input type="hidden" name="monday" value={monday} />
              <Button type="submit" size="sm" variant="outline" title="Moves them to the Inbox (repeating tasks stay put)">Roll over to Inbox</Button>
            </form>
          </div>
          <details className="mt-2">
            <summary className="cursor-pointer text-xs text-muted-foreground">Show them</summary>
            <ul className="mt-2 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">{carried.map((x) => <TaskRow key={x.id} task={x} today={t} goal={x.goal_id ? goals.get(x.goal_id) : undefined} days={moveDays} />)}</ul>
          </details>
        </section>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cols.map((c) => {
          const rows = tasks.filter((x) => planned(x) >= c.from && planned(x) <= c.to);
          const open = rows.filter((x) => !x.done_at);
          const used = minutes(everything.filter((x) => planned(x) >= c.from && planned(x) <= c.to));
          const elsewhere = used - minutes(rows);
          const cap = hours * 60;
          const over = c.weekday && used > cap;
          const isToday = t >= c.from && t <= c.to;
          return (
            <section key={c.key} aria-label={c.label} data-day={c.from}
              className={`flex flex-col rounded-xl border bg-card ${isToday ? 'border-primary/40 ring-1 ring-primary/20' : 'border-border'}`}>
              <header className="flex items-baseline justify-between gap-2 px-3.5 pt-3">
                <h2 className="text-sm font-semibold">{c.label} <span className="font-normal text-muted-foreground">{c.weekday ? shortDate(c.from) : `${shortDate(c.from)}–${shortDate(c.to)}`}</span></h2>
                {c.weekday ? (
                  <span className={`text-xs tabular-nums ${over ? 'font-medium text-destructive' : 'text-muted-foreground'}`} title={`Estimated time planned against the day's hours${elsewhere ? `, including ${formatMinutes(elsewhere)} in other workspaces` : ''}`}>
                    {formatMinutes(used || 0).replace(/^0m$/, '0h')} / {formatMinutes(cap)}
                  </span>
                ) : used ? <span className="text-xs tabular-nums text-muted-foreground">{formatMinutes(used)}</span> : null}
              </header>
              {c.weekday && (
                <div className="mx-3.5 mt-2 h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <div className={`h-full ${over ? 'bg-destructive' : 'bg-primary/60'}`} style={{ width: `${Math.min(100, (used / cap) * 100)}%` }} />
                </div>
              )}
              {elsewhere > 0 && <p className="mx-3.5 mt-1 text-[11px] text-muted-foreground">Includes {formatMinutes(elsewhere)} in other workspaces</p>}
              <ul className="mt-2 flex-1 divide-y divide-border">
                {rows.length ? rows.map(row) : <li className="px-3.5 py-2.5 text-sm text-muted-foreground">Nothing planned</li>}
              </ul>
              <div className="flex items-center gap-2 border-t border-border px-2 py-2">
                <form action={addTask} className="flex min-w-0 flex-1">
                  <input type="hidden" name="date" value={c.from} />
                  <Input name="title" required autoComplete="off" aria-label={`Add to ${c.label}`} placeholder="Add…" className="h-8 min-w-0 flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent" />
                </form>
                {isToday && open.some((x) => !x.repeat) && (
                  <form action={wrapUp}>
                    <input type="hidden" name="day" value={t} />
                    <input type="hidden" name="back" value="week" />
                    <Button type="submit" size="sm" variant="ghost" title="Move what is left to the next weekday">Wrap up</Button>
                  </form>
                )}
              </div>
            </section>
          );
        })}

        <section aria-label="Unplanned" className="flex flex-col rounded-xl border border-dashed border-border">
          <header className="flex items-baseline justify-between px-3.5 pt-3">
            <h2 className="text-sm font-semibold">Unplanned <span className="font-normal text-muted-foreground">Inbox</span></h2>
            <span className="text-xs text-muted-foreground">{inbox.length}</span>
          </header>
          <ul className="mt-2 flex-1 divide-y divide-border">
            {inbox.length ? inbox.map(row) : <li className="px-3.5 py-2.5 text-sm text-muted-foreground">Nothing waiting. Place things on a day as they come.</li>}
          </ul>
          <form action={addTask} className="border-t border-dashed border-border px-2 py-2">
            <Input name="title" required autoComplete="off" aria-label="Add to Unplanned" placeholder="Add…" className="h-8 border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent" />
          </form>
        </section>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        {idle.length > 0 ? (
          <p>
            Nothing planned for{' '}
            {idle.map((g, i) => (
              <span key={g.id}>
                {i > 0 && (i === idle.length - 1 ? ' and ' : ', ')}
                <Link href={`/goals/${g.id}`} className="inline-flex items-center gap-1 hover:underline"><span className={`h-2 w-2 rounded-full ${goalColor(g.color).dot}`} aria-hidden="true" />{g.name}</Link>
              </span>
            ))}
            {' '}this week.
          </p>
        ) : <span />}
        <form action={saveDayHours} className="flex items-center gap-2">
          <label htmlFor="day-hours">Hours per weekday</label>
          <Input id="day-hours" name="hours" type="number" min={1} max={24} step={0.5} defaultValue={hours} className="h-8 w-16" />
          <Button type="submit" variant="ghost" size="sm">Set</Button>
        </form>
      </div>
    </div>
  );
}
