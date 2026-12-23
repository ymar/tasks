import { getCloudflareContext } from '@opennextjs/cloudflare';
import { addDays, todayIn } from './format';
import { PRIORITY_RANK, nextDateOnComplete } from './task-logic';
import { localDate, mondayOf, nextWorkday } from './week';
import { levelOf, parentPeriod, shiftPeriod, yearOf, type Level } from './period';
import { currentOf, isReached, type Checkin, type Measured } from './progress';
import { ancestors, subtree } from './rollup';

export type Priority = 'High' | 'Medium' | 'Low';
export interface Task {
  id: string;
  title: string;
  notes: string;
  priority: Priority | null;
  date: string | null;
  time: string | null;
  deadline: string | null;
  estimate: number | null;
  repeat: string | null;
  goal_id: string | null;
  workspace_id: string;
  carries: number;
  done_at: string | null;
  /** Set while the task sits in the Icebox (no date, not committed to). */
  iced_at: string | null;
  created_at: string;
  /** Steps on this task, and how many are ticked. */
  steps: number;
  steps_done: number;
  /** Open tasks this one waits on. Above 0 means blocked. */
  blocked_by: number;
}
export const VIEWS = ['today', 'week', 'inbox', 'icebox', 'scheduled', 'done'] as const;
export type View = (typeof VIEWS)[number];

const COLUMNS = 'id, title, notes, priority, date, time, deadline, estimate, repeat, goal_id, workspace_id, carries, done_at, iced_at, created_at, ' + [
  '(SELECT COUNT(*) FROM subtasks s WHERE s.task_id = tasks.id) AS steps',
  '(SELECT COUNT(*) FROM subtasks s WHERE s.task_id = tasks.id AND s.done_at IS NOT NULL) AS steps_done',
  '(SELECT COUNT(*) FROM task_blockers b JOIN tasks bt ON bt.id = b.blocker_id WHERE b.task_id = tasks.id AND bt.done_at IS NULL AND bt.deleted_at IS NULL) AS blocked_by',
].join(', ');
const now = () => new Date().toISOString();

/**
 * Which workspace a page shows: an id, or null for all of them. Every task query takes one.
 * `ws(scope, n)` gives the SQL to add and the value to bind as parameter number n.
 */
export type Scope = string | null;
const ws = (scope: Scope, n: number) => ({ sql: scope ? ` AND workspace_id = ?${n}` : '', args: scope ? [scope] : [] });

export async function cf() {
  const { env } = await getCloudflareContext({ async: true });
  return env;
}
export async function database(): Promise<D1Database> {
  return (await cf()).DB;
}
/** "Today" in the configured time zone (TIMEZONE in wrangler.jsonc). */
export async function today(): Promise<string> {
  return todayIn((await cf()).TIMEZONE);
}

const byUrgency = (a: Task, b: Task) =>
  (a.date ?? a.deadline ?? '9999').localeCompare(b.date ?? b.deadline ?? '9999') ||
  (PRIORITY_RANK[a.priority ?? ''] ?? 3) - (PRIORITY_RANK[b.priority ?? ''] ?? 3) ||
  (a.time ?? '99').localeCompare(b.time ?? '99') ||
  a.created_at.localeCompare(b.created_at);

/**
 * The tasks of one view. Today: planned or due today or earlier. Inbox: no date and no deadline.
 * Icebox: parked someday tasks (no date either), most recently parked first.
 */
export async function listTasks(view: View, scope: Scope = null): Promise<Task[]> {
  const d = await database();
  const t = await today();
  const params = view === 'week' ? [t, addDays(t, 7)] : view === 'today' || view === 'scheduled' ? [t] : [];
  const w = ws(scope, params.length + 1);
  const open = `deleted_at IS NULL AND done_at IS NULL${w.sql}`;
  const q = {
    today: `SELECT ${COLUMNS} FROM tasks WHERE ${open} AND (date <= ?1 OR deadline <= ?1)`,
    week: `SELECT ${COLUMNS} FROM tasks WHERE ${open} AND COALESCE(date, deadline) > ?1 AND COALESCE(date, deadline) <= ?2`,
    inbox: `SELECT ${COLUMNS} FROM tasks WHERE ${open} AND date IS NULL AND deadline IS NULL AND iced_at IS NULL`,
    icebox: `SELECT ${COLUMNS} FROM tasks WHERE ${open} AND iced_at IS NOT NULL ORDER BY iced_at DESC`,
    scheduled: `SELECT ${COLUMNS} FROM tasks WHERE ${open} AND COALESCE(date, deadline) > ?1`,
    done: `SELECT ${COLUMNS} FROM tasks WHERE deleted_at IS NULL AND done_at IS NOT NULL${w.sql} ORDER BY done_at DESC LIMIT 50`,
  }[view];
  const { results } = await d.prepare(q).bind(...params, ...w.args).all<Task>();
  return view === 'done' || view === 'icebox' ? results : results.sort(byUrgency);
}

export async function counts(scope: Scope = null): Promise<Record<'today' | 'inbox' | 'icebox', number>> {
  const d = await database();
  const t = await today();
  const w = ws(scope, 2);
  const r = await d
    .prepare(
      `SELECT
         SUM(date <= ?1 OR deadline <= ?1) AS today,
         SUM(date IS NULL AND deadline IS NULL AND iced_at IS NULL) AS inbox,
         SUM(iced_at IS NOT NULL) AS icebox
       FROM tasks WHERE deleted_at IS NULL AND done_at IS NULL${w.sql}`,
    )
    .bind(t, ...w.args)
    .first<{ today: number | null; inbox: number | null; icebox: number | null }>();
  return { today: r?.today ?? 0, inbox: r?.inbox ?? 0, icebox: r?.icebox ?? 0 };
}

export async function getTask(id: string): Promise<Task | null> {
  const d = await database();
  return d.prepare(`SELECT ${COLUMNS} FROM tasks WHERE id = ? AND deleted_at IS NULL`).bind(id).first<Task>();
}

export interface NewTask {
  title: string;
  priority?: Priority | null;
  date?: string | null;
  time?: string | null;
  estimate?: number | null;
  repeat?: string | null;
  goal_id?: string | null;
  workspace_id?: string;
}
export async function createTask(input: NewTask): Promise<string> {
  const id = crypto.randomUUID();
  const at = now();
  const d = await database();
  await d
    .prepare('INSERT INTO tasks (id, title, priority, date, time, estimate, repeat, goal_id, workspace_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, input.title, input.priority ?? null, input.date ?? null, input.time ?? null, input.estimate ?? null, input.repeat ?? null, input.goal_id ?? null, input.workspace_id ?? DEFAULT_WORKSPACE, at, at)
    .run();
  return id;
}

export interface TaskPatch {
  title?: string;
  notes?: string;
  priority?: Priority | null;
  date?: string | null;
  time?: string | null;
  deadline?: string | null;
  estimate?: number | null;
  repeat?: string | null;
  goal_id?: string | null;
  workspace_id?: string;
}
const FIELDS = ['title', 'notes', 'priority', 'date', 'time', 'deadline', 'estimate', 'repeat', 'goal_id', 'workspace_id'] as const;
export async function updateTask(id: string, patch: TaskPatch): Promise<void> {
  const keys = FIELDS.filter((k) => k in patch);
  if (!keys.length) return;
  const d = await database();
  // A task that gets a day or a deadline is committed to again: it leaves the Icebox.
  const thaw = patch.date || patch.deadline ? ', iced_at = NULL' : '';
  // Column names come from the fixed list above, never from input.
  await d
    .prepare(`UPDATE tasks SET ${keys.map((k) => `${k} = ?`).join(', ')}${thaw}, updated_at = ? WHERE id = ? AND deleted_at IS NULL`)
    .bind(...keys.map((k) => patch[k] ?? null), now(), id)
    .run();
}

/**
 * Ticking a one-off task finishes it. Ticking a repeating task moves its date to the next
 * slot instead (the task stays open). The deadline is left alone.
 */
export async function setDone(id: string, done: boolean): Promise<void> {
  const d = await database();
  if (done) {
    const t = await getTask(id);
    if (t?.repeat) {
      await updateTask(id, { date: nextDateOnComplete(t.date, t.repeat, 'Schedule', await today()) });
      // The next round starts with a fresh checklist.
      await d.prepare('UPDATE subtasks SET done_at = NULL WHERE task_id = ?').bind(id).run();
      return;
    }
  }
  await d.prepare('UPDATE tasks SET done_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').bind(done ? now() : null, now(), id).run();
}

export async function removeTask(id: string): Promise<void> {
  const d = await database();
  await d.prepare('UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').bind(now(), now(), id).run();
}

export type MoveTarget = 'today' | 'tomorrow' | 'someday' | 'icebox' | `${number}-${number}-${number}`;
/**
 * Where a quick move puts a task: today, tomorrow, a given day, no date at all ("someday": the Inbox),
 * or the Icebox.
 */
export async function moveTask(id: string, to: MoveTarget): Promise<void> {
  if (to === 'icebox') return setIced(id, true);
  if (to === 'someday') return setIced(id, false);
  const t = await today();
  await updateTask(id, { date: to === 'today' ? t : to === 'tomorrow' ? addDays(t, 1) : to });
}

/**
 * Park a task in the Icebox, or take it out again (back to the Inbox, undated).
 * Parking drops its day, time and deadline: a task with a date isn't "someday". Repeating tasks
 * aren't offered the Icebox (they need a day to repeat from).
 */
export async function setIced(id: string, iced: boolean): Promise<void> {
  const at = now();
  const sql = iced
    ? 'UPDATE tasks SET date = NULL, time = NULL, deadline = NULL, iced_at = ?1, updated_at = ?1 WHERE id = ?2 AND deleted_at IS NULL'
    : 'UPDATE tasks SET date = NULL, iced_at = NULL, updated_at = ?1 WHERE id = ?2 AND deleted_at IS NULL';
  await (await database()).prepare(sql).bind(at, id).run();
}


// ---------------------------------------------------------------- goals

export interface Goal extends Measured {
  id: string;
  name: string;
  color: number;
  workspace_id: string;
  level: Level;
  /** '2027', '2027-Q1' or '2027-03'. */
  period: string;
  parent_id: string | null;
  notes: string;
  position: number;
  archived_at: string | null;
  /** The day of the latest check-in. */
  last_checkin: string | null;
  /** 0 to 1, set when the goal is closed at the end of its quarter. */
  score: number | null;
  closed_at: string | null;
  /** The goal of an earlier quarter this one continues. */
  carried_from: string | null;
  /** "Grow consulting › 5 new clients": the names from the top of the tree down to this goal. */
  path: string;
}
const latestCheckin = (column: string) => `(SELECT c.${column} FROM goal_checkins c WHERE c.goal_id = goals.id ORDER BY c.day DESC, c.created_at DESC LIMIT 1)`;
const GOAL_COLUMNS = [
  'id, name, color, workspace_id, level, period, parent_id, notes, position, archived_at',
  'metric_unit, metric_start, metric_target, done_at, score, closed_at, carried_from',
  `${latestCheckin('value')} AS metric_current`,
  `${latestCheckin('day')} AS last_checkin`,
].join(', ');
const LEVEL_RANK: Record<Level, number> = { year: 0, quarter: 1, month: 2 };

/**
 * Goals, in a stable order (by period, then level, then position). Reads them all and filters
 * here: a single user has a few dozen, and the path needs every ancestor.
 */
export async function listGoals(withArchived = false, scope: Scope = null): Promise<Goal[]> {
  const { results } = await (await database())
    .prepare(`SELECT ${GOAL_COLUMNS} FROM goals ORDER BY period, created_at`)
    .all<Omit<Goal, 'path'>>();
  const byId = new Map(results.map((g) => [g.id, g]));
  return results
    .map((g) => ({ ...g, path: [...ancestors(g.id, byId).reverse(), g].map((x) => x.name).join(' › ') }))
    .filter((g) => (withArchived || !g.archived_at) && (!scope || g.workspace_id === scope))
    .sort((a, b) => (a.archived_at ? 1 : 0) - (b.archived_at ? 1 : 0) || a.period.slice(0, 4).localeCompare(b.period.slice(0, 4)) ||
      LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || a.period.localeCompare(b.period) || a.position - b.position);
}
export async function getGoal(id: string): Promise<Goal | null> {
  return (await listGoals(true)).find((g) => g.id === id) ?? null;
}
export interface NewGoal {
  name: string;
  color: number;
  workspace_id?: string;
  period: string;
  parent_id?: string | null;
  metric?: MetricInput;
}
/** What a goal is measured by. target null = done or not done. */
export interface MetricInput {
  unit: string;
  start: number | null;
  target: number | null;
}
export async function createGoal(input: NewGoal): Promise<string> {
  const id = crypto.randomUUID();
  const level = levelOf(input.period) ?? 'year';
  await (await database())
    .prepare(
      `INSERT INTO goals (id, name, color, workspace_id, level, period, parent_id, position, created_at, metric_unit, metric_start, metric_target)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, (SELECT COALESCE(MAX(position), -1) + 1 FROM goals WHERE period = ?6), ?8, ?9, ?10, ?11)`,
    )
    .bind(id, input.name, input.color, input.workspace_id ?? DEFAULT_WORKSPACE, level, input.period, input.parent_id ?? null, now(), input.metric?.unit ?? '', input.metric?.start ?? null, input.metric?.target ?? null)
    .run();
  return id;
}

export interface GoalPatch {
  name?: string;
  color?: number;
  notes?: string;
  archived?: boolean;
  workspace_id?: string;
  metric?: MetricInput;
  /** Move the goal in time and in the tree. The level follows the period. */
  placement?: { period: string; parent_id: string | null };
}
/**
 * Moving a goal to another workspace takes everything under it along, tasks included, so a task
 * always sits with its goal. A new place in time unhooks children that no longer fit under it.
 */
export async function updateGoal(id: string, patch: GoalPatch): Promise<void> {
  const d = await database();
  const all = await listGoals(true);
  const me = all.find((g) => g.id === id);
  if (!me) return;
  const stmts: D1PreparedStatement[] = [];
  if (patch.workspace_id !== undefined && patch.workspace_id !== me.workspace_id) {
    const ids = [...subtree(id, all)];
    const marks = ids.map(() => '?').join(', ');
    stmts.push(
      d.prepare(`UPDATE goals SET workspace_id = ? WHERE id IN (${marks})`).bind(patch.workspace_id, ...ids),
      d.prepare(`UPDATE tasks SET workspace_id = ?, updated_at = ? WHERE deleted_at IS NULL AND goal_id IN (${marks})`).bind(patch.workspace_id, now(), ...ids),
    );
    // A parent in the old workspace can't keep it.
    const parent = all.find((g) => g.id === (patch.placement?.parent_id ?? me.parent_id));
    if (parent && parent.workspace_id !== patch.workspace_id) {
      patch = { ...patch, placement: { period: patch.placement?.period ?? me.period, parent_id: null } };
    }
  }
  if (patch.placement) {
    const { period, parent_id } = patch.placement;
    stmts.push(d.prepare('UPDATE goals SET period = ?, level = ?, parent_id = ? WHERE id = ?').bind(period, levelOf(period) ?? me.level, parent_id, id));
    for (const c of all.filter((g) => g.parent_id === id && parentPeriod(g.period) !== period)) {
      stmts.push(d.prepare('UPDATE goals SET parent_id = NULL WHERE id = ?').bind(c.id));
    }
  }
  if (patch.name !== undefined) stmts.push(d.prepare('UPDATE goals SET name = ? WHERE id = ?').bind(patch.name, id));
  if (patch.color !== undefined) stmts.push(d.prepare('UPDATE goals SET color = ? WHERE id = ?').bind(patch.color, id));
  if (patch.notes !== undefined) stmts.push(d.prepare('UPDATE goals SET notes = ? WHERE id = ?').bind(patch.notes, id));
  if (patch.metric) {
    stmts.push(d.prepare('UPDATE goals SET metric_unit = ?, metric_start = ?, metric_target = ? WHERE id = ?').bind(patch.metric.unit, patch.metric.start, patch.metric.target, id));
  }
  if (patch.archived !== undefined) stmts.push(d.prepare('UPDATE goals SET archived_at = ? WHERE id = ?').bind(patch.archived ? now() : null, id));
  if (stmts.length) await d.batch(stmts);
}

/** Tick a milestone, or a quarterly goal without a target. */
export async function setGoalDone(id: string, done: boolean): Promise<void> {
  await (await database()).prepare('UPDATE goals SET done_at = ? WHERE id = ?').bind(done ? now() : null, id).run();
}

/** Every check-in, oldest first. One user makes a few hundred a year, so reviews filter in code. */
export async function listCheckins(goalId?: string): Promise<Checkin[]> {
  const { results } = await (await database())
    .prepare(`SELECT id, goal_id, day, value, note FROM goal_checkins${goalId ? ' WHERE goal_id = ?' : ''} ORDER BY day, created_at`)
    .bind(...(goalId ? [goalId] : []))
    .all<Checkin>();
  return results;
}
export async function addCheckin(goalId: string, value: number, note: string): Promise<void> {
  await (await database())
    .prepare('INSERT INTO goal_checkins (id, goal_id, day, value, note, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), goalId, await today(), value, note, now())
    .run();
}
export async function removeCheckin(id: string): Promise<void> {
  await (await database()).prepare('DELETE FROM goal_checkins WHERE id = ?').bind(id).run();
}

/** Score a quarterly goal and close it. Its unfinished milestones close with it. */
export async function closeGoal(id: string, score: number): Promise<void> {
  const d = await database();
  const at = now();
  await d.batch([
    d.prepare('UPDATE goals SET score = ?, closed_at = ? WHERE id = ?').bind(score, at, id),
    d.prepare('UPDATE goals SET closed_at = ? WHERE parent_id = ? AND done_at IS NULL AND closed_at IS NULL').bind(at, id),
  ]);
}
/** Undo closeGoal, milestones included. A copy already carried on stays where it is. */
export async function reopenGoal(id: string): Promise<void> {
  const d = await database();
  await d.batch([
    d.prepare('UPDATE goals SET closed_at = NULL WHERE parent_id = ?1 AND closed_at = (SELECT closed_at FROM goals WHERE id = ?1)').bind(id),
    d.prepare('UPDATE goals SET score = NULL, closed_at = NULL WHERE id = ?').bind(id),
  ]);
}
/**
 * Continue an unreached goal in the next quarter: a copy that starts where this one stands and
 * keeps the target. Into a new year it goes under the yearly goal of the same name, if there is
 * one. Does nothing when it was carried before.
 */
export async function carryGoal(id: string, withTasks: boolean): Promise<void> {
  const all = await listGoals(true);
  const g = all.find((x) => x.id === id);
  if (!g || g.level !== 'quarter' || isReached(g) || all.some((x) => x.carried_from === id && !x.archived_at)) return;
  const period = shiftPeriod(g.period, 1);
  const up = all.find((x) => x.id === g.parent_id);
  const parent = up?.period === parentPeriod(period)
    ? up
    : all.find((x) => up && x.level === 'year' && x.period === yearOf(period) && x.workspace_id === g.workspace_id && x.name === up.name && !x.archived_at);
  const next = await createGoal({
    name: g.name, color: g.color, workspace_id: g.workspace_id, period, parent_id: parent?.id ?? null,
    metric: { unit: g.metric_unit, start: g.metric_target === null ? null : currentOf(g), target: g.metric_target },
  });
  const d = await database();
  const stmts = [d.prepare('UPDATE goals SET carried_from = ?, notes = ? WHERE id = ?').bind(id, g.notes, next)];
  if (withTasks) {
    const ids = [...subtree(id, all)];
    stmts.push(d.prepare(`UPDATE tasks SET goal_id = ?, updated_at = ? WHERE deleted_at IS NULL AND done_at IS NULL AND goal_id IN (${ids.map(() => '?').join(', ')})`).bind(next, now(), ...ids));
  }
  await d.batch(stmts);
}

/** Notes of a monthly check ('2027-03') or a quarter's review ('2027-Q1'). */
export interface PeriodRow {
  key: string;
  notes: string;
  reviewed_at: string | null;
}
export async function getPeriod(key: string): Promise<PeriodRow> {
  const r = await (await database()).prepare('SELECT key, notes, reviewed_at FROM periods WHERE key = ?').bind(key).first<PeriodRow>();
  return r ?? { key, notes: '', reviewed_at: null };
}
export async function savePeriod(key: string, notes: string, reviewed: boolean): Promise<void> {
  await (await database())
    .prepare(
      `INSERT INTO periods (key, notes, reviewed_at) VALUES (?1, ?2, ?3)
       ON CONFLICT(key) DO UPDATE SET notes = ?2, reviewed_at = CASE WHEN ?3 IS NULL THEN NULL ELSE COALESCE(reviewed_at, ?3) END`,
    )
    .bind(key, notes, reviewed ? now() : null)
    .run();
}

/** Open tasks under some goals (a goal and its subtree), plus the ones finished most recently. */
export async function goalTasks(ids: string[]): Promise<{ open: Task[]; done: Task[] }> {
  if (!ids.length) return { open: [], done: [] };
  const d = await database();
  const marks = ids.map(() => '?').join(', ');
  const [open, done] = await Promise.all([
    d.prepare(`SELECT ${COLUMNS} FROM tasks WHERE goal_id IN (${marks}) AND deleted_at IS NULL AND done_at IS NULL`).bind(...ids).all<Task>(),
    d.prepare(`SELECT ${COLUMNS} FROM tasks WHERE goal_id IN (${marks}) AND deleted_at IS NULL AND done_at IS NOT NULL ORDER BY done_at DESC LIMIT 30`).bind(...ids).all<Task>(),
  ]);
  return { open: open.results.sort(byUrgency), done: done.results };
}

// ---------------------------------------------------------------- weeks

export interface WeekRow {
  start: string;
  intention: string;
  review_notes: string;
  reviewed_at: string | null;
}
export async function getWeek(start: string): Promise<WeekRow> {
  const r = await (await database()).prepare('SELECT start, intention, review_notes, reviewed_at FROM weeks WHERE start = ?').bind(start).first<WeekRow>();
  return r ?? { start, intention: '', review_notes: '', reviewed_at: null };
}
export async function saveWeek(start: string, patch: { intention?: string; review_notes?: string; reviewed?: boolean }): Promise<void> {
  const d = await database();
  const w = await getWeek(start);
  const reviewed_at = patch.reviewed === undefined ? w.reviewed_at : patch.reviewed ? (w.reviewed_at ?? now()) : null;
  await d
    .prepare(
      `INSERT INTO weeks (start, intention, review_notes, reviewed_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(start) DO UPDATE SET intention = ?2, review_notes = ?3, reviewed_at = ?4`,
    )
    .bind(start, patch.intention ?? w.intention, patch.review_notes ?? w.review_notes, reviewed_at)
    .run();
}
export async function listWeekRows(): Promise<WeekRow[]> {
  const { results } = await (await database()).prepare('SELECT start, intention, review_notes, reviewed_at FROM weeks ORDER BY start DESC').all<WeekRow>();
  return results;
}

/** Every task planned (or due, when unplanned) in the week starting `monday`, open or done. */
export async function weekTasks(monday: string, scope: Scope = null): Promise<Task[]> {
  const w = ws(scope, 3);
  const { results } = await (await database())
    .prepare(`SELECT ${COLUMNS} FROM tasks WHERE deleted_at IS NULL AND COALESCE(date, deadline) BETWEEN ?1 AND ?2${w.sql}`)
    .bind(monday, addDays(monday, 6), ...w.args)
    .all<Task>();
  return results.sort(byUrgency);
}

/** Open tasks planned before `monday` that never got done: what rolls into this week. */
export async function carriedInto(monday: string, scope: Scope = null): Promise<Task[]> {
  const w = ws(scope, 2);
  const { results } = await (await database())
    .prepare(`SELECT ${COLUMNS} FROM tasks WHERE deleted_at IS NULL AND done_at IS NULL AND date < ?1${w.sql}`)
    .bind(monday, ...w.args)
    .all<Task>();
  return results.sort(byUrgency);
}

/** Tasks finished between two days (inclusive), by the day they were ticked in the app's time zone. */
export async function doneBetween(from: string, to: string, scope: Scope = null): Promise<(Task & { done_day: string })[]> {
  const tz = (await cf()).TIMEZONE;
  const w = ws(scope, 3);
  const { results } = await (await database())
    .prepare(`SELECT ${COLUMNS} FROM tasks WHERE deleted_at IS NULL AND done_at >= ?1 AND done_at < ?2${w.sql} ORDER BY done_at`)
    .bind(`${addDays(from, -1)}T00:00:00Z`, `${addDays(to, 2)}T00:00:00Z`, ...w.args)
    .all<Task>();
  return results
    .map((t) => ({ ...t, done_day: localDate(t.done_at!, tz) }))
    .filter((t) => t.done_day >= from && t.done_day <= to);
}

/** Finished work per week (by Monday), newest first: for the archive. */
export async function doneByWeek(scope: Scope = null): Promise<Map<string, { count: number; minutes: number }>> {
  const tz = (await cf()).TIMEZONE;
  const w = ws(scope, 1);
  const { results } = await (await database())
    .prepare(`SELECT done_at, estimate FROM tasks WHERE deleted_at IS NULL AND done_at IS NOT NULL${w.sql} ORDER BY done_at DESC LIMIT 10000`)
    .bind(...w.args)
    .all<{ done_at: string; estimate: number | null }>();
  const out = new Map<string, { count: number; minutes: number }>();
  for (const r of results) {
    const k = mondayOf(localDate(r.done_at, tz));
    const v = out.get(k) ?? { count: 0, minutes: 0 };
    v.count += 1;
    v.minutes += r.estimate ?? 0;
    out.set(k, v);
  }
  return out;
}

/**
 * Close a day: every open, non-repeating task planned for `day` or earlier moves to the next
 * weekday, and counts one more carry. Repeating tasks keep their own rhythm. Returns how many moved.
 */
export async function wrapUpDay(day: string, scope: Scope = null): Promise<number> {
  const w = ws(scope, 4);
  const r = await (await database())
    .prepare(`UPDATE tasks SET date = ?1, carries = carries + 1, updated_at = ?2 WHERE deleted_at IS NULL AND done_at IS NULL AND repeat IS NULL AND date <= ?3${w.sql}`)
    .bind(nextWorkday(day), now(), day, ...w.args)
    .run();
  return r.meta.changes ?? 0;
}

/** Monday rollover: what is left from earlier weeks goes back to the Inbox for triage, one more carry each. */
export async function rollOver(monday: string, scope: Scope = null): Promise<number> {
  const w = ws(scope, 3);
  const r = await (await database())
    .prepare(`UPDATE tasks SET date = NULL, carries = carries + 1, updated_at = ?1 WHERE deleted_at IS NULL AND done_at IS NULL AND repeat IS NULL AND date < ?2${w.sql}`)
    .bind(now(), monday, ...w.args)
    .run();
  return r.meta.changes ?? 0;
}

/** Open tasks that have been pushed on twice or more, most-pushed first. */
export async function staleTasks(min = 2, scope: Scope = null): Promise<Task[]> {
  const w = ws(scope, 2);
  const { results } = await (await database())
    .prepare(`SELECT ${COLUMNS} FROM tasks WHERE deleted_at IS NULL AND done_at IS NULL AND carries >= ?1${w.sql} ORDER BY carries DESC, created_at`)
    .bind(min, ...w.args)
    .all<Task>();
  return results;
}

// ---------------------------------------------------------------- weekly priorities

export interface WeekPriority {
  id: string;
  week_start: string;
  title: string;
  goal_id: string | null;
  position: number;
  done_at: string | null;
}
export const MAX_PRIORITIES = 5;
export async function listPriorities(monday: string): Promise<WeekPriority[]> {
  const { results } = await (await database())
    .prepare('SELECT id, week_start, title, goal_id, position, done_at FROM week_priorities WHERE week_start = ? ORDER BY position, created_at')
    .bind(monday)
    .all<WeekPriority>();
  return results;
}
/** The priorities of every week that starts between two days (inclusive). */
export async function prioritiesBetween(from: string, to: string): Promise<WeekPriority[]> {
  const { results } = await (await database())
    .prepare('SELECT id, week_start, title, goal_id, position, done_at FROM week_priorities WHERE week_start BETWEEN ? AND ? ORDER BY week_start, position')
    .bind(from, to)
    .all<WeekPriority>();
  return results;
}
/** Adds a priority unless the week already has the maximum. Returns false when it is full. */
export async function addPriority(monday: string, title: string, goal_id: string | null): Promise<boolean> {
  const d = await database();
  const r = await d
    .prepare(
      `INSERT INTO week_priorities (id, week_start, title, goal_id, position, created_at)
       SELECT ?1, ?2, ?3, ?4, COALESCE(MAX(position), -1) + 1, ?5 FROM week_priorities WHERE week_start = ?2
       HAVING COUNT(*) < ?6`,
    )
    .bind(crypto.randomUUID(), monday, title, goal_id, now(), MAX_PRIORITIES)
    .run();
  return (r.meta.changes ?? 0) > 0;
}
export async function setPriorityDone(id: string, done: boolean): Promise<void> {
  await (await database()).prepare('UPDATE week_priorities SET done_at = ? WHERE id = ?').bind(done ? now() : null, id).run();
}
export async function removePriority(id: string): Promise<void> {
  await (await database()).prepare('DELETE FROM week_priorities WHERE id = ?').bind(id).run();
}

// ---------------------------------------------------------------- search

export interface SearchQuery {
  q?: string;
  /** A goal and its subtree. */
  goals?: string[];
  workspace?: string;
  status?: 'open' | 'done' | '';
  from?: string;
  to?: string;
}
/** Title and notes, newest touched first. Dates filter on the planned day, or the day it was done. */
export async function searchTasks(s: SearchQuery): Promise<Task[]> {
  const where = ['deleted_at IS NULL'];
  const args: unknown[] = [];
  if (s.q) {
    where.push("(title LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\')");
    const like = `%${s.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    args.push(like, like);
  }
  if (s.goals?.length) { where.push(`goal_id IN (${s.goals.map(() => '?').join(', ')})`); args.push(...s.goals); }
  if (s.workspace) { where.push('workspace_id = ?'); args.push(s.workspace); }
  if (s.status === 'open') where.push('done_at IS NULL');
  if (s.status === 'done') where.push('done_at IS NOT NULL');
  if (s.from) { where.push('COALESCE(substr(done_at, 1, 10), date, deadline, substr(created_at, 1, 10)) >= ?'); args.push(s.from); }
  if (s.to) { where.push('COALESCE(substr(done_at, 1, 10), date, deadline, substr(created_at, 1, 10)) <= ?'); args.push(s.to); }
  const { results } = await (await database())
    .prepare(`SELECT ${COLUMNS} FROM tasks WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT 100`)
    .bind(...args)
    .all<Task>();
  return results;
}

// ---------------------------------------------------------------- settings

export const DEFAULT_DAY_HOURS = 6;
export async function dayHours(): Promise<number> {
  const r = await (await database()).prepare("SELECT value FROM settings WHERE key = 'day_hours'").first<{ value: string }>();
  const n = Number(r?.value);
  return Number.isFinite(n) && n > 0 && n <= 24 ? n : DEFAULT_DAY_HOURS;
}
export async function setDayHours(n: number): Promise<void> {
  await (await database())
    .prepare("INSERT INTO settings (key, value) VALUES ('day_hours', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1")
    .bind(String(n))
    .run();
}

// ---------------------------------------------------------------- icebox scratchpad

/** The Icebox's free-text note: one per workspace, plus one for "All workspaces". */
const scratchKey = (scope: Scope) => `icebox_note:${scope ?? 'all'}`;
export async function getScratchpad(scope: Scope): Promise<string> {
  const r = await (await database()).prepare('SELECT value FROM settings WHERE key = ?').bind(scratchKey(scope)).first<{ value: string }>();
  return r?.value ?? '';
}
export async function saveScratchpad(scope: Scope, text: string): Promise<void> {
  await (await database())
    .prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2')
    .bind(scratchKey(scope), text)
    .run();
}

/** Per goal: open tasks, and when something under it was last finished. */
export async function goalCounts(): Promise<Map<string, { open: number; last_done: string | null }>> {
  const { results } = await (await database())
    .prepare(
      `SELECT goal_id, SUM(done_at IS NULL) AS open, MAX(done_at) AS last_done
       FROM tasks WHERE deleted_at IS NULL AND goal_id IS NOT NULL GROUP BY goal_id`,
    )
    .all<{ goal_id: string; open: number; last_done: string | null }>();
  return new Map(results.map((r) => [r.goal_id, { open: r.open ?? 0, last_done: r.last_done }]));
}

// ---------------------------------------------------------------- workspaces

/** Where new things go when no workspace is picked (the "All" view, or older rows). */
export const DEFAULT_WORKSPACE = 'personal';
export interface Workspace {
  id: string;
  name: string;
  color: number;
}
export async function listWorkspaces(): Promise<Workspace[]> {
  const { results } = await (await database()).prepare('SELECT id, name, color FROM workspaces ORDER BY position, name').all<Workspace>();
  return results;
}

// ---------------------------------------------------------------- steps and blockers

export interface Step {
  id: string;
  task_id: string;
  title: string;
  done_at: string | null;
}
export async function listSteps(taskId: string): Promise<Step[]> {
  const { results } = await (await database())
    .prepare('SELECT id, task_id, title, done_at FROM subtasks WHERE task_id = ? ORDER BY position, created_at')
    .bind(taskId)
    .all<Step>();
  return results;
}
export async function addStep(taskId: string, title: string): Promise<void> {
  const d = await database();
  await d
    .prepare('INSERT INTO subtasks (id, task_id, title, position, created_at) SELECT ?1, ?2, ?3, COALESCE(MAX(position) + 1, 0), ?4 FROM subtasks WHERE task_id = ?2')
    .bind(crypto.randomUUID(), taskId, title, now())
    .run();
}
export async function setStepDone(id: string, done: boolean): Promise<void> {
  await (await database()).prepare('UPDATE subtasks SET done_at = ? WHERE id = ?').bind(done ? now() : null, id).run();
}
export async function renameStep(id: string, title: string): Promise<void> {
  await (await database()).prepare('UPDATE subtasks SET title = ? WHERE id = ?').bind(title, id).run();
}
export async function removeStep(id: string): Promise<void> {
  await (await database()).prepare('DELETE FROM subtasks WHERE id = ?').bind(id).run();
}
/** Turn a step into a task of its own, blocking the task it came from. */
export async function promoteStep(id: string): Promise<string | null> {
  const d = await database();
  const s = await d.prepare('SELECT id, task_id, title, done_at FROM subtasks WHERE id = ?').bind(id).first<Step>();
  if (!s) return null;
  const parent = await getTask(s.task_id);
  if (!parent) return null;
  const newId = await createTask({ title: s.title, goal_id: parent.goal_id, workspace_id: parent.workspace_id });
  if (s.done_at) await setDone(newId, true);
  await d.batch([
    d.prepare('INSERT OR IGNORE INTO task_blockers (task_id, blocker_id, created_at) VALUES (?, ?, ?)').bind(parent.id, newId, now()),
    d.prepare('DELETE FROM subtasks WHERE id = ?').bind(id),
  ]);
  return newId;
}

/** The tasks `taskId` waits on (open first), and the tasks waiting on it. */
export async function taskLinks(taskId: string): Promise<{ blockers: Task[]; blocking: Task[] }> {
  const d = await database();
  const [a, b] = await Promise.all([
    d.prepare(`SELECT ${COLUMNS} FROM tasks WHERE deleted_at IS NULL AND id IN (SELECT blocker_id FROM task_blockers WHERE task_id = ?) ORDER BY done_at IS NOT NULL, created_at`).bind(taskId).all<Task>(),
    d.prepare(`SELECT ${COLUMNS} FROM tasks WHERE deleted_at IS NULL AND id IN (SELECT task_id FROM task_blockers WHERE blocker_id = ?) ORDER BY done_at IS NOT NULL, created_at`).bind(taskId).all<Task>(),
  ]);
  return { blockers: a.results, blocking: b.results };
}

/**
 * Every task that (directly or through others) waits on `taskId`. A task in this set can't become
 * a blocker of `taskId`, or the two would wait on each other forever.
 */
async function dependents(taskId: string): Promise<Set<string>> {
  const { results } = await (await database())
    .prepare(
      `WITH RECURSIVE dep(id) AS (
         SELECT task_id FROM task_blockers WHERE blocker_id = ?1
         UNION SELECT b.task_id FROM task_blockers b JOIN dep ON b.blocker_id = dep.id
       ) SELECT id FROM dep`,
    )
    .bind(taskId)
    .all<{ id: string }>();
  return new Set(results.map((r) => r.id));
}

/** Open tasks that could block `taskId`: not itself, not already a blocker, and no loops. */
export async function blockerCandidates(taskId: string): Promise<Task[]> {
  const d = await database();
  const [{ results }, deps] = await Promise.all([
    d.prepare(
      `SELECT ${COLUMNS} FROM tasks WHERE deleted_at IS NULL AND done_at IS NULL AND id <> ?1
         AND id NOT IN (SELECT blocker_id FROM task_blockers WHERE task_id = ?1)
       ORDER BY title COLLATE NOCASE LIMIT 500`,
    ).bind(taskId).all<Task>(),
    dependents(taskId),
  ]);
  return results.filter((t) => !deps.has(t.id));
}

/** Returns false when the link would make a loop (or names the task itself). */
export async function addBlocker(taskId: string, blockerId: string): Promise<boolean> {
  if (taskId === blockerId || (await dependents(taskId)).has(blockerId)) return false;
  if (!(await getTask(taskId)) || !(await getTask(blockerId))) return false;
  await (await database())
    .prepare('INSERT OR IGNORE INTO task_blockers (task_id, blocker_id, created_at) VALUES (?, ?, ?)')
    .bind(taskId, blockerId, now())
    .run();
  return true;
}
export async function removeBlocker(taskId: string, blockerId: string): Promise<void> {
  await (await database()).prepare('DELETE FROM task_blockers WHERE task_id = ? AND blocker_id = ?').bind(taskId, blockerId).run();
}

// ---------------------------------------------------------------- objects (see objects.ts)

/** Tasks about an object (linked through task_objects), open first. */
export async function tasksOfObject(objectId: string): Promise<Task[]> {
  const { results } = await (await database())
    .prepare(`SELECT ${COLUMNS} FROM tasks WHERE deleted_at IS NULL AND id IN (SELECT task_id FROM task_objects WHERE object_id = ?)`)
    .bind(objectId)
    .all<Task>();
  return results.sort((a, b) => Number(!!a.done_at) - Number(!!b.done_at) || byUrgency(a, b));
}
