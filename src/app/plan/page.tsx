import { redirect } from 'next/navigation';
import { listGoals, today } from '@/lib/db';
import { periodsOfDay, shiftPeriod } from '@/lib/period';
import { currentScope } from '@/lib/scope';

export const dynamic = 'force-dynamic';

/** This quarter, or the next one when only that has goals (the weeks before a new year starts). */
export default async function PlanPage() {
  const [goals, t] = await Promise.all([currentScope().then((s) => listGoals(false, s)), today()]);
  const now = periodsOfDay(t).quarter;
  const next = shiftPeriod(now, 1);
  const has = (q: string) => goals.some((g) => g.period === q);
  redirect(`/plan/${!has(now) && has(next) ? next : now}`);
}
