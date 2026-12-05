import Link from 'next/link';
import { move, toggleDone } from './actions';
import type { Task } from '@/lib/db';
import { formatMinutes } from '@/lib/duration';
import { shortDate } from '@/lib/format';

const PRIO = { High: '!!!', Medium: '!!', Low: '!' } as const;

export default function TaskRow({ task: t, today }: { task: Task; today: string }) {
  const done = !!t.done_at;
  const late = !done && ((t.date ?? '') !== '' && t.date! < today || (t.deadline ?? '') !== '' && t.deadline! < today);
  return (
    <li className="flex items-center gap-3 px-3.5 py-2.5" data-task={t.id} data-done={done}>
      <form action={toggleDone}>
        <input type="hidden" name="id" value={t.id} />
        <input type="hidden" name="done" value={done ? '0' : '1'} />
        <button type="submit" role="checkbox" aria-checked={done} aria-label={`${done ? 'Reopen' : 'Done'}: ${t.title}`}
          className="flex h-5 w-5 items-center justify-center rounded-md border border-ink/30 text-page aria-checked:border-ink aria-checked:bg-ink">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={done ? '' : 'opacity-0'}><path d="M20 6 9 17l-5-5" /></svg>
        </button>
      </form>
      <Link href={`/task/${t.id}`} className={`min-w-0 flex-1 truncate text-[15px] hover:underline ${done ? 'text-muted line-through' : ''}`}>
        {t.priority && <span className="mr-1 text-xs font-bold text-amber-600">{PRIO[t.priority]}</span>}
        {t.title}
      </Link>
      <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted">
        {t.estimate ? <span className="tabular-nums">{formatMinutes(t.estimate)}</span> : null}
        {t.time ? <span className="tabular-nums">{t.time}</span> : null}
        {t.date && <span className={late ? 'text-red-600' : ''}>{shortDate(t.date)}</span>}
        {t.deadline && <span className={late ? 'text-red-600' : ''}>due {shortDate(t.deadline)}</span>}
      </span>
      {!done && (
        <details className="relative">
          <summary aria-label={`Move: ${t.title}`} className="flex h-7 w-7 cursor-pointer list-none items-center justify-center rounded-md text-muted hover:bg-panel hover:text-ink">⋯</summary>
          <form action={move} className="absolute right-0 z-10 mt-1 flex w-36 flex-col rounded-lg border border-line bg-card p-1 shadow-lg">
            <input type="hidden" name="id" value={t.id} />
            {(['today', 'tomorrow', 'someday'] as const).map((to) => (
              <button key={to} name="to" value={to} className="rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-panel">{to === 'someday' ? 'Someday (no date)' : to === 'today' ? 'Today' : 'Tomorrow'}</button>
            ))}
          </form>
        </details>
      )}
    </li>
  );
}
