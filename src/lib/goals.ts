/** Goal colours (Tailwind palette, readable on white). A goal stores the index. */
export const GOAL_COLORS = [
  { name: 'Blue', dot: 'bg-blue-500', text: 'text-blue-700', soft: 'bg-blue-50' },
  { name: 'Green', dot: 'bg-emerald-500', text: 'text-emerald-700', soft: 'bg-emerald-50' },
  { name: 'Amber', dot: 'bg-amber-500', text: 'text-amber-700', soft: 'bg-amber-50' },
  { name: 'Rose', dot: 'bg-rose-500', text: 'text-rose-700', soft: 'bg-rose-50' },
  { name: 'Violet', dot: 'bg-violet-500', text: 'text-violet-700', soft: 'bg-violet-50' },
  { name: 'Teal', dot: 'bg-teal-500', text: 'text-teal-700', soft: 'bg-teal-50' },
  { name: 'Slate', dot: 'bg-slate-500', text: 'text-slate-700', soft: 'bg-slate-100' },
] as const;

export const goalColor = (i: number | null | undefined) => GOAL_COLORS[Math.abs(i ?? 0) % GOAL_COLORS.length];

/** "Hiring plan" -> "hiring-plan": what `#hiring` in a quick-add title is matched against. */
export const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

/**
 * Pull a "#goal" token out of a title and match it against goal names (exact slug first, then
 * prefix). Unknown tags stay in the title as written.
 */
export function takeGoalTag<G extends { id: string; name: string }>(title: string, goals: G[]): { title: string; goalId?: string } {
  const m = title.match(/(?:^|\s)#([\p{L}\p{N}][\p{L}\p{N}-]*)(?=\s|$)/u);
  if (!m) return { title };
  const tag = slug(m[1]);
  const goal = goals.find((g) => slug(g.name) === tag) ?? goals.find((g) => slug(g.name).startsWith(tag));
  if (!goal) return { title };
  return { title: title.replace(m[0], ' ').replace(/\s+/g, ' ').trim() || title, goalId: goal.id };
}

/**
 * Pull an "@work" token out of a title and match it against workspace names, like takeGoalTag.
 * Only a token at the start or after a space counts, so "mail jan@example.com" is left alone.
 */
export function takeWorkspaceTag<W extends { id: string; name: string }>(title: string, workspaces: W[]): { title: string; workspaceId?: string } {
  const m = title.match(/(?:^|\s)@([\p{L}\p{N}][\p{L}\p{N}-]*)(?=\s|$)/u);
  if (!m) return { title };
  const tag = slug(m[1]);
  const w = workspaces.find((x) => slug(x.name) === tag || x.id === tag) ?? workspaces.find((x) => slug(x.name).startsWith(tag));
  if (!w) return { title };
  return { title: title.replace(m[0], ' ').replace(/\s+/g, ' ').trim() || title, workspaceId: w.id };
}
