import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addTask, wrapUp } from './actions';
import TaskRow from './task-row';
import { VIEWS, listGoals, listPriorities, listTasks, listWorkspaces, today, weekTasks, type Task, type View } from '@/lib/db';
import { Priorities } from './priorities';
import { mondayOf } from '@/lib/week';
import { currentScope } from '@/lib/scope';
import { addDays, dayLabel } from '@/lib/format';

export const dynamic = 'force-dynamic';

const NAMES: Record<View, string> = { today: 'Today', week: 'Next 7 days', inbox: 'Inbox', scheduled: 'Scheduled', done: 'Done' };
const EMPTY: Record<View, string> = {
  today: 'Nothing for today. Enjoy it, or pull something from the Inbox.',
  week: 'The next seven days are clear.',
  inbox: 'Inbox zero. Tasks without a date land here.',
  scheduled: 'Nothing scheduled for later.',
  done: 'Nothing done yet.',
};

export default async function Home({ searchParams }: { searchParams: Promise<{ view?: string; wrapped?: string }> }) {
  const { view: v, wrapped } = await searchParams;
  const view: View = (VIEWS as readonly string[]).includes(v ?? '') ? (v as View) : 'today';
  const scope = await currentScope();
  const [tasks, t, goalList, wsList] = await Promise.all([listTasks(view, scope), today(), listGoals(true), listWorkspaces()]);
  const goals = new Map(goalList.map((g) => [g.id, g]));
  // Today shows the week's priorities above the day, so the day gets planned against them.
  const monday = mondayOf(t);
  const [prioritiesAll, thisWeek] = view === 'today' ? await Promise.all([listPriorities(monday), weekTasks(monday, scope)]) : [[], []];
  const priorities = prioritiesAll.filter((x) => !scope || !x.goal_id || goals.get(x.goal_id)?.workspace_id === scope);
  const workspaces = new Map(wsList.map((w) => [w.id, w]));
  // Under "All workspaces" each row says where it belongs.
  const row = (x: Task) => <TaskRow key={x.id} task={x} today={t} goal={x.goal_id ? goals.get(x.goal_id) : undefined} workspace={scope ? undefined : workspaces.get(x.workspace_id)} />;
  const openToday = view === 'today' && tasks.some((x) => !x.repeat && x.date && x.date <= t);

  // Scheduled reads best grouped by day.
  const groups = new Map<string, typeof tasks>();
  if (view === 'week') for (let i = 1; i <= 7; i++) groups.set(addDays(t, i), []);
  if (view === 'scheduled' || view === 'week') for (const x of tasks) { const k = x.date ?? x.deadline ?? ''; groups.set(k, [...(groups.get(k) ?? []), x]); }

  return (
    <>
      <div className="flex items-end justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight md:text-4xl">{NAMES[view]}</h1>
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
      <form action={addTask} className="mt-6 flex gap-2">
        <Input name="title" required autoFocus autoComplete="off" aria-label="New task" placeholder="New task… try “Call Julie !! friday 2pm 30m”" className="h-9 min-w-0 flex-1" />
        <Button type="submit" size="lg">Add</Button>
      </form>

      {tasks.length === 0 && view !== 'week' ? (
        <p className="mt-8 rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">{EMPTY[view]}</p>
      ) : view === 'scheduled' || view === 'week' ? (
        [...groups].map(([day, rows]) => (
          <section key={day} className="mt-6" aria-label={dayLabel(day)}>
            <h2 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">{dayLabel(day)}</h2>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{rows.length ? rows.map(row) : <li className="px-3.5 py-2.5 text-sm text-muted-foreground">Nothing planned</li>}</ul>
          </section>
        ))
      ) : (
        <ul className="mt-6 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{tasks.map(row)}</ul>
      )}
    </>
  );
}
