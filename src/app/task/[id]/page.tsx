import Link from 'next/link';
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
      <Link href="/" className="text-sm text-muted hover:text-ink">← Tasks</Link>
      <form action={save} className="mt-4 space-y-4">
        <input type="hidden" name="id" value={t.id} />
        <label className="block">
          <span className="sr-only">Title</span>
          <input name="title" required defaultValue={t.title} aria-label="Title" className="w-full bg-transparent text-3xl font-bold tracking-tight focus:outline-none" />
        </label>
        {error === 'title' && <p role="alert" className="text-sm text-red-600">A task needs a title.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm"><span className="mb-1 block text-muted">Planned for</span><input type="date" name="date" defaultValue={t.date ?? ''} className="field" /></label>
          <label className="block text-sm"><span className="mb-1 block text-muted">Time</span><input name="time" defaultValue={t.time ?? ''} placeholder="2pm or 14:00" className="field" /></label>
          <label className="block text-sm"><span className="mb-1 block text-muted">Deadline</span><input type="date" name="deadline" defaultValue={t.deadline ?? ''} className="field" /></label>
          <label className="block text-sm"><span className="mb-1 block text-muted">Estimate</span><input name="estimate" defaultValue={t.estimate ? formatMinutes(t.estimate) : ''} placeholder="30m, 2h, 1h30" className="field" /></label>
          <label className="block text-sm sm:col-span-2"><span className="mb-1 block text-muted">Priority</span>
            <select name="priority" defaultValue={t.priority ?? ''} className="field"><option value="">None</option><option>High</option><option>Medium</option><option>Low</option></select>
          </label>
        </div>
        <label className="block text-sm"><span className="mb-1 block text-muted">Notes</span><textarea name="notes" defaultValue={t.notes} rows={8} className="field" /></label>
        <div className="flex items-center gap-2">
          <button className="btn-primary" type="submit">Save</button>
          <Link href="/" className="btn">Cancel</Link>
        </div>
      </form>
      <form action={remove} className="mt-8 border-t border-line pt-4">
        <input type="hidden" name="id" value={t.id} />
        <button className="text-sm text-muted underline-offset-2 hover:text-red-600 hover:underline" type="submit">Delete task</button>
      </form>
    </>
  );
}
