import type { Goal } from '@/lib/db';
import { periodLabel, yearOf } from '@/lib/period';
import { treeOrder } from '@/lib/rollup';

/**
 * <option>s for a goal picker: grouped by year, in tree order, children indented under their
 * parent with their period. Put it inside a <select>, after any "none" option.
 */
export function GoalOptions({ goals, exclude }: { goals: Goal[]; exclude?: Set<string> }) {
  const rows = treeOrder(goals.filter((g) => !exclude?.has(g.id)));
  const years = [...new Set(rows.map((r) => yearOf(r.goal.period)))].sort();
  return years.map((y) => (
    <optgroup key={y} label={y}>
      {rows.filter((r) => yearOf(r.goal.period) === y).map(({ goal: g, depth }) => (
        <option key={g.id} value={g.id}>
          {'   '.repeat(depth)}{g.name}{g.level !== 'year' ? ` (${periodLabel(g.period, false)})` : ''}{g.archived_at ? ' (archived)' : g.closed_at ? ' (closed)' : ''}
        </option>
      ))}
    </optgroup>
  ));
}
