import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { notFound } from 'next/navigation';
import { X } from 'lucide-react';
import { addBlockerAction, addStepAction, promoteStepAction, remove, removeBlockerAction, removeStepAction, save, toggleStep } from '../../actions';
import { blockerCandidates, getTask, listGoals, listSteps, listWorkspaces, taskLinks, type Task } from '@/lib/db';
import { formatMinutes } from '@/lib/duration';
import { StepTitle } from './step-title';
import { GoalOptions } from '../../goal-options';
import { ObjectPicker } from '../../objects/object-picker';
import { allObjectRefs, listTypes, taskObjects } from '@/lib/objects';

export const dynamic = 'force-dynamic';

export default async function TaskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const [t, goals, wsList, steps, links, candidates, linked, objects, types] = await Promise.all([
    getTask(id), listGoals(true), listWorkspaces(), listSteps(id), taskLinks(id), blockerCandidates(id), taskObjects(id), allObjectRefs(), listTypes(),
  ]);
  if (!t) notFound();
  const shown = goals.filter((g) => (!g.archived_at && !g.closed_at) || g.id === t.goal_id);
  const wsName = new Map(wsList.map((w) => [w.id, w.name]));
  const openBlockers = links.blockers.filter((b) => !b.done_at);
  return (
    <>
      <Link href="/" className="text-sm text-muted-foreground hover:text-ink">← Tasks</Link>
      <form action={save} className="mt-4 space-y-4">
        <input type="hidden" name="id" value={t.id} />
        <label className="block">
          <span className="sr-only">Title</span>
          <Input name="title" required defaultValue={t.title} aria-label="Title" className="h-auto border-0 bg-transparent px-0 text-3xl font-bold tracking-tight shadow-none focus-visible:ring-0 md:text-3xl dark:bg-transparent" />
        </label>
        {error === 'title' && <p role="alert" className="text-sm text-destructive">A task needs a title.</p>}
        {openBlockers.length > 0 && !t.done_at && (
          <p className="text-sm text-amber-700 dark:text-amber-400" data-blocked-note>
            Blocked: waiting on {openBlockers.length === 1 ? <Link href={`/task/${openBlockers[0].id}`} className="underline">{openBlockers[0].title}</Link> : `${openBlockers.length} tasks`}.
          </p>
        )}
        {t.iced_at && !t.done_at && (
          <p className="text-sm text-muted-foreground" data-iced-note>In the Icebox. Give it a day or a deadline to take it out.</p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="f-date">Planned for</Label><Input type="date" id="f-date" name="date" defaultValue={t.date ?? ''} /></div>
          <div className="space-y-1.5"><Label htmlFor="f-time">Time</Label><Input id="f-time" name="time" defaultValue={t.time ?? ''} placeholder="2pm or 14:00" /></div>
          <div className="space-y-1.5"><Label htmlFor="f-deadline">Deadline</Label><Input type="date" id="f-deadline" name="deadline" defaultValue={t.deadline ?? ''} /></div>
          <div className="space-y-1.5"><Label htmlFor="f-estimate">Estimate</Label><Input id="f-estimate" name="estimate" defaultValue={t.estimate ? formatMinutes(t.estimate) : ''} placeholder="30m, 2h, 1h30" /></div>
          <div className="space-y-1.5"><Label htmlFor="f-repeat">Repeat</Label>
            <select id="f-repeat" name="repeat" defaultValue={t.repeat ?? ''} className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"><option value="">Never</option><option>Daily</option><option>Weekdays</option><option>Weekly</option><option>Monthly</option><option>Yearly</option></select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="f-goal">Goal</Label>
            <select id="f-goal" name="goal_id" defaultValue={t.goal_id ?? ''} className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm">
              <option value="">No goal</option>
              <GoalOptions goals={shown} />
            </select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="f-workspace">Workspace</Label>
            <select id="f-workspace" name="workspace_id" defaultValue={t.workspace_id} aria-describedby="f-workspace-hint" className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm">
              {wsList.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            <p id="f-workspace-hint" className="text-xs text-muted-foreground">A task with a goal follows the goal&apos;s workspace.</p>
          </div>
          <div className="space-y-1.5"><Label htmlFor="f-priority">Priority</Label>
            <select id="f-priority" name="priority" defaultValue={t.priority ?? ''} className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"><option value="">None</option><option>High</option><option>Medium</option><option>Low</option></select>
          </div>
        </div>
        <div className="space-y-1.5">
          <span className="text-sm font-medium">Linked objects</span>
          <ObjectPicker name="objects" label="Linked objects" initial={linked} objects={objects} types={types.map(({ id, name, plural, icon }) => ({ id, name, plural, icon }))} />
        </div>
        {t.carries > 0 && !t.done_at && <p className="text-sm text-muted-foreground">Pushed on {t.carries === 1 ? 'once' : `${t.carries} times`} without getting done.</p>}
        <div className="space-y-1.5"><Label htmlFor="f-notes">Notes</Label><Textarea id="f-notes" name="notes" defaultValue={t.notes} rows={8} /></div>
        <div className="flex items-center gap-2">
          <Button type="submit">Save</Button>
          <Button variant="outline" nativeButton={false} render={<Link href="/" />}>Cancel</Button>
        </div>
      </form>

      <section aria-labelledby="steps-h" className="mt-8">
        <h2 id="steps-h" className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Steps {steps.length > 0 && <span className="normal-case">· {steps.filter((s) => s.done_at).length} of {steps.length} done</span>}
        </h2>
        {steps.length > 0 && (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" aria-label="Steps">
            {steps.map((s) => (
              <li key={s.id} className="flex items-center gap-2 px-3 py-1.5" data-step={s.id} data-done={!!s.done_at}>
                <form action={toggleStep}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="task_id" value={t.id} />
                  <input type="hidden" name="done" value={s.done_at ? '0' : '1'} />
                  <button type="submit" role="checkbox" aria-checked={!!s.done_at} aria-label={`${s.done_at ? 'Reopen step' : 'Step done'}: ${s.title}`}
                    className="flex h-4 w-4 items-center justify-center rounded border border-input text-primary-foreground aria-checked:border-primary aria-checked:bg-primary">
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={s.done_at ? '' : 'opacity-0'}><path d="M20 6 9 17l-5-5" /></svg>
                  </button>
                </form>
                <StepTitle id={s.id} taskId={t.id} title={s.title} done={!!s.done_at} />
                <form action={promoteStepAction}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="task_id" value={t.id} />
                  <Button type="submit" variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" title="Turn this step into its own task. This task then waits on it.">Make task</Button>
                </form>
                <form action={removeStepAction}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="task_id" value={t.id} />
                  <Button type="submit" variant="ghost" size="icon-sm" aria-label={`Delete step: ${s.title}`} className="text-muted-foreground hover:text-destructive"><X /></Button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form action={addStepAction} className="mt-2 flex gap-2">
          <input type="hidden" name="task_id" value={t.id} />
          <Input name="title" required autoComplete="off" aria-label="New step" placeholder="Add a step…" className="h-8 min-w-0 flex-1" maxLength={300} />
          <Button type="submit" variant="outline" size="sm">Add step</Button>
        </form>
      </section>

      <section aria-labelledby="blocked-h" className="mt-8">
        <h2 id="blocked-h" className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Blocked by</h2>
        {error === 'loop' && <p role="alert" className="mb-2 text-sm text-destructive">That task already waits on this one, so it can&apos;t block it too.</p>}
        {links.blockers.length > 0 && (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" aria-label="Blocked by">
            {links.blockers.map((b) => <LinkRow key={b.id} task={b} ws={t.workspace_id !== b.workspace_id ? wsName.get(b.workspace_id) : undefined}>
              <form action={removeBlockerAction}>
                <input type="hidden" name="task_id" value={t.id} />
                <input type="hidden" name="blocker_id" value={b.id} />
                <Button type="submit" variant="ghost" size="icon-sm" aria-label={`Remove blocker: ${b.title}`} className="text-muted-foreground hover:text-destructive"><X /></Button>
              </form>
            </LinkRow>)}
          </ul>
        )}
        {candidates.length > 0 ? (
          <form action={addBlockerAction} className="mt-2 flex gap-2">
            <input type="hidden" name="task_id" value={t.id} />
            <select name="blocker_id" required defaultValue="" aria-label="Task that blocks this one" className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-transparent px-2.5 text-sm">
              <option value="" disabled>Pick a task this one waits on…</option>
              {candidates.map((c) => <option key={c.id} value={c.id}>{c.title}{c.workspace_id !== t.workspace_id ? ` (${wsName.get(c.workspace_id) ?? c.workspace_id})` : ''}</option>)}
            </select>
            <Button type="submit" variant="outline" size="sm">Add blocker</Button>
          </form>
        ) : links.blockers.length === 0 && <p className="text-sm text-muted-foreground">No other open tasks to pick from.</p>}
        {links.blocking.length > 0 && (
          <>
            <h2 className="mt-6 mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Blocks</h2>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" aria-label="Blocks">
              {links.blocking.map((b) => <LinkRow key={b.id} task={b} ws={t.workspace_id !== b.workspace_id ? wsName.get(b.workspace_id) : undefined} />)}
            </ul>
          </>
        )}
      </section>

      <form action={remove} className="mt-8 border-t border-border pt-4">
        <input type="hidden" name="id" value={t.id} />
        <Button variant="ghost" type="submit" className="text-muted-foreground-foreground hover:text-destructive">Delete task</Button>
      </form>
    </>
  );
}

/** A linked task: its done state, title (to open it) and, when it lives elsewhere, its workspace. */
function LinkRow({ task: b, ws, children }: { task: Task; ws?: string; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 px-3 py-1.5 text-sm" data-link={b.id} data-done={!!b.done_at}>
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${b.done_at ? 'bg-emerald-500' : 'bg-amber-500'}`} />
      <Link href={`/task/${b.id}`} className={`min-w-0 flex-1 truncate hover:underline ${b.done_at ? 'text-muted-foreground line-through' : ''}`}>{b.title}</Link>
      {ws && <span className="text-xs text-muted-foreground">{ws}</span>}
      <span className="sr-only">{b.done_at ? 'done' : 'open'}</span>
      {children}
    </li>
  );
}
