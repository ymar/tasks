'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { rollOver, today } from '@/lib/db';
import { currentScope } from '@/lib/scope';
import { addDays, isIsoDay } from '@/lib/format';
import { mondayOf } from '@/lib/week';

/**
 * Weekend head start: close this week early. What is still open (repeating tasks aside) goes to
 * Notes for triage, and the board moves on to next week.
 */
export async function startNextWeek(form: FormData) {
  const t = await today();
  const raw = String(form.get('monday') ?? '');
  const monday = mondayOf(isIsoDay(raw) ? raw : t);
  const next = addDays(monday, 7);
  // Only from the weekend of the current week, so a stray click on a Tuesday can't empty the week.
  if (monday !== mondayOf(t) || t < addDays(monday, 5)) redirect('/week');
  const n = await rollOver(next, await currentScope());
  revalidatePath('/', 'layout');
  redirect(`/week?start=${next}&closed=${n}`);
}
