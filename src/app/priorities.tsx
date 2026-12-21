import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addWeekPriority, deleteWeekPriority, toggleWeekPriority } from './actions';
import { GoalOptions } from './goal-options';
import { MAX_PRIORITIES, type Goal, type Task, type WeekPriority } from '@/lib/db';
import { goalColor } from '@/lib/goals';
import { subtree } from '@/lib/rollup';

/** How the week's tasks under a priority's goal stand: done of all. */
function progress(p: WeekPriority, goals: Goal[], tasks: Task[]) {
  if (!p.goal_id) return null;
  const ids = subtree(p.goal_id, goals);
  const mine = tasks.filter((x) => x.goal_id && ids.has(x.goal_id));
  return { all: mine.length, done: mine.filter((x) => x.done_at).length };
}

/**
 * The week's priorities. `mode` "plan" (week board) can add and remove; "glance" (Today) only
 * ticks; "review" shows what was ticked and what was missed.
 */
export function Priorities({ monday, priorities, goals, tasks, mode, full }: {
  monday: string;
  priorities: WeekPriority[];
  goals: Goal[];
  tasks: Task[];
  mode: 'plan' | 'glance' | 'review';
  full?: boolean;
}) {
  const byId = new Map(goals.map((g) => [g.id, g]));
  const pickable = goals.filter((g) => !g.archived_at && !g.closed_at);
  return (
    <section aria-label="Priorities this week" className="rounded-xl border border-border bg-card">
      <header className="flex items-baseline justify-between gap-2 px-3.5 pt-3">
        <h2 className="text-sm font-semibold">Priorities this week</h2>
        {mode === 'glance' && <Link href={`/week?start=${monday}`} className="text-xs text-muted-foreground hover:underline">Plan the week</Link>}
        {mode === 'plan' && <span className="text-xs text-muted-foreground">{priorities.length} of {MAX_PRIORITIES}</span>}
      </header>
      {priorities.length === 0 && mode !== 'glance' && (
        <p className="px-3.5 py-2 text-sm text-muted-foreground">
          {mode === 'plan' ? 'Pick three to five things that would make this week count, each tied to a goal.' : 'No priorities were set for this week.'}
        </p>
      )}
      <ul className="mt-1 divide-y divide-border">
        {priorities.map((p) => {
          const g = p.goal_id ? byId.get(p.goal_id) : undefined;
          const pr = progress(p, goals, tasks);
          const done = !!p.done_at;
          return (
            <li key={p.id} data-priority={p.id} data-done={done} className="flex items-center gap-3 px-3.5 py-2">
              {mode === 'review' ? (
                <span className={`w-12 shrink-0 text-xs font-medium ${done ? 'text-emerald-700' : 'text-amber-700'}`}>{done ? '✓ done' : 'missed'}</span>
              ) : (
                <form action={toggleWeekPriority}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="done" value={done ? '0' : '1'} />
                  <button type="submit" role="checkbox" aria-checked={done} aria-label={`${done ? 'Reopen' : 'Done'}: ${p.title}`}
                    className="flex h-5 w-5 items-center justify-center rounded-full border border-input text-primary-foreground aria-checked:border-primary aria-checked:bg-primary">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={done ? '' : 'opacity-0'}><path d="M20 6 9 17l-5-5" /></svg>
                  </button>
                </form>
              )}
              <span className={`min-w-0 flex-1 truncate text-[15px] ${done && mode !== 'review' ? 'text-muted-foreground line-through' : ''}`}>{p.title}</span>
              <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                {g && (
                  <Link href={`/goals/${g.id}`} title={`Goal: ${g.path}`} className="flex max-w-40 items-center gap-1 hover:underline">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${goalColor(g.color).dot}`} aria-hidden="true" />
                    <span className="hidden truncate sm:inline">{g.name}</span>
                  </Link>
                )}
                {pr && <span className="tabular-nums" title="Tasks this week under its goal: finished of all">{pr.done}/{pr.all} tasks</span>}
              </span>
              {mode === 'plan' && (
                <form action={deleteWeekPriority}>
                  <input type="hidden" name="id" value={p.id} />
                  <button type="submit" aria-label={`Remove priority: ${p.title}`} className="rounded px-1 text-muted-foreground hover:text-destructive">×</button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
      {mode === 'plan' && (priorities.length < MAX_PRIORITIES ? (
        <form action={addWeekPriority} className="flex flex-wrap gap-2 border-t border-border px-2 py-2">
          <input type="hidden" name="start" value={monday} />
          <Input name="title" required autoComplete="off" maxLength={200} aria-label="New priority" placeholder="A priority… like “Send two proposals”" className="h-8 min-w-0 flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent" />
          <select name="goal_id" aria-label="Goal for the new priority" defaultValue="" className="h-8 max-w-56 rounded-lg border border-input bg-transparent px-2 text-sm">
            <option value="">No goal</option>
            <GoalOptions goals={pickable} />
          </select>
          <Button type="submit" size="sm" variant="outline">Add</Button>
        </form>
      ) : (
        <p className="border-t border-border px-3.5 py-2 text-xs text-muted-foreground">{full ? 'Five is the limit. ' : ''}That&apos;s five: drop one before adding another.</p>
      ))}
    </section>
  );
}
