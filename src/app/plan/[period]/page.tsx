import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { METRIC_ERRORS } from '../../goal-progress';
import { savePeriodNotes } from '../actions';
import { getPeriod, today, type PeriodRow } from '@/lib/db';
import { childPeriods, levelOf, parentPeriod, periodLabel, periodRange, shiftPeriod } from '@/lib/period';
import { Month } from './month';
import { Quarter } from './quarter';

export const dynamic = 'force-dynamic';

export default async function PeriodPage({ params, searchParams }: { params: Promise<{ period: string }>; searchParams: Promise<{ error?: string; score?: string }> }) {
  const [{ period }, { error, score }] = await Promise.all([params, searchParams]);
  const level = levelOf(period);
  if (level === 'year') redirect(`/goals?year=${period}`);
  if (!level) notFound();
  const [t, row] = await Promise.all([today(), getPeriod(period)]);
  const links = level === 'quarter' ? childPeriods(period) : [parentPeriod(period)!];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">{periodLabel(period)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{level === 'quarter' ? 'Quarterly goals' : 'Monthly check'}{row.reviewed_at ? ' · reviewed' : ''}</p>
        </div>
        <nav aria-label="Periods" className="flex items-center gap-1">
          <Button variant="ghost" size="sm" nativeButton={false} aria-label={`Previous ${level}`} render={<Link href={`/plan/${shiftPeriod(period, -1)}`} />}>←</Button>
          <Button variant="ghost" size="sm" nativeButton={false} aria-label={`Next ${level}`} render={<Link href={`/plan/${shiftPeriod(period, 1)}`} />}>→</Button>
          {links.map((p) => <Button key={p} variant="outline" size="sm" nativeButton={false} render={<Link href={`/plan/${p}`} />}>{periodLabel(p, false)}</Button>)}
        </nav>
      </div>
      {error && METRIC_ERRORS[error] && <p role="alert" className="mt-3 text-sm text-destructive">{METRIC_ERRORS[error]}</p>}
      {level === 'quarter' ? <Quarter period={period} today={t} forceScoring={score === '1'} /> : <Month period={period} today={t} />}
      {t >= periodRange(period)!.from && <Notes row={row} label={level === 'quarter' ? 'What this quarter taught you' : 'What to change next month'} />}
    </>
  );
}

function Notes({ row, label }: { row: PeriodRow; label: string }) {
  return (
    <form action={savePeriodNotes} className="mt-8 space-y-3 border-t border-border pt-6">
      <input type="hidden" name="period" value={row.key} />
      <div className="space-y-1.5">
        <Label htmlFor="period-notes">{label}</Label>
        <Textarea id="period-notes" name="notes" defaultValue={row.notes} rows={4} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="reviewed" value="1" defaultChecked={!!row.reviewed_at} className="h-4 w-4" />
        Mark {periodLabel(row.key)} as reviewed
      </label>
      <Button type="submit">Save</Button>
    </form>
  );
}
