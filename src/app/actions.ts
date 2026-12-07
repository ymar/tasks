'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  createGoal, createTask, getGoal, listGoals, moveTask, removeTask, rollOver, saveWeek, setDayHours, setDone, today, updateGoal,
  updateTask, wrapUpDay, type Priority,
} from '@/lib/db';
import { GOAL_COLORS, takeGoalTag } from '@/lib/goals';
import { mondayOf } from '@/lib/week';
import { isIsoDay, parseTime } from '@/lib/format';
import { parseMinutes } from '@/lib/duration';
import { REPEATS, parseRepeat, parseTaskTitle } from '@/lib/task-logic';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const day = (v: string) => (isIsoDay(v) ? v : null);
const prio = (v: string): Priority | null => (v === 'High' || v === 'Medium' || v === 'Low' ? v : null);

/** Quick add. "Call bank !! friday 2pm 30m" sets priority, date, time and estimate from the title. */
export async function addTask(form: FormData) {
  const raw = text(form, 'title').slice(0, 500);
  if (!raw) return;
  const [now, goals] = await Promise.all([today(), listGoals()]);
  // "#hiring" picks the goal; a goal field on the form (a goal's own page) wins.
  const g = takeGoalTag(raw, goals);
  const goalField = text(form, 'goal_id');
  const goal_id = goals.some((x) => x.id === goalField) ? goalField : g.goalId ?? null;
  const r = parseRepeat(g.title);
  const t = parseTaskTitle(r.title, now);
  await createTask({
    title: t.title || raw,
    priority: prio(t.priority ?? ''),
    // A repeating task needs a date to repeat from; default to today.
    date: day(text(form, 'date')) ?? t.date ?? (r.repeat ? now : null),
    repeat: r.repeat ?? null,
    time: t.time ?? null,
    estimate: t.estimate ?? null,
    goal_id,
  });
  revalidatePath('/', 'layout');
}

export async function toggleDone(form: FormData) {
  await setDone(text(form, 'id'), text(form, 'done') === '1');
  revalidatePath('/', 'layout');
}

export async function move(form: FormData) {
  const to = text(form, 'to');
  if (to === 'today' || to === 'tomorrow' || to === 'someday') await moveTask(text(form, 'id'), to);
  else if (isIsoDay(to)) await moveTask(text(form, 'id'), to as `${number}-${number}-${number}`);
  revalidatePath('/', 'layout');
}

export async function save(form: FormData) {
  const id = text(form, 'id');
  const title = text(form, 'title');
  if (!title) return redirect(`/task/${id}?error=title`);
  const minutes = text(form, 'estimate') ? parseMinutes(text(form, 'estimate')) : null;
  await updateTask(id, {
    title: title.slice(0, 500),
    notes: text(form, 'notes').slice(0, 20000),
    priority: prio(text(form, 'priority')),
    date: day(text(form, 'date')),
    time: parseTime(text(form, 'time')),
    deadline: day(text(form, 'deadline')),
    estimate: minutes,
    repeat: (REPEATS as readonly string[]).includes(text(form, 'repeat')) && text(form, 'repeat') !== 'Chosen days' ? text(form, 'repeat') : null,
    goal_id: text(form, 'goal_id') && (await getGoal(text(form, 'goal_id'))) ? text(form, 'goal_id') : null,
  });
  revalidatePath('/', 'layout');
  redirect('/');
}

export async function remove(form: FormData) {
  await removeTask(text(form, 'id'));
  revalidatePath('/', 'layout');
  redirect('/');
}

/** Close a day: what is left moves to the next weekday. */
export async function wrapUp(form: FormData) {
  const d = day(text(form, 'day')) ?? (await today());
  const n = await wrapUpDay(d);
  revalidatePath('/', 'layout');
  const back = text(form, 'back') === 'week' ? '/week' : '/?view=today';
  redirect(`${back}${back.includes('?') ? '&' : '?'}wrapped=${n}`);
}

/** Send everything left over from earlier weeks back to the Inbox. */
export async function rollOverWeek(form: FormData) {
  const monday = mondayOf(day(text(form, 'monday')) ?? (await today()));
  await rollOver(monday);
  revalidatePath('/', 'layout');
}

export async function saveIntention(form: FormData) {
  const start = day(text(form, 'start'));
  if (!start) return;
  await saveWeek(mondayOf(start), { intention: text(form, 'intention').slice(0, 300) });
  revalidatePath('/', 'layout');
}

export async function saveReview(form: FormData) {
  const start = day(text(form, 'start'));
  if (!start) return;
  await saveWeek(mondayOf(start), { review_notes: text(form, 'notes').slice(0, 20000), reviewed: text(form, 'reviewed') === '1' });
  revalidatePath('/', 'layout');
}

const color = (f: FormData) => {
  const n = Number(text(f, 'color'));
  return Number.isInteger(n) && n >= 0 && n < GOAL_COLORS.length ? n : 0;
};

export async function addGoal(form: FormData) {
  const name = text(form, 'name').slice(0, 120);
  if (!name) return;
  const n = (await listGoals(true)).length;
  await createGoal(name, text(form, 'color') ? color(form) : n % GOAL_COLORS.length);
  revalidatePath('/', 'layout');
}

export async function editGoal(form: FormData) {
  const id = text(form, 'id');
  const name = text(form, 'name').slice(0, 120);
  await updateGoal(id, { ...(name ? { name } : {}), color: color(form) });
  revalidatePath('/', 'layout');
}

export async function archiveGoal(form: FormData) {
  await updateGoal(text(form, 'id'), { archived: text(form, 'archived') === '1' });
  revalidatePath('/', 'layout');
  redirect('/goals');
}

export async function saveDayHours(form: FormData) {
  const n = Number(text(form, 'hours').replace(',', '.'));
  if (Number.isFinite(n) && n > 0 && n <= 24) await setDayHours(n);
  revalidatePath('/', 'layout');
}
