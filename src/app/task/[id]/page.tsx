import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { notFound } from 'next/navigation';
import { remove, save } from '../../actions';
import { getTask } from '@/lib/db';
import { formatMinutes } from '@/lib/duration';

export const dynamic = 'force-dynamic';

export default async function TaskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const t = await getTask(id);
  if (!t) notFound();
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
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="f-date">Planned for</Label><Input type="date" id="f-date" name="date" defaultValue={t.date ?? ''} /></div>
          <div className="space-y-1.5"><Label htmlFor="f-time">Time</Label><Input id="f-time" name="time" defaultValue={t.time ?? ''} placeholder="2pm or 14:00" /></div>
          <div className="space-y-1.5"><Label htmlFor="f-deadline">Deadline</Label><Input type="date" id="f-deadline" name="deadline" defaultValue={t.deadline ?? ''} /></div>
          <div className="space-y-1.5"><Label htmlFor="f-estimate">Estimate</Label><Input id="f-estimate" name="estimate" defaultValue={t.estimate ? formatMinutes(t.estimate) : ''} placeholder="30m, 2h, 1h30" /></div>
          <div className="space-y-1.5"><Label htmlFor="f-repeat">Repeat</Label>
            <select id="f-repeat" name="repeat" defaultValue={t.repeat ?? ''} className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"><option value="">Never</option><option>Daily</option><option>Weekdays</option><option>Weekly</option><option>Monthly</option><option>Yearly</option></select>
          </div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="f-priority">Priority</Label>
            <select id="f-priority" name="priority" defaultValue={t.priority ?? ''} className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"><option value="">None</option><option>High</option><option>Medium</option><option>Low</option></select>
          </div>
        </div>
        <div className="space-y-1.5"><Label htmlFor="f-notes">Notes</Label><Textarea id="f-notes" name="notes" defaultValue={t.notes} rows={8} /></div>
        <div className="flex items-center gap-2">
          <Button type="submit">Save</Button>
          <Button variant="outline" nativeButton={false} render={<Link href="/" />}>Cancel</Button>
        </div>
      </form>
      <form action={remove} className="mt-8 border-t border-border pt-4">
        <input type="hidden" name="id" value={t.id} />
        <Button variant="ghost" type="submit" className="text-muted-foreground-foreground hover:text-destructive">Delete task</Button>
      </form>
    </>
  );
}
