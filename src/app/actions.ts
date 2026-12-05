'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createTask, moveTask, removeTask, setDone, today, updateTask, type Priority } from '@/lib/db';
import { isIsoDay, parseTime } from '@/lib/format';
import { parseMinutes } from '@/lib/duration';
import { parseTaskTitle } from '@/lib/task-logic';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const day = (v: string) => (isIsoDay(v) ? v : null);
const prio = (v: string): Priority | null => (v === 'High' || v === 'Medium' || v === 'Low' ? v : null);

/** Quick add. "Call bank !! friday 2pm 30m" sets priority, date, time and estimate from the title. */
export async function addTask(form: FormData) {
  const raw = text(form, 'title').slice(0, 500);
  if (!raw) return;
  const t = parseTaskTitle(raw, await today());
  await createTask({
    title: t.title || raw,
    priority: prio(t.priority ?? ''),
    date: day(text(form, 'date')) ?? t.date ?? null,
    time: t.time ?? null,
    estimate: t.estimate ?? null,
  });
  revalidatePath('/');
}

export async function toggleDone(form: FormData) {
  await setDone(text(form, 'id'), text(form, 'done') === '1');
  revalidatePath('/');
}

export async function move(form: FormData) {
  const to = text(form, 'to');
  if (to === 'today' || to === 'tomorrow' || to === 'someday') await moveTask(text(form, 'id'), to);
  revalidatePath('/');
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
  });
  revalidatePath('/');
  redirect('/');
}

export async function remove(form: FormData) {
  await removeTask(text(form, 'id'));
  revalidatePath('/');
  redirect('/');
}
