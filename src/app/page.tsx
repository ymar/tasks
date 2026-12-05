import Link from 'next/link';
import { addTask } from './actions';
import TaskRow from './task-row';
import { VIEWS, counts, listTasks, today, type View } from '@/lib/db';
import { dayLabel } from '@/lib/format';

export const dynamic = 'force-dynamic';

const NAMES: Record<View, string> = { today: 'Today', inbox: 'Inbox', scheduled: 'Scheduled', done: 'Done' };
const EMPTY: Record<View, string> = {
  today: 'Nothing for today. Enjoy it, or pull something from the Inbox.',
  inbox: 'Inbox zero. Tasks without a date land here.',
  scheduled: 'Nothing scheduled for later.',
  done: 'Nothing done yet.',
};

export default async function Home({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view: v } = await searchParams;
  const view: View = (VIEWS as readonly string[]).includes(v ?? '') ? (v as View) : 'today';
  const [tasks, n, t] = await Promise.all([listTasks(view), counts(), today()]);

  // Scheduled reads best grouped by day.
  const groups = new Map<string, typeof tasks>();
  if (view === 'scheduled') for (const x of tasks) { const k = x.date ?? x.deadline ?? ''; groups.set(k, [...(groups.get(k) ?? []), x]); }

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Tasks</h1>
      <form action={addTask} className="mt-6 flex gap-2">
        <input name="title" required autoFocus autoComplete="off" aria-label="New task" placeholder="New task… try “Call Julie !! friday 2pm 30m”" className="field min-w-0 flex-1" />
        <button className="btn-primary" type="submit">Add</button>
      </form>

      <nav aria-label="Views" className="mt-6 flex gap-1 rounded-lg bg-panel p-1 text-sm">
        {VIEWS.map((k) => (
          <Link key={k} href={`/?view=${k}`} aria-current={view === k ? 'page' : undefined}
            className="flex-1 rounded-md px-2.5 py-1 text-center text-muted hover:text-ink aria-[current=page]:bg-card aria-[current=page]:text-ink aria-[current=page]:shadow-xs">
            {NAMES[k]}
            {(k === 'today' || k === 'inbox') && n[k] > 0 ? <span className="ml-1.5 tabular-nums">{n[k]}</span> : null}
          </Link>
        ))}
      </nav>

      {tasks.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-line px-6 py-10 text-center text-sm text-muted">{EMPTY[view]}</p>
      ) : view === 'scheduled' ? (
        [...groups].map(([day, rows]) => (
          <section key={day} className="mt-6" aria-label={dayLabel(day)}>
            <h2 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">{dayLabel(day)}</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">{rows.map((x) => <TaskRow key={x.id} task={x} today={t} />)}</ul>
          </section>
        ))
      ) : (
        <ul className="mt-6 divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">{tasks.map((x) => <TaskRow key={x.id} task={x} today={t} />)}</ul>
      )}
    </>
  );
}
