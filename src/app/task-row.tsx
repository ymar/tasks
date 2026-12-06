import Link from 'next/link';
import { toggleDone } from './actions';
import { MoveMenu } from './move-menu';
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
          className="flex h-5 w-5 items-center justify-center rounded-md border border-input text-primary-foreground aria-checked:border-primary aria-checked:bg-primary">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={done ? '' : 'opacity-0'}><path d="M20 6 9 17l-5-5" /></svg>
        </button>
      </form>
      <Link href={`/task/${t.id}`} className={`min-w-0 flex-1 truncate text-[15px] hover:underline ${done ? 'text-muted-foreground line-through' : ''}`}>
        {t.priority && <span className="mr-1 text-xs font-bold text-amber-600">{PRIO[t.priority]}</span>}
        {t.title}
      </Link>
      <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
        {t.repeat ? <span title={`Repeats: ${t.repeat}`} aria-label={`Repeats ${t.repeat}`}>↻</span> : null}
        {t.estimate ? <span className="tabular-nums">{formatMinutes(t.estimate)}</span> : null}
        {t.time ? <span className="tabular-nums">{t.time}</span> : null}
        {t.date && <span className={late ? 'text-destructive' : ''}>{shortDate(t.date)}</span>}
        {t.deadline && <span className={late ? 'text-destructive' : ''}>due {shortDate(t.deadline)}</span>}
      </span>
      {!done && <MoveMenu id={t.id} title={t.title} />}
    </li>
  );
}
