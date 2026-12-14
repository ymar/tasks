import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addTask, wrapUp } from './actions';
import { Scratchpad } from './scratchpad';
import { ParkedPanel } from './parked-panel';
import TaskRow from './task-row';
import { VIEWS, cf, dayHours, getScratchpad, listGoals, listPriorities, listTasks, listWorkspaces, today, weekTasks, type Task, type View } from '@/lib/db';
import { Priorities } from './priorities';
import { mondayOf } from '@/lib/week';
import { currentScope } from '@/lib/scope';
import { addDays, dayLabel } from '@/lib/format';
import { formatMinutes } from '@/lib/duration';
import { DayCard } from './week/day-card';
import { AddField, CARD, CardDate, LIST, fmt } from './week/board';
import { readCalendars } from '@/lib/calendar';
import { Agenda, CapacityBar, DayEvents, visibleEvents } from './calendar-events';

export const dynamic = 'force-dynamic';

const NAMES: Record<View, string> = { today: 'Today', week: 'Next 7 days', inbox: 'Inbox', icebox: 'Icebox', scheduled: 'Scheduled', done: 'Done' };
const EMPTY: Record<View, string> = {
  today: 'Nothing for today. Enjoy it, or pull something from the Inbox.',
  week: 'The next seven days are clear.',
  inbox: 'Inbox zero. Tasks without a date land here.',
  icebox: 'No parked tasks yet. Add a [] item to the note and press Ctrl+Enter, or send a task here from its ⋯ menu.',
  scheduled: 'Nothing scheduled for later.',
  done: 'Nothing done yet.',
};

export default async function Home({ searchParams }: { searchParams: Promise<{ view?: string; wrapped?: string }> }) {
  const { view: v, wrapped } = await searchParams;
  const view: View = (VIEWS as readonly string[]).includes(v ?? '') ? (v as View) : 'today';
  const scope = await currentScope();
  const [tasks, t, goalList, wsList, hours, scratch] = await Promise.all([listTasks(view, scope), today(), listGoals(true), listWorkspaces(), dayHours(), view === 'icebox' ? getScratchpad(scope) : '']);
  const goals = new Map(goalList.map((g) => [g.id, g]));
  // Today shows the week's priorities above the day, so the day gets planned against them.
  const monday = mondayOf(t);
  const [prioritiesAll, thisWeek] = view === 'today' ? await Promise.all([listPriorities(monday), weekTasks(monday, scope)]) : [[], []];
  const priorities = prioritiesAll.filter((x) => !scope || !x.goal_id || goals.get(x.goal_id)?.workspace_id === scope);
  const workspaces = new Map(wsList.map((w) => [w.id, w]));
  // Calendars: today's agenda on Today, busy time and events on Next 7 days.
  const withCalendar = view === 'today' || view === 'week';
  const [calendar, env] = withCalendar ? await Promise.all([readCalendars(t, addDays(t, 7)), cf()]) : [null, null];
  const tz = env?.TIMEZONE || 'UTC';
  const wsNames = scope ? undefined : new Map(wsList.map((w) => [w.id, w.name]));
  // Under "All workspaces" each row says where it belongs.
  const row = (x: Task) => <TaskRow key={x.id} task={x} today={t} goal={x.goal_id ? goals.get(x.goal_id) : undefined} workspace={scope ? undefined : workspaces.get(x.workspace_id)} />;
  const openToday = view === 'today' && tasks.some((x) => !x.repeat && x.date && x.date <= t);

  // Scheduled reads best grouped by day.
  const groups = new Map<string, typeof tasks>();
  if (view === 'week') for (let i = 1; i <= 7; i++) groups.set(addDays(t, i), []);
  if (view === 'scheduled' || view === 'week') for (const x of tasks) { const k = x.date ?? x.deadline ?? ''; groups.set(k, [...(groups.get(k) ?? []), x]); }

  // Next 7 days: one column per day, tomorrow first, like the week board.
  const board = view === 'week';
  // The Icebox is a canvas: the note takes the page, parked tasks sit beside it.
  const icebox = view === 'icebox';
  const next7 = board ? Array.from({ length: 7 }, (_, i) => addDays(t, i + 1)) : [];
  const nextDays: [string, string][] = next7.map((d) => [d, fmt(d, { weekday: 'long' })]);
  const boardRow = (x: Task) => <TaskRow key={x.id} task={x} today={t} goal={x.goal_id ? goals.get(x.goal_id) : undefined} workspace={scope ? undefined : workspaces.get(x.workspace_id)} days={nextDays} compact />;

  return (
    // The board takes the whole canvas: full width, and on large screens the columns run to the bottom.
    <div data-full={board || icebox || undefined} className={board || icebox ? 'flex flex-col lg:h-[calc(100svh-6rem)]' : undefined}>
      <div className={`flex items-end justify-between gap-3 ${board ? 'flex-wrap gap-y-4' : ''}`}>
        <h1 className="text-3xl font-bold tracking-tight md:text-4xl">{NAMES[view]}</h1>
        {board && (
          <form action={addTask} className="flex w-full gap-2 lg:w-auto lg:min-w-[28rem]">
            <Input name="title" required autoFocus autoComplete="off" aria-label="New task" placeholder="New task… try “Call Julie !! friday 2pm 30m”" className="h-9 min-w-0 flex-1" />
            <Button type="submit">Add</Button>
          </form>
        )}
        {openToday && (
          <form action={wrapUp}>
            <input type="hidden" name="day" value={t} />
            <Button type="submit" variant="outline" size="sm" title="Move what is left today (and anything overdue) to the next weekday">Wrap up today</Button>
          </form>
        )}
      </div>
      {priorities.length > 0 && (
        <div className="mt-5"><Priorities monday={monday} mode="glance" goals={goalList} tasks={thisWeek} priorities={priorities} /></div>
      )}
      {wrapped !== undefined && view === 'today' && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">Day wrapped up. {Number(wrapped) === 1 ? '1 task moved' : `${Number(wrapped) || 0} tasks moved`} to the next weekday.</p>
      )}
      {view === 'today' && calendar && (
        <Agenda events={visibleEvents(calendar.days.get(t), scope)} busy={calendar.days.get(t)?.busy ?? 0} tz={tz} workspaces={wsNames} />
      )}
      {icebox && (
        <div className="mt-4 flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
          <Scratchpad initial={scratch} />
          <ParkedPanel count={tasks.length}>
            {tasks.length === 0
              ? <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">{EMPTY.icebox}</p>
              : <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{tasks.map(row)}</ul>}
          </ParkedPanel>
        </div>
      )}
      {!board && view !== 'icebox' && <form action={addTask} className="mt-6 flex gap-2">
        <Input name="title" required autoFocus autoComplete="off" aria-label="New task" placeholder="New task… try “Call Julie !! friday 2pm 30m”" className="h-9 min-w-0 flex-1" />
        <Button type="submit" size="lg">Add</Button>
      </form>}

      {icebox ? null : view === 'week' ? (
        <div className="-mx-4 mt-5 grid snap-x snap-mandatory auto-cols-[80%] grid-flow-col gap-3 overflow-x-auto px-4 pb-2 [contain:inline-size] sm:auto-cols-[15rem] lg:mx-0 lg:min-h-0 lg:flex-1 lg:auto-cols-[minmax(7.5rem,1fr)] lg:px-0">
          {next7.map((d) => {
            const rows = groups.get(d) ?? [];
            const used = rows.reduce((n, x) => n + (x.estimate ?? 0), 0);
            const weekend = [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());
            const busy = weekend ? 0 : Math.min(calendar?.days.get(d)?.busy ?? 0, hours * 60);
            const cap = hours * 60 - busy;
            const over = !weekend && used > cap;
            const name = fmt(d, { weekday: 'long' });
            return (
              <DayCard key={d} to={d} label={dayLabel(d)} className={`${CARD} min-h-[22rem] snap-start lg:min-h-0 lg:px-3 border-border ${weekend ? 'bg-muted/40' : ''}`}>
                <header className="flex items-end justify-between gap-2 pb-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <h2 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">{name}</h2>
                    <span className={`whitespace-nowrap text-xs tabular-nums ${over ? 'font-medium text-destructive' : 'text-muted-foreground'}`} title={weekend ? 'Estimated time planned' : `Estimated time planned against the day's hours${busy ? ` minus ${formatMinutes(busy)} of meetings` : ''}`}>
                      {weekend ? (used ? formatMinutes(used) : '\u00a0') : `${formatMinutes(used).replace(/^0m$/, '0h')} / ${formatMinutes(cap)}`}
                    </span>
                  </div>
                  <CardDate from={d} to={d} month={d === next7[0] || d.endsWith('-01')} />
                </header>
                {weekend ? <div className="mb-1.5 h-px bg-border" aria-hidden="true" /> : <CapacityBar busy={busy} used={used} hours={hours * 60} over={over} />}
                <DayEvents events={visibleEvents(calendar?.days.get(d), scope)} busy={busy} tz={tz} workspaces={wsNames} />
                <ul data-list className={`${LIST} -mx-2 min-h-0 overflow-y-auto px-2`}>{rows.map(boardRow)}</ul>
                <AddField label={name} date={d} />
              </DayCard>
            );
          })}
        </div>
      ) : tasks.length === 0 ? (
        <p className={`mt-8 rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground`}>{EMPTY[view]}</p>
      ) : view === 'scheduled' ? (
        [...groups].map(([day, rows]) => (
          <section key={day} className="mt-6" aria-label={dayLabel(day)}>
            <h2 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">{dayLabel(day)}</h2>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{rows.length ? rows.map(row) : <li className="px-3.5 py-2.5 text-sm text-muted-foreground">Nothing planned</li>}</ul>
          </section>
        ))
      ) : (
        <ul className={`mt-6 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card`}>{tasks.map(row)}</ul>
      )}
    </div>
  );
}
