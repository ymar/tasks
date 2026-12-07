import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addTask, archiveGoal, editGoal } from '../../actions';
import TaskRow from '../../task-row';
import { getGoal, goalTasks, listWorkspaces, today } from '@/lib/db';
import { formatMinutes } from '@/lib/duration';
import { GOAL_COLORS, goalColor } from '@/lib/goals';

export const dynamic = 'force-dynamic';

export default async function GoalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [g, t, wsList] = await Promise.all([getGoal(id), today(), listWorkspaces()]);
  if (!g) notFound();
  const { open, done } = await goalTasks(id);
  const openMinutes = open.reduce((n, x) => n + (x.estimate ?? 0), 0);

  return (
    <>
      <Link href="/goals" className="text-sm text-muted-foreground hover:text-foreground">← Goals</Link>
      <form action={editGoal} className="mt-4 flex flex-wrap items-center gap-3">
        <input type="hidden" name="id" value={g.id} />
        <span className={`h-3 w-3 shrink-0 rounded-full ${goalColor(g.color).dot}`} aria-hidden="true" />
        <Input name="name" required defaultValue={g.name} aria-label="Goal name" maxLength={120}
          className="h-auto min-w-0 flex-1 border-0 bg-transparent px-0 text-3xl font-bold tracking-tight shadow-none focus-visible:ring-0 md:text-3xl dark:bg-transparent" />
        <select name="color" defaultValue={g.color} aria-label="Colour" className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm">
          {GOAL_COLORS.map((c, i) => <option key={c.name} value={i}>{c.name}</option>)}
        </select>
        <select name="workspace_id" defaultValue={g.workspace_id} aria-label="Goal workspace" title="Moving a goal takes its tasks along" className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm">
          {wsList.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <Button type="submit" variant="outline" size="sm">Save</Button>
      </form>
      {g.archived_at && <p className="mt-2 text-sm text-amber-700">Archived. Its tasks keep the link.</p>}

      <form action={addTask} className="mt-6 flex gap-2">
        <input type="hidden" name="goal_id" value={g.id} />
        <Input name="title" required autoComplete="off" aria-label="New task for this goal" placeholder="Next step… try “Draft the outline friday 1h”" className="h-9 min-w-0 flex-1" />
        <Button type="submit" size="lg">Add</Button>
      </form>

      <h2 className="mt-8 mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Open {open.length > 0 && <span className="normal-case">· {open.length}{openMinutes ? ` · ${formatMinutes(openMinutes)} estimated` : ''}</span>}
      </h2>
      {open.length ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{open.map((x) => <TaskRow key={x.id} task={x} today={t} />)}</ul>
      ) : <p className="rounded-xl border border-dashed border-border px-6 py-6 text-center text-sm text-muted-foreground">Nothing open. Add the next step above.</p>}

      {done.length > 0 && (
        <>
          <h2 className="mt-8 mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Recently finished</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{done.map((x) => <TaskRow key={x.id} task={x} today={t} />)}</ul>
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
