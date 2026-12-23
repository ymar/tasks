'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  DEFAULT_WORKSPACE, addBlocker, addPriority, addStep, createGoal, promoteStep, removeBlocker, removePriority, removeStep, renameStep, setPriorityDone, setStepDone, createTask, getGoal, listGoals, listWorkspaces, moveTask, removeTask, rollOver, saveWeek, setDayHours,
  saveScratchpad, setDone, setIced, today, updateGoal, updateTask, wrapUpDay, type Goal, type MetricInput, type MoveTarget, type Priority,
} from '@/lib/db';
import { GOAL_COLORS, takeGoalTag, takeWorkspaceTag } from '@/lib/goals';
import { SCOPE_COOKIE, currentScope } from '@/lib/scope';
import { isPeriod, parentPeriod, periodsOfDay } from '@/lib/period';
import { subtree } from '@/lib/rollup';
import { parseNumber } from '@/lib/progress';
import { mondayOf } from '@/lib/week';
import { isIsoDay, parseTime } from '@/lib/format';
import { parseMinutes } from '@/lib/duration';
import { REPEATS, parseRepeat, parseTaskTitle } from '@/lib/task-logic';
import { addTaskObjects, findOrCreate, getObject, listTypes, setTaskObjects } from '@/lib/objects';
import { takeObjectRefs } from '@/lib/object-logic';
import { resolvePicks } from './objects/actions';
import { takeTaskLines } from '@/lib/scratchpad';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const day = (v: string) => (isIsoDay(v) ? v : null);
const prio = (v: string): Priority | null => (v === 'High' || v === 'Medium' || v === 'Low' ? v : null);

/** Quick add. "Call bank !! friday 2pm 30m" sets priority, date, time and estimate from the title. */
export async function addTask(form: FormData) {
  await quickAdd(text(form, 'title'), form);
  revalidatePath('/', 'layout');
}

/** Make one task from quick-add text. With icebox: "1" on the form it's parked, unless the text gives it a day. */
async function quickAdd(input: string, form: FormData) {
  const typed = input.slice(0, 500);
  if (!typed) return;
  const [now, goals, workspaces, scope, types] = await Promise.all([today(), listGoals(), listWorkspaces(), currentScope(), listTypes()]);
  // "Prep /meeting/Weekly standup/" links the task to that meeting (made if it doesn't exist).
  const refs = takeObjectRefs(typed, types);
  const raw = refs.text;
  // Added from an object's page: the task is about that object, and lives in its workspace.
  const about = text(form, 'object_id') ? await getObject(text(form, 'object_id')) : null;
  // "#hiring" picks the goal; a goal field on the form (a goal's own page) wins.
  // Tags match the goals you're working on now first: this quarter's, this month's, this year's.
  const p = periodsOfDay(now);
  const rank = (x: { period: string }) => [p.quarter, p.month, p.year].indexOf(x.period) >>> 0;
  const g = takeGoalTag(raw, goals.filter((x) => !x.closed_at && !x.done_at).sort((a, b) => rank(a) - rank(b)));
  const goalField = text(form, 'goal_id');
  const goal_id = goals.some((x) => x.id === goalField) ? goalField : g.goalId ?? null;
  // The workspace: the goal's if there is one, else "@work", else the one being shown.
  const w = takeWorkspaceTag(g.title, workspaces);
  const workspace_id = goals.find((x) => x.id === goal_id)?.workspace_id ?? w.workspaceId ?? about?.workspace_id ?? scope ?? DEFAULT_WORKSPACE;
  const r = parseRepeat(w.title);
  const t = parseTaskTitle(r.title, now);
  const taskId = await createTask({
    title: t.title || raw,
    priority: prio(t.priority ?? ''),
    // A repeating task needs a date to repeat from; default to today.
    date: day(text(form, 'date')) ?? t.date ?? (r.repeat ? now : null),
    repeat: r.repeat ?? null,
    time: t.time ?? null,
    estimate: t.estimate ?? null,
    goal_id,
    workspace_id,
  });
  const linked = await Promise.all(refs.refs.map((x) => findOrCreate(x, workspace_id)));
  await addTaskObjects(taskId, about ? [about.id, ...linked] : linked);
  // Added from the Icebox view: park it there, unless the title gave it a day.
  if (text(form, 'icebox') === '1' && !t.date && !r.repeat && !day(text(form, 'date'))) await setIced(taskId, true);
}

/** Autosave of the Icebox scratchpad. No revalidate: the page shouldn't re-render under your typing. */
export async function saveScratchpadAction(note: string) {
  await saveScratchpad(await currentScope(), note.slice(0, 100_000));
}

/**
 * Turn the scratchpad's checkbox lines into Icebox tasks (quick-add syntax works, so a line with
 * "friday" lands on Friday instead), and keep the rest as the note. Returns the note that stays.
 */
export async function scratchToTasks(note: string): Promise<string> {
  const { tasks, rest } = takeTaskLines(note.slice(0, 100_000));
  const form = new FormData();
  form.set('icebox', '1');
  for (const title of tasks.slice(0, 100)) await quickAdd(title, form);
  await saveScratchpad(await currentScope(), rest);
  revalidatePath('/', 'layout');
  return rest;
}

export async function toggleDone(form: FormData) {
  await setDone(text(form, 'id'), text(form, 'done') === '1');
  revalidatePath('/', 'layout');
}

export async function move(form: FormData) {
  const to = text(form, 'to');
  if (to === 'today' || to === 'tomorrow' || to === 'someday' || to === 'icebox') await moveTask(text(form, 'id'), to);
  else if (isIsoDay(to)) await moveTask(text(form, 'id'), to as MoveTarget);
  revalidatePath('/', 'layout');
}

export async function save(form: FormData) {
  const id = text(form, 'id');
  const title = text(form, 'title');
  if (!title) return redirect(`/task/${id}?error=title`);
  const minutes = text(form, 'estimate') ? parseMinutes(text(form, 'estimate')) : null;
  const goal = text(form, 'goal_id') ? await getGoal(text(form, 'goal_id')) : null;
  // A task linked to a goal sits in the goal's workspace.
  const workspace_id = goal?.workspace_id ?? (await workspaceField(form));
  // Linked objects: the picker's choices, plus any "/person/Julie/" typed in the title or notes.
  const types = await listTypes();
  const tt = takeObjectRefs(title, types);
  const nn = takeObjectRefs(text(form, 'notes'), types);
  const home = workspace_id ?? DEFAULT_WORKSPACE;
  const picked = await resolvePicks(form.getAll('objects').map(String), home);
  const inline = await Promise.all([...tt.refs, ...nn.refs].map((x) => findOrCreate(x, home)));
  await setTaskObjects(id, [...picked, ...inline]);
  await updateTask(id, {
    title: (tt.text || title).slice(0, 500),
    notes: nn.text.slice(0, 20000),
    priority: prio(text(form, 'priority')),
    date: day(text(form, 'date')),
    time: parseTime(text(form, 'time')),
    deadline: day(text(form, 'deadline')),
    estimate: minutes,
    repeat: (REPEATS as readonly string[]).includes(text(form, 'repeat')) && text(form, 'repeat') !== 'Chosen days' ? text(form, 'repeat') : null,
    goal_id: goal?.id ?? null,
    ...(workspace_id ? { workspace_id } : {}),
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
  const n = await wrapUpDay(d, await currentScope());
  revalidatePath('/', 'layout');
  const back = text(form, 'back') === 'week' ? '/week' : '/?view=today';
  redirect(`${back}${back.includes('?') ? '&' : '?'}wrapped=${n}`);
}

/** Send everything left over from earlier weeks back to the Inbox. */
export async function rollOverWeek(form: FormData) {
  const monday = mondayOf(day(text(form, 'monday')) ?? (await today()));
  await rollOver(monday, await currentScope());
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

/**
 * Where a goal goes: a period (which sets its level) and, optionally, a parent one level up whose
 * period holds it. Returns an error word for the page when the two don't fit together.
 */
function place(form: FormData, all: Goal[], self?: string): { period: string; parent_id: string | null; parent?: Goal } | 'period' | 'parent' {
  const period = text(form, 'period');
  if (!isPeriod(period)) return 'period';
  const pid = text(form, 'parent_id');
  if (!pid) return { period, parent_id: null };
  const parent = all.find((g) => g.id === pid);
  const below = self ? subtree(self, all) : new Set<string>();
  if (!parent || below.has(parent.id) || parentPeriod(period) !== parent.period) return 'parent';
  return { period, parent_id: parent.id, parent };
}

/**
 * The number a goal is measured by, from the Start / Target / Unit fields. Undefined when the form
 * doesn't have them; 'metric' (an error word for the page) when they can't be read or don't add up.
 */
function metric(form: FormData): MetricInput | undefined | 'metric' {
  if (!form.has('metric_target')) return undefined;
  const [from, to] = [text(form, 'metric_start'), text(form, 'metric_target')];
  const unit = text(form, 'metric_unit').slice(0, 20);
  if (!to) return from ? 'metric' : { unit: '', start: null, target: null };
  const target = parseNumber(to);
  const start = from ? parseNumber(from) : 0;
  if (target === null || start === null || start === target) return 'metric';
  return { unit, start, target };
}

export async function addGoal(form: FormData) {
  const name = text(form, 'name').slice(0, 120);
  if (!name) return;
  const all = await listGoals(true);
  const at = place(form, all);
  const back = text(form, 'back') || '/goals';
  const m = metric(form);
  if (typeof at === 'string' || m === 'metric') redirect(`${back}${back.includes('?') ? '&' : '?'}error=${typeof at === 'string' ? at : m}`);
  // A child shares its parent's workspace and colour; a new top goal takes the next colour.
  const workspace_id = at.parent?.workspace_id ?? (await workspaceField(form)) ?? (await currentScope()) ?? DEFAULT_WORKSPACE;
  const c = at.parent?.color ?? (text(form, 'color') ? color(form) : all.filter((g) => !g.parent_id).length % GOAL_COLORS.length);
  await createGoal({ name, color: c, workspace_id, period: at.period, parent_id: at.parent_id, metric: m });
  revalidatePath('/', 'layout');
}

export async function editGoal(form: FormData) {
  const id = text(form, 'id');
  const name = text(form, 'name').slice(0, 120);
  const workspace_id = await workspaceField(form);
  const all = await listGoals(true);
  const at = form.has('period') ? place(form, all, id) : null;
  if (typeof at === 'string') redirect(`/goals/${id}?error=${at}`);
  const m = metric(form);
  if (m === 'metric') redirect(`/goals/${id}?error=metric`);
  await updateGoal(id, {
    ...(name ? { name } : {}),
    ...(form.has('color') ? { color: color(form) } : {}),
    ...(form.has('notes') ? { notes: text(form, 'notes').slice(0, 5000) } : {}),
    ...(workspace_id ? { workspace_id } : {}),
    ...(m ? { metric: m } : {}),
    ...(at ? { placement: { period: at.period, parent_id: at.parent_id } } : {}),
  });
  revalidatePath('/', 'layout');
  redirect(`/goals/${id}`);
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

/** A workspace id from the form, if it names one that exists. */
async function workspaceField(form: FormData): Promise<string | null> {
  const v = text(form, 'workspace_id');
  if (!v) return null;
  return (await listWorkspaces()).some((w) => w.id === v) ? v : null;
}

/** The workspace switcher: show one workspace, or all of them ("all"). */
export async function setWorkspace(form: FormData) {
  const v = text(form, 'workspace');
  const ok = v === 'all' || (await listWorkspaces()).some((w) => w.id === v);
  if (!ok) return;
  (await cookies()).set(SCOPE_COOKIE, v, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', httpOnly: true });
  revalidatePath('/', 'layout');
}

// ---------------------------------------------------------------- steps and blockers


export async function addStepAction(form: FormData) {
  const id = text(form, 'task_id');
  // One step per line, so a pasted list becomes a checklist.
  for (const line of text(form, 'title').split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 50)) await addStep(id, line.slice(0, 300));
  revalidatePath('/', 'layout');
}
export async function toggleStep(form: FormData) {
  await setStepDone(text(form, 'id'), text(form, 'done') === '1');
  revalidatePath('/', 'layout');
}
export async function renameStepAction(form: FormData) {
  const title = text(form, 'title').slice(0, 300);
  if (title) await renameStep(text(form, 'id'), title);
  revalidatePath('/', 'layout');
}
export async function removeStepAction(form: FormData) {
  await removeStep(text(form, 'id'));
  revalidatePath('/', 'layout');
}
export async function promoteStepAction(form: FormData) {
  await promoteStep(text(form, 'id'));
  revalidatePath('/', 'layout');
}
export async function addBlockerAction(form: FormData) {
  const id = text(form, 'task_id');
  const blocker = text(form, 'blocker_id');
  if (!blocker) return;
  if (!(await addBlocker(id, blocker))) return redirect(`/task/${id}?error=loop`);
  revalidatePath('/', 'layout');
}
export async function removeBlockerAction(form: FormData) {
  await removeBlocker(text(form, 'task_id'), text(form, 'blocker_id'));
  revalidatePath('/', 'layout');
}

/** Weekly priorities: 3 to 5 per week, each usually serving a goal. */
export async function addWeekPriority(form: FormData) {
  const start = day(text(form, 'start'));
  const title = text(form, 'title').slice(0, 200);
  if (!start || !title) return;
  const gid = text(form, 'goal_id');
  const goal = gid ? await getGoal(gid) : null;
  const ok = await addPriority(mondayOf(start), title, goal?.id ?? null);
  revalidatePath('/', 'layout');
  if (!ok) redirect(`/week?start=${mondayOf(start)}&full=1`);
}

export async function toggleWeekPriority(form: FormData) {
  await setPriorityDone(text(form, 'id'), text(form, 'done') === '1');
  revalidatePath('/', 'layout');
}

export async function deleteWeekPriority(form: FormData) {
  await removePriority(text(form, 'id'));
  revalidatePath('/', 'layout');
}
