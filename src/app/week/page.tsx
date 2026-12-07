import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addTask, rollOverWeek, saveDayHours, wrapUp } from '../actions';
import { startNextWeek } from './actions';
import { DayCard } from './day-card';
import { Intention } from './intention';
import { WeekMenu } from './week-menu';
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
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
/** The date at the right of a card's header: small month over a big day number, as on a desk calendar. */
function CardDate({ from, to }: { from: string; to: string }) {
  const month = fmt(from, { month: 'short' }) + (from.slice(0, 7) === to.slice(0, 7) ? '' : `–${fmt(to, { month: 'short' })}`);
  const day = fmt(from, { day: 'numeric' }) + (from === to ? '' : `–${fmt(to, { day: 'numeric' })}`);
  return (
    <span className="flex shrink-0 items-baseline gap-1.5">
      <span className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{month}</span>
      <span className="text-[28px] font-semibold leading-[0.9] tabular-nums">{day}</span>
    </span>
  );
}

export default async function WeekPage({ searchParams }: { searchParams: Promise<{ start?: string; wrapped?: string; closed?: string; full?: string }> }) {
  const { start, wrapped, closed, full } = await searchParams;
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

  const lastMonday = addDays(thisMonday, -7);
  const [lastWeek, lastTasks] = isCurrent ? await Promise.all([getWeek(lastMonday), weekTasks(lastMonday, scope)]) : [null, []];
  // Last week had something on it and nobody has looked back at it yet.
  const waiting = !!lastWeek && !lastWeek.reviewed_at && lastTasks.length > 0;
  // Saturday or Sunday of the current week: the week can be closed early.
  const weekend = isCurrent && t >= addDays(monday, 5);
  const open = tasks.filter((x) => !x.done_at).length;
  const weekdays = cols.filter((c) => c.weekday);
  const weekPlanned = minutes(everything.filter((x) => planned(x) >= monday && planned(x) <= addDays(monday, 4)));
  const weekCap = hours * 60 * weekdays.length;
  const card = 'flex flex-col rounded-2xl border bg-card px-4 pb-2.5 pt-3.5 shadow-xs transition-[border-color,box-shadow] hover:border-foreground/20 hover:shadow-sm';
  // Board rows: tighter than a list page, no dividers, dim while being dragged or moved.
  const list = 'flex-1 [&>li]:-mx-2 [&>li]:gap-2.5 [&>li]:rounded-lg [&>li]:px-2 [&>li]:py-1.5 [&>li]:hover:bg-muted/60 [&>li[data-dragging]]:opacity-40 [&>li[data-moving]]:opacity-40 [&>li[draggable=true]]:cursor-grab [&>li]:relative [&>li]:flex-wrap [&>li]:items-start [&>li]:gap-y-0.5 [&>li>form]:pt-px [&>li>a]:basis-[calc(100%-1.875rem)] [&>li>a]:whitespace-normal [&>li>a]:break-words [&>li>a]:leading-snug [&>li>span]:ml-[1.875rem] [&>li>span:empty]:hidden [&>li>button]:absolute [&>li>button]:right-1 [&>li>button]:top-1 [&>li>button]:bg-card [&>li>button]:shadow-xs pointer-fine:[&>li>button]:opacity-0 pointer-fine:[&>li:hover>button]:opacity-100 pointer-fine:[&>li:focus-within>button]:opacity-100 pointer-fine:[&>li>button[aria-expanded=true]]:opacity-100';

  const addField = (label: string, date?: string) => (
    <form action={addTask} className="mt-1">
      {date && <input type="hidden" name="date" value={date} />}
      <Input name="title" required autoComplete="off" data-add aria-label={`Add to ${label}`} placeholder="+ Add"
        className="h-8 border-0 bg-transparent px-0 text-[15px] shadow-none placeholder:text-muted-foreground/70 focus-visible:ring-0 dark:bg-transparent" />
    </form>
  );

  return (
    <div data-wide className="@container">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-64 flex-1">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Week {isoWeek(monday)} · {weekRange(monday)}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight md:text-4xl">Week of {fmt(monday, { day: 'numeric', month: 'long' })}</h1>
          <Intention key={monday} monday={monday} text={week.intention} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
          <span className="tabular-nums">
            {open} open · {tasks.length - open} done
            {weekPlanned > 0 && (
              <>{' · '}<span className={weekPlanned > weekCap ? 'font-medium text-destructive' : ''} title={`Estimated time Monday to Friday, against ${formatMinutes(weekCap)}`}>{formatMinutes(weekPlanned)} of {formatMinutes(weekCap)}</span></>
            )}
          </span>
          {weekend && (
            <form action={startNextWeek}>
              <input type="hidden" name="monday" value={monday} />
              <Button type="submit" size="sm" variant="outline" title="It's the weekend: close this week now and triage what's left into next week">Start next week</Button>
            </form>
          )}
          <nav aria-label="Weeks" className="flex items-center">
            <Button variant="ghost" size="icon-sm" aria-label="Previous week" nativeButton={false} render={<Link href={`/week?start=${addDays(monday, -7)}`} />}>‹</Button>
            {!isCurrent && <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/week" />}>This week</Button>}
            <Button variant="ghost" size="icon-sm" aria-label="Next week" nativeButton={false} render={<Link href={`/week?start=${addDays(monday, 7)}`} />}>›</Button>
          </nav>
          <WeekMenu monday={monday} lastMonday={addDays(monday, -7)} waiting={waiting} />
        </div>
      </header>

      <div className="mt-5">
        <Priorities monday={monday} mode="plan" full={!!full} goals={goalList} tasks={tasks}
          priorities={prioritiesAll.filter((x) => !scope || !x.goal_id || goals.get(x.goal_id)?.workspace_id === scope)} />
      </div>

      {wrapped !== undefined && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">Day wrapped up. {Number(wrapped) === 1 ? '1 task moved' : `${Number(wrapped) || 0} tasks moved`} to the next weekday.</p>
      )}
      {closed !== undefined && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          Started the week of {fmt(monday, { day: 'numeric', month: 'long' })}. {Number(closed) === 1 ? '1 unfinished task is' : `${Number(closed) || 0} unfinished tasks are`} in Notes.{' '}
          <Link href={`/review?start=${addDays(monday, -7)}`} className="underline underline-offset-2">Review last week</Link>
        </p>
      )}

      <div className="mt-6 grid grid-cols-1 gap-3.5 @3xl:grid-cols-6 @5xl:grid-cols-10">
        {cols.map((c) => {
          const rows = tasks.filter((x) => planned(x) >= c.from && planned(x) <= c.to);
          const left = rows.filter((x) => !x.done_at);
          const used = minutes(everything.filter((x) => planned(x) >= c.from && planned(x) <= c.to));
          const elsewhere = used - minutes(rows);
          const cap = hours * 60;
          const over = c.weekday && used > cap;
          const isToday = t >= c.from && t <= c.to;
          return (
            <DayCard key={c.key} to={c.from} label={c.label}
              className={`${card} ${c.weekday ? 'min-h-[150px] @3xl:col-span-2 @3xl:min-h-[200px] @5xl:min-h-[270px]' : '@3xl:col-span-2 @5xl:col-span-4 @5xl:min-h-[190px]'} ${isToday ? 'border-transparent shadow-md ring-1 ring-foreground/10 hover:shadow-lg' : 'border-border'}`}>
              <header className="flex items-end justify-between gap-2 pb-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <h2 className={`text-[11px] font-semibold uppercase tracking-[0.09em] ${isToday ? 'text-foreground' : 'text-muted-foreground'}`}>
                    {c.label}{isToday && <span className="sr-only"> (today)</span>}
                  </h2>
                  {c.weekday ? (
                    <span className={`text-xs tabular-nums ${over ? 'font-medium text-destructive' : 'text-muted-foreground'}`} title={`Estimated time planned against the day's hours${elsewhere ? `, including ${formatMinutes(elsewhere)} in other workspaces` : ''}`}>
                      {formatMinutes(used || 0).replace(/^0m$/, '0h')} / {formatMinutes(cap)}
                    </span>
                  ) : used ? <span className="text-xs tabular-nums text-muted-foreground">{formatMinutes(used)}</span> : null}
                </div>
                <CardDate from={c.from} to={c.to} />
              </header>
              {/* The header's rule doubles as the day's capacity bar. */}
              <div className="mb-1.5 h-px bg-border" aria-hidden="true">
                {c.weekday && used > 0 && <div className={`h-0.5 -translate-y-px rounded-full ${over ? 'bg-destructive' : 'bg-foreground/50'}`} style={{ width: `${Math.min(100, (used / cap) * 100)}%` }} />}
              </div>
              {elsewhere > 0 && <p className="text-[11px] text-muted-foreground">Includes {formatMinutes(elsewhere)} in other workspaces</p>}
              <ul data-list className={list}>{rows.map(row)}</ul>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">{addField(c.label, c.from)}</div>
                {isToday && left.some((x) => !x.repeat) && (
                  <form action={wrapUp}>
                    <input type="hidden" name="day" value={t} />
                    <input type="hidden" name="back" value="week" />
                    <Button type="submit" size="xs" variant="ghost" title="Move what is left to the next weekday">Wrap up</Button>
                  </form>
                )}
              </div>
            </DayCard>
          );
        })}

        <DayCard to="someday" label="Notes" className={`${card} border-border bg-muted/40 @3xl:col-span-6 @5xl:min-h-[190px]`}>
          <header className="flex items-end justify-between gap-2 pb-2">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">Notes</h2>
              <span className="text-xs text-muted-foreground/80">inbox · triage</span>
            </div>
            <span className="text-xs tabular-nums text-muted-foreground">{inbox.length || ''}</span>
          </header>
          <div className="mb-1.5 h-px bg-border" aria-hidden="true" />
          {carried.length > 0 && (
            <div className="my-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 dark:border-amber-900 dark:bg-amber-950/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm"><strong>{carried.length}</strong> {carried.length === 1 ? 'task' : 'tasks'} left over from earlier weeks.</p>
                <form action={rollOverWeek}>
                  <input type="hidden" name="monday" value={monday} />
                  <Button type="submit" size="xs" variant="outline" title="Takes their date off so you can place them again (repeating tasks stay put)">Move to Notes</Button>
                </form>
              </div>
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-muted-foreground">Show them</summary>
                <ul className="mt-1.5 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">{carried.map((x) => <TaskRow key={x.id} task={x} today={t} goal={x.goal_id ? goals.get(x.goal_id) : undefined} days={moveDays} />)}</ul>
              </details>
            </div>
          )}
          {inbox.length === 0 && carried.length === 0 && (
            <p className="py-1 text-sm italic text-muted-foreground">Anything without a day lives here. Unfinished tasks land here when a week rolls over.</p>
          )}
          <ul data-list className={`${list} @5xl:columns-2 @5xl:gap-6 [&>li]:break-inside-avoid`}>{inbox.map(row)}</ul>
          {addField('Notes')}
        </DayCard>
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
