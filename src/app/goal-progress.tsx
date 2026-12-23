import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { checkIn, toggleGoalDone } from './plan/actions';
import type { Goal } from '@/lib/db';
import { goalColor } from '@/lib/goals';
import { elapsed, periodRange } from '@/lib/period';
import { currentOf, formatNumber, formatScore, formatValue, paceOf, progressOf, startOf, type Metric } from '@/lib/progress';

export const METRIC_ERRORS: Record<string, string> = {
  metric: 'Give the target as a number, different from the start.',
  value: 'Give the new value as a number.',
  score: 'A score goes from 0 to 1, like 0.7.',
};

const PACE_COLORS = { reached: 'text-emerald-700 dark:text-emerald-400', 'on track': 'text-emerald-700 dark:text-emerald-400', behind: 'text-amber-700 dark:text-amber-400', 'not reached': 'text-amber-700 dark:text-amber-400' } as const;

/** One line for a list: "3 / 5 clients · behind", the score once closed, or done / not done. */
export function GoalStatus({ goal: g, today }: { goal: Goal; today: string }) {
  if (g.score !== null) return <span className="tabular-nums text-foreground" title="Score, 0 to 1">scored {formatScore(g.score)}</span>;
  if (g.level === 'year') return null;
  if (g.metric_target === null) return g.done_at ? <span className={PACE_COLORS.reached}>✓ done</span> : null;
  const pace = paceOf(g, today);
  return (
    <span className="tabular-nums">
      {/^[€$£%]$/.test(g.metric_unit) ? formatValue(currentOf(g), g.metric_unit) : formatNumber(currentOf(g))} / {formatValue(g.metric_target, g.metric_unit)}
      {pace && <span className={PACE_COLORS[pace]}> · {pace}</span>}
    </span>
  );
}

/** The bar from start to target, with a tick where an even pace would be today. */
export function ProgressBar({ goal: g, today }: { goal: Goal; today: string }) {
  const p = progressOf(g);
  if (p === null || g.metric_target === null) return null;
  const range = periodRange(g.period);
  const running = !!range && today >= range.from && today <= range.to && !g.closed_at;
  const at = elapsed(g.period, today);
  return (
    <div>
      <div className="relative">
        <div role="progressbar" aria-label={`Progress on ${g.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)} className="h-2 overflow-hidden rounded-full bg-muted">
          <div className={`h-full ${goalColor(g.color).dot}`} style={{ width: `${p * 100}%` }} />
        </div>
        {running && <span className="absolute -top-0.5 h-3 w-0.5 bg-foreground/60" style={{ left: `calc(${at * 100}% - 1px)` }} title="Where an even pace would be today" aria-hidden="true" />}
      </div>
      <p className="mt-1 flex justify-between text-xs tabular-nums text-muted-foreground">
        <span>from {formatValue(startOf(g), g.metric_unit)}</span>
        <span>{Math.round(p * 100)}%</span>
        <span>to {formatValue(g.metric_target, g.metric_unit)}</span>
      </p>
    </div>
  );
}

/** "Where does it stand now?": a new value and an optional note. */
export function CheckinForm({ goal: g, back }: { goal: Goal; back: string }) {
  return (
    <form action={checkIn} className="flex flex-wrap gap-2">
      <input type="hidden" name="id" value={g.id} />
      <input type="hidden" name="back" value={back} />
      <Input name="value" required inputMode="decimal" autoComplete="off" aria-label={`New value for ${g.name}`} placeholder={`Now ${formatNumber(currentOf(g))}`} className="h-8 w-28" />
      <Input name="note" autoComplete="off" maxLength={300} aria-label={`Note on ${g.name}`} placeholder="What moved it? (optional)" className="h-8 min-w-0 flex-1" />
      <Button type="submit" size="sm" variant="outline">Update</Button>
    </form>
  );
}

/** Tick box for a milestone or a goal without a target. */
export function GoalTick({ goal: g }: { goal: Goal }) {
  const done = !!g.done_at;
  return (
    <form action={toggleGoalDone} className="flex">
      <input type="hidden" name="id" value={g.id} />
      <input type="hidden" name="done" value={done ? '0' : '1'} />
      <button type="submit" role="checkbox" aria-checked={done} aria-label={`${done ? 'Reopen' : 'Done'}: ${g.name}`}
        className="flex h-5 w-5 items-center justify-center rounded-full border border-input text-primary-foreground aria-checked:border-primary aria-checked:bg-primary">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={done ? '' : 'opacity-0'}><path d="M20 6 9 17l-5-5" /></svg>
      </button>
    </form>
  );
}

/** Start, target and unit. All empty means the goal is done or not done. */
export function MetricFields({ goal: g }: { goal?: Metric }) {
  const has = g && g.metric_target !== null;
  const cls = 'h-8 w-24 text-foreground';
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <Input name="metric_start" inputMode="decimal" autoComplete="off" aria-label="Start value" placeholder="From 0" defaultValue={has ? startOf(g) : ''} className={cls} />
      to
      <Input name="metric_target" inputMode="decimal" autoComplete="off" aria-label="Target value" placeholder="Target" defaultValue={has ? g.metric_target! : ''} className={cls} />
      <Input name="metric_unit" autoComplete="off" maxLength={20} aria-label="Unit" placeholder="clients, €, %" defaultValue={g?.metric_unit ?? ''} className="h-8 w-28 text-foreground" />
    </span>
  );
}
