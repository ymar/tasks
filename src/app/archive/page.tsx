import Link from 'next/link';
import { doneByWeek, listWeekRows, today } from '@/lib/db';
import { currentScope } from '@/lib/scope';
import { formatMinutes } from '@/lib/duration';
import { isoWeek, mondayOf, weekRange } from '@/lib/week';

export const dynamic = 'force-dynamic';

export default async function ArchivePage() {
  const [t, done, rows] = await Promise.all([today(), doneByWeek(await currentScope()), listWeekRows()]);
  const current = mondayOf(t);
  const meta = new Map(rows.map((r) => [r.start, r]));
  const weeks = [...new Set([...done.keys(), ...meta.keys()])].filter((w) => w < current).sort().reverse();

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Archive</h1>
      <p className="mt-2 text-sm text-muted-foreground">Past weeks, newest first. Open one to review it.</p>
      {weeks.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">No past weeks yet. Finished work shows up here once a week is over.</p>
      ) : (
        <ul className="mt-6 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {weeks.map((w) => {
            const d = done.get(w);
            const m = meta.get(w);
            return (
              <li key={w}>
                <Link href={`/review?start=${w}`} className="flex items-center gap-3 px-3.5 py-3 hover:bg-muted/50">
                  <span className="w-20 shrink-0 text-sm font-medium">Week {isoWeek(w)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-muted-foreground">{weekRange(w)}</span>
                    {m?.intention && <span className="block truncate text-sm italic">{m.intention}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-3 text-xs tabular-nums text-muted-foreground">
                    <span>{d?.count ?? 0} done</span>
                    {d?.minutes ? <span className="hidden sm:inline">{formatMinutes(d.minutes)}</span> : null}
                    {m?.reviewed_at ? <span className="text-emerald-700" aria-label="Reviewed">✓ reviewed</span> : <span>not reviewed</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
