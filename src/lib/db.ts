import { getCloudflareContext } from '@opennextjs/cloudflare';
import { addDays, todayIn } from './format';
import { PRIORITY_RANK, nextDateOnComplete } from './task-logic';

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
  done_at: string | null;
  created_at: string;
}
export const VIEWS = ['today', 'week', 'inbox', 'scheduled', 'done'] as const;
export type View = (typeof VIEWS)[number];

const COLUMNS = 'id, title, notes, priority, date, time, deadline, estimate, repeat, done_at, created_at';
const now = () => new Date().toISOString();

async function cf() {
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

/** The tasks of one view. Today: planned or due today or earlier. Inbox: no date and no deadline. */
export async function listTasks(view: View): Promise<Task[]> {
  const d = await database();
  const t = await today();
  const open = 'deleted_at IS NULL AND done_at IS NULL';
  const q = {
    today: `SELECT ${COLUMNS} FROM tasks WHERE ${open} AND (date <= ?1 OR deadline <= ?1)`,
    week: `SELECT ${COLUMNS} FROM tasks WHERE ${open} AND COALESCE(date, deadline) > ?1 AND COALESCE(date, deadline) <= ?2`,
    inbox: `SELECT ${COLUMNS} FROM tasks WHERE ${open} AND date IS NULL AND deadline IS NULL`,
    scheduled: `SELECT ${COLUMNS} FROM tasks WHERE ${open} AND COALESCE(date, deadline) > ?1`,
    done: `SELECT ${COLUMNS} FROM tasks WHERE deleted_at IS NULL AND done_at IS NOT NULL ORDER BY done_at DESC LIMIT 50`,
  }[view];
  const stmt = d.prepare(q);
  const bound = view === 'week' ? stmt.bind(t, addDays(t, 7)) : view === 'today' || view === 'scheduled' ? stmt.bind(t) : stmt;
  const { results } = await bound.all<Task>();
  return view === 'done' ? results : results.sort(byUrgency);
}

export async function counts(): Promise<Record<'today' | 'inbox', number>> {
  const d = await database();
  const t = await today();
  const r = await d
    .prepare(
      `SELECT
         SUM(date <= ?1 OR deadline <= ?1) AS today,
         SUM(date IS NULL AND deadline IS NULL) AS inbox
       FROM tasks WHERE deleted_at IS NULL AND done_at IS NULL`,
    )
    .bind(t)
    .first<{ today: number | null; inbox: number | null }>();
  return { today: r?.today ?? 0, inbox: r?.inbox ?? 0 };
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
}
export async function createTask(input: NewTask): Promise<string> {
  const id = crypto.randomUUID();
  const at = now();
  const d = await database();
  await d
    .prepare('INSERT INTO tasks (id, title, priority, date, time, estimate, repeat, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, input.title, input.priority ?? null, input.date ?? null, input.time ?? null, input.estimate ?? null, input.repeat ?? null, at, at)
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
}
const FIELDS = ['title', 'notes', 'priority', 'date', 'time', 'deadline', 'estimate', 'repeat'] as const;
export async function updateTask(id: string, patch: TaskPatch): Promise<void> {
  const keys = FIELDS.filter((k) => k in patch);
  if (!keys.length) return;
  const d = await database();
  // Column names come from the fixed list above, never from input.
  await d
    .prepare(`UPDATE tasks SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ? AND deleted_at IS NULL`)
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
      return;
    }
  }
  await d.prepare('UPDATE tasks SET done_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').bind(done ? now() : null, now(), id).run();
}

export async function removeTask(id: string): Promise<void> {
  const d = await database();
  await d.prepare('UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').bind(now(), now(), id).run();
}

/** Where a quick move puts a task: today, tomorrow, or no date at all (someday, back to the Inbox). */
export async function moveTask(id: string, to: 'today' | 'tomorrow' | 'someday'): Promise<void> {
  const t = await today();
  await updateTask(id, { date: to === 'today' ? t : to === 'tomorrow' ? addDays(t, 1) : null });
}
