'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { addCheckin, carryGoal, closeGoal, getGoal, removeCheckin, reopenGoal, savePeriod, setGoalDone } from '@/lib/db';
import { levelOf } from '@/lib/period';
import { parseNumber } from '@/lib/progress';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

/** Back to the page the form was on, with an error word for it. Only paths inside the app. */
function fail(form: FormData, error: string): never {
  const back = text(form, 'back');
  redirect(`${/^\/(?!\/)[\w\-/]*$/.test(back) ? back : '/goals'}?error=${error}`);
}

export async function checkIn(form: FormData) {
  const goal = await getGoal(text(form, 'id'));
  const value = parseNumber(text(form, 'value'));
  if (!goal || goal.closed_at || goal.metric_target === null || value === null) fail(form, 'value');
  await addCheckin(goal.id, value, text(form, 'note').slice(0, 300));
  revalidatePath('/', 'layout');
}

export async function deleteCheckin(form: FormData) {
  await removeCheckin(text(form, 'id'));
  revalidatePath('/', 'layout');
}

export async function toggleGoalDone(form: FormData) {
  await setGoalDone(text(form, 'id'), text(form, 'done') === '1');
  revalidatePath('/', 'layout');
}

/** Close a quarterly goal with a score; the "carry" button also continues it next quarter. */
export async function scoreGoal(form: FormData) {
  const goal = await getGoal(text(form, 'id'));
  const score = parseNumber(text(form, 'score'));
  if (!goal || goal.level !== 'quarter' || score === null || score < 0 || score > 1) fail(form, 'score');
  if (text(form, 'then') === 'carry') await carryGoal(goal.id, text(form, 'tasks') === '1');
  await closeGoal(goal.id, score);
  revalidatePath('/', 'layout');
}

export async function reopen(form: FormData) {
  await reopenGoal(text(form, 'id'));
  revalidatePath('/', 'layout');
}

export async function savePeriodNotes(form: FormData) {
  const key = text(form, 'period');
  const level = levelOf(key);
  if (level !== 'month' && level !== 'quarter') return;
  await savePeriod(key, text(form, 'notes').slice(0, 20000), text(form, 'reviewed') === '1');
  revalidatePath('/', 'layout');
}
