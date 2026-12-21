/**
 * The MCP server's tools: what Claude (or any MCP client) can do with the tasks app.
 * Each call reads and writes the same D1 data as the pages, through src/lib/db.ts.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  VIEWS,
  carriedInto,
  createTask,
  dayHours,
  getGoal,
  getTask,
  getWeek,
  goalCounts,
  listGoals,
  listPriorities,
  listTasks,
  listWorkspaces,
  removeTask,
  saveWeek,
  searchTasks,
  setDone,
  setIced,
  today,
  updateTask,
  weekTasks,
  type Goal,
  type Task,
  type TaskPatch,
} from './db';
import { currentOf, paceOf } from './progress';
import { subtree } from './rollup';
import { addLinks, addTaskObjects, findOrCreate, getObject, listProperties, listTypes, outgoing, searchObjects, taskObjects, updateObject, type Obj, type ObjectProperty } from './objects';
import { findType, parseValue } from './object-logic';
import { REPEATS } from './task-logic';
import { mondayOf, weekRange } from './week';
import { readCalendars } from './calendar';
import { addDays } from './format';
import { AVEVA_FAMILIES, AvevaUnavailable, getAvevaTopic, listAvevaPublications, searchAveva } from './aveva';

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const TIME = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24h)');
const PRIORITY = z.enum(['High', 'Medium', 'Low']);
// "Chosen days" needs a weekday list the app doesn't expose here yet.
const REPEAT = z.enum(REPEATS.filter((r) => r !== 'Chosen days') as [string, ...string[]]);
const WORKSPACE = z.string().describe('Workspace id from list_workspaces, e.g. "personal" or "work"');

class ToolError extends Error {}

/** A task as Claude sees it: goal and workspace by name too, estimate in minutes. */
function shape(t: Task, goals: Map<string, Goal>) {
  return {
    id: t.id,
    title: t.title,
    ...(t.notes ? { notes: t.notes } : {}),
    priority: t.priority,
    date: t.date,
    time: t.time,
    deadline: t.deadline,
    estimate_minutes: t.estimate,
    repeat: t.repeat,
    goal: t.goal_id ? { id: t.goal_id, name: goals.get(t.goal_id)?.path ?? null } : null,
    workspace: t.workspace_id,
    done_at: t.done_at,
    ...(t.iced_at ? { iced: true } : {}),
    ...(t.carries ? { carried: t.carries } : {}),
  };
}
async function goalMap() {
  return new Map((await listGoals(true)).map((g) => [g.id, g]));
}
const result = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 1) }] });
const failure = (message: string) => ({ content: [{ type: 'text' as const, text: message }], isError: true });

/** Run a tool body; input problems come back as a tool error the model can read and fix. */
async function run(body: () => Promise<unknown>) {
  try {
    return result(await body());
  } catch (e) {
    if (e instanceof ToolError || e instanceof AvevaUnavailable) return failure(e.message);
    throw e;
  }
}

async function checkRefs(input: { goal_id?: string | null; workspace?: string }) {
  if (input.workspace !== undefined && !(await listWorkspaces()).some((w) => w.id === input.workspace)) {
    throw new ToolError(`Unknown workspace "${input.workspace}". Call list_workspaces for the ids.`);
  }
  if (input.goal_id && !(await getGoal(input.goal_id))) throw new ToolError(`Unknown goal "${input.goal_id}". Call list_goals for the ids.`);
}
async function mustGetTask(id: string) {
  const t = await getTask(id);
  if (!t) throw new ToolError(`No task with id "${id}".`);
  return t;
}

const taskFields = {
  notes: z.string().max(20_000).optional().describe('Free text notes (Markdown is fine)'),
  priority: PRIORITY.nullable().optional(),
  date: DATE.nullable().optional().describe('Day it is planned for. null = no day (Inbox)'),
  time: TIME.nullable().optional().describe('Time of day, needs a date'),
  deadline: DATE.nullable().optional().describe('Due date, separate from the planned day'),
  estimate_minutes: z.number().int().positive().max(14 * 24 * 60).nullable().optional(),
  repeat: REPEAT.nullable().optional().describe('Repeats from its date. A repeating task without a date starts today'),
  goal_id: z.string().nullable().optional().describe('Goal id from list_goals'),
  icebox: z
    .boolean()
    .optional()
    .describe('true parks it in the Icebox (someday, not committed to; clears date, time and deadline). false takes it out, back to the Inbox. Giving it a date or deadline also takes it out'),
};
/** An Icebox task has no day: a date or deadline and icebox: true contradict each other. */
function checkIcebox(a: { icebox?: boolean; date?: string | null; deadline?: string | null; repeat?: string | null }) {
  if (a.icebox && (a.date || a.deadline || a.repeat)) throw new ToolError('An Icebox task has no date, deadline or repeat. Drop those, or leave icebox out.');
}

export function buildMcpServer(): McpServer {
  const server = new McpServer(
    { name: 'tasks', version: '1.0.0' },
    {
      instructions:
        "Ymar's personal tasks app: tasks with a planned day, optional deadline, priority, estimate and goal, grouped in workspaces (e.g. Personal, Work), plus goals and weekly plans. " +
        'Dates are YYYY-MM-DD in the app time zone; every list says what "today" is. Ticking a repeating task moves it to its next date instead of finishing it. ' +
        'It also holds a private copy of AVEVA documentation (System Platform, OMI, PI, CONNECT, MES): for AVEVA product questions, call search_aveva_docs, then get_aveva_topic on the best hits, and cite their url.',
    },
  );

  server.registerTool(
    'list_tasks',
    {
      title: 'List tasks',
      description:
        'Open tasks in one view. today: planned or due today or earlier (overdue included). week: the next 7 days after today. inbox: no date and no deadline, not iced. icebox: parked someday tasks (most recently parked first). scheduled: everything after today. done: the 50 most recently finished.',
      inputSchema: { view: z.enum(VIEWS).default('today'), workspace: WORKSPACE.optional().describe('Only this workspace; omit for all') },
      annotations: { readOnlyHint: true },
    },
    ({ view, workspace }) =>
      run(async () => {
        const [tasks, goals] = await Promise.all([listTasks(view, workspace ?? null), goalMap()]);
        return { today: await today(), view, tasks: tasks.map((t) => shape(t, goals)) };
      }),
  );

  server.registerTool(
    'search_tasks',
    {
      title: 'Search tasks',
      description: 'Search titles and notes, newest touched first (max 100). Date filters match the planned day, or the day it was done.',
      inputSchema: {
        query: z.string().optional(),
        goal_id: z.string().optional().describe('A goal and everything under it'),
        workspace: WORKSPACE.optional(),
        status: z.enum(['open', 'done']).optional(),
        from: DATE.optional(),
        to: DATE.optional(),
      },
      annotations: { readOnlyHint: true },
    },
    (a) =>
      run(async () => {
        const goals = await goalMap();
        const under = a.goal_id ? [...subtree(a.goal_id, [...goals.values()])] : undefined;
        const tasks = await searchTasks({ q: a.query, goals: under, workspace: a.workspace, status: a.status ?? '', from: a.from, to: a.to });
        return { today: await today(), tasks: tasks.map((t) => shape(t, goals)) };
      }),
  );

  server.registerTool(
    'get_task',
    { title: 'Get a task', description: 'One task with its notes.', inputSchema: { id: z.string() }, annotations: { readOnlyHint: true } },
    ({ id }) => run(async () => shape(await mustGetTask(id), await goalMap())),
  );

  server.registerTool(
    'create_task',
    {
      title: 'Create a task',
      description: 'Add a task. Without a date or deadline it lands in the Inbox; with icebox: true it is parked in the Icebox instead.',
      inputSchema: { title: z.string().trim().min(1).max(500), ...taskFields, workspace: WORKSPACE.optional().describe('Defaults to the goal\'s workspace, else "personal"') },
    },
    (a) =>
      run(async () => {
        await checkRefs(a);
        checkIcebox(a);
        if (a.time && !a.date) throw new ToolError('A time needs a date.');
        const goal = a.goal_id ? await getGoal(a.goal_id) : null;
        const id = await createTask({
          title: a.title,
          priority: a.priority ?? null,
          date: a.date ?? (a.repeat ? await today() : null),
          time: a.time ?? null,
          estimate: a.estimate_minutes ?? null,
          repeat: a.repeat ?? null,
          goal_id: a.goal_id ?? null,
          workspace_id: a.workspace ?? goal?.workspace_id,
        });
        if (a.notes || a.deadline) await updateTask(id, { notes: a.notes ?? '', deadline: a.deadline ?? null });
        if (a.icebox) await setIced(id, true);
        return shape((await getTask(id))!, await goalMap());
      }),
  );

  server.registerTool(
    'update_task',
    {
      title: 'Update a task',
      description: 'Change any fields of a task. Only the fields you pass change; pass null to clear one. To finish a task use complete_task.',
      inputSchema: { id: z.string(), title: z.string().trim().min(1).max(500).optional(), ...taskFields, workspace: WORKSPACE.optional() },
      annotations: { idempotentHint: true },
    },
    ({ id, estimate_minutes, workspace, icebox, ...rest }) =>
      run(async () => {
        const current = await mustGetTask(id);
        await checkRefs({ goal_id: rest.goal_id, workspace });
        checkIcebox({ icebox, ...rest });
        const patch: TaskPatch = { ...rest } as TaskPatch;
        if (estimate_minutes !== undefined) patch.estimate = estimate_minutes;
        if (workspace !== undefined) patch.workspace_id = workspace;
        const date = 'date' in patch ? patch.date : current.date;
        const time = 'time' in patch ? patch.time : current.time;
        if (time && !date && !icebox) throw new ToolError('A time needs a date. Clear the time too, or keep a date.');
        if (icebox && current.repeat && !('repeat' in patch && patch.repeat === null)) throw new ToolError('A repeating task can\'t go to the Icebox. Pass repeat: null too.');
        if (patch.repeat && !date) patch.date = await today();
        await updateTask(id, patch);
        // Out of the Icebox without a day goes back to the Inbox; a date or deadline already took it out.
        if (icebox === true) await setIced(id, true);
        else if (icebox === false && current.iced_at && !patch.date && !patch.deadline) await setIced(id, false);
        return shape((await getTask(id))!, await goalMap());
      }),
  );

  server.registerTool(
    'complete_task',
    {
      title: 'Complete a task',
      description: 'Tick a task off (done: false reopens it). A repeating task moves to its next date and stays open.',
      inputSchema: { id: z.string(), done: z.boolean().default(true) },
    },
    ({ id, done }) =>
      run(async () => {
        await mustGetTask(id);
        await setDone(id, done);
        return shape((await getTask(id))!, await goalMap());
      }),
  );

  server.registerTool(
    'delete_task',
    {
      title: 'Delete a task',
      description: 'Remove a task. It is soft-deleted (kept in the database, gone from the app).',
      inputSchema: { id: z.string() },
      annotations: { destructiveHint: true },
    },
    ({ id }) =>
      run(async () => {
        const t = await mustGetTask(id);
        await removeTask(id);
        return { deleted: { id, title: t.title } };
      }),
  );

  server.registerTool(
    'list_goals',
    {
      title: 'List goals',
      description:
        'Goals as a tree: year goals, quarterly goals under them, monthly milestones under those (parent_id links them; path names the chain). A quarterly goal can have a metric (start, target, current value and pace: on track, behind, reached); closed ones have a score from 0 to 1. With open task count and when a task under it was last finished.',
      inputSchema: { workspace: WORKSPACE.optional(), include_archived: z.boolean().default(false) },
      annotations: { readOnlyHint: true },
    },
    ({ workspace, include_archived }) =>
      run(async () => {
        const [goals, counts, t] = await Promise.all([listGoals(include_archived, workspace ?? null), goalCounts(), today()]);
        return goals.map((g) => ({
          id: g.id,
          name: g.name,
          level: g.level,
          period: g.period,
          parent_id: g.parent_id,
          path: g.path,
          ...(g.notes ? { notes: g.notes } : {}),
          workspace: g.workspace_id,
          archived: !!g.archived_at,
          ...(g.level === 'quarter' && g.metric_target !== null
            ? { metric: { unit: g.metric_unit, start: g.metric_start ?? 0, target: g.metric_target, current: currentOf(g), last_updated: g.last_checkin, pace: paceOf(g, t) } }
            : g.level === 'year' ? {} : { done: !!g.done_at }),
          ...(g.closed_at ? { closed: true, score: g.score } : {}),
          open_tasks: counts.get(g.id)?.open ?? 0,
          last_done: counts.get(g.id)?.last_done ?? null,
        }));
      }),
  );

  server.registerTool(
    'list_workspaces',
    { title: 'List workspaces', description: 'The workspaces tasks and goals belong to.', inputSchema: {}, annotations: { readOnlyHint: true } },
    () => run(() => listWorkspaces()),
  );

  server.registerTool(
    'get_week',
    {
      title: 'Get a week plan',
      description:
        "A week (Monday to Sunday): its intention, weekly priorities and review notes, every task planned or due in it (open and done), and open tasks from earlier weeks that roll into it. Defaults to this week.",
      inputSchema: { date: DATE.optional().describe('Any day in the week'), workspace: WORKSPACE.optional() },
      annotations: { readOnlyHint: true },
    },
    ({ date, workspace }) =>
      run(async () => {
        const t = await today();
        const monday = mondayOf(date ?? t);
        const scope = workspace ?? null;
        const [week, tasks, carried, goals, hours, priorities, calendar] = await Promise.all([getWeek(monday), weekTasks(monday, scope), carriedInto(monday, scope), goalMap(), dayHours(), listPriorities(monday), readCalendars(monday, addDays(monday, 6))]);
        return {
          today: t,
          week: { start: monday, range: weekRange(monday), intention: week.intention, review_notes: week.review_notes, reviewed: !!week.reviewed_at },
          priorities: priorities.map((p) => ({ id: p.id, title: p.title, goal: p.goal_id ? (goals.get(p.goal_id)?.path ?? p.goal_id) : null, done: !!p.done_at })),
          day_capacity_hours: hours,
          // Busy minutes in working hours per day from the linked calendars; they come off day_capacity_hours.
          calendar_busy_minutes: Object.fromEntries([...calendar.days].map(([d, c]) => [d, c.busy])),
          tasks: tasks.map((x) => shape(x, goals)),
          carried_in: carried.map((x) => shape(x, goals)),
        };
      }),
  );

  server.registerTool(
    'update_week',
    {
      title: 'Update a week plan',
      description: "Set a week's intention or review notes. Defaults to this week. Only the fields you pass change.",
      inputSchema: { date: DATE.optional().describe('Any day in the week'), intention: z.string().max(5000).optional(), review_notes: z.string().max(20_000).optional() },
      annotations: { idempotentHint: true },
    },
    ({ date, intention, review_notes }) =>
      run(async () => {
        const monday = mondayOf(date ?? (await today()));
        await saveWeek(monday, { intention, review_notes });
        const w = await getWeek(monday);
        return { start: monday, intention: w.intention, review_notes: w.review_notes };
      }),
  );

  server.registerTool(
    'list_objects',
    {
      title: 'List object types and objects',
      description:
        'Objects are typed things besides tasks (Person, Meeting, Project, Book, or types Ymar made), each with its own properties, linked to each other and to tasks. ' +
        'Without arguments: the types and their properties. With query and/or type: matching objects (max 50) with their property values and links.',
      inputSchema: { query: z.string().optional().describe('Words in the name or notes'), type: z.string().optional().describe('Type id or name, e.g. "meeting"'), task_id: z.string().optional().describe('Objects linked to this task') },
      annotations: { readOnlyHint: true },
    },
    ({ query, type, task_id }) =>
      run(async () => {
        const [types, props] = await Promise.all([listTypes(), listProperties()]);
        if (task_id) return { objects: await taskObjects(task_id) };
        if (query === undefined && type === undefined) {
          return { types: types.map((t) => ({ id: t.id, name: t.name, plural: t.plural, count: t.count, properties: props.filter((p) => p.type_id === t.id).map(propShape) })) };
        }
        const t = type ? findType(type, types) : undefined;
        if (type && !t) throw new ToolError(`Unknown type "${type}". Call list_objects without arguments for the types.`);
        const found = await searchObjects(query ?? '', t?.id);
        return { objects: await Promise.all(found.map((o) => objectShape(o, props))) };
      }),
  );

  server.registerTool(
    'create_object',
    {
      title: 'Create an object',
      description:
        'Create an object of a type, or reuse the one with the same type and name. properties: by property name; object-link properties take names of objects ' +
        '(of the target type) and create the ones that are missing. task_ids: tasks to link it to.',
      inputSchema: {
        type: z.string().describe('Type id or name'),
        title: z.string().trim().min(1).max(300),
        properties: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string())])).optional(),
        notes: z.string().max(50_000).optional(),
        task_ids: z.array(z.string()).optional(),
        workspace: WORKSPACE.optional(),
      },
    },
    (a) =>
      run(async () => {
        await checkRefs({ workspace: a.workspace });
        const types = await listTypes();
        const t = findType(a.type, types);
        if (!t) throw new ToolError(`Unknown type "${a.type}". Call list_objects without arguments for the types.`);
        const props = await listProperties(t.id);
        const values: Record<string, unknown> = {};
        const links: [string, string[]][] = [];
        for (const [name, v] of Object.entries(a.properties ?? {})) {
          const p = props.find((x) => x.name.toLowerCase() === name.toLowerCase());
          if (!p) throw new ToolError(`${t.name} has no property "${name}". It has: ${props.map((x) => x.name).join(', ') || 'none'}.`);
          if (p.kind === 'object') {
            if (!p.options) throw new ToolError(`"${p.name}" links to any type; link those objects in the app.`);
            const names = Array.isArray(v) ? v : [String(v)];
            links.push([p.id, await Promise.all(names.map((n) => findOrCreate({ typeId: p.options, title: n }, a.workspace)))]);
          } else {
            values[p.id] = parseValue(p.kind, Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'on' : '') : String(v), p.options);
          }
        }
        // Same type and name: the existing one gets the new values, so a repeat call doesn't duplicate.
        const id = await findOrCreate({ typeId: t.id, title: a.title }, a.workspace);
        const current = (await getObject(id))!;
        await updateObject(id, { props: { ...current.props, ...values }, ...(a.notes ? { notes: a.notes } : {}) });
        for (const [pid, ids] of links) await addLinks(id, pid, ids);
        for (const task of a.task_ids ?? []) { await mustGetTask(task); await addTaskObjects(task, [id]); }
        return objectShape((await getObject(id))!, await listProperties());
      }),
  );

  server.registerTool(
    'search_aveva_docs',
    {
      title: 'Search AVEVA docs',
      description:
        'Full-text search over a private copy of docs.aveva.com (System Platform, Application Server, InTouch, Historian, OMI, PI Server/AF/Vision/Web API, CONNECT, MES and more). ' +
        'Every word must match; if nothing does, any word may. Returns the best topics with a breadcrumb and a snippet (matches in **bold**). ' +
        'Use product terms as they appear in AVEVA docs ("alarm shelving", "redundant engine", "PI Buffer Subsystem"). Then read the useful hits with get_aveva_topic.',
      inputSchema: {
        query: z.string().min(1).max(300),
        family: z.enum(AVEVA_FAMILIES).optional().describe('Only this product family'),
        publication: z.string().optional().describe('Only this publication slug, from list_aveva_publications (e.g. "sp-appserver-2026")'),
        limit: z.number().int().min(1).max(25).default(8),
      },
      annotations: { readOnlyHint: true },
    },
    (a) => run(async () => ({ results: await searchAveva(a) })),
  );

  server.registerTool(
    'get_aveva_topic',
    {
      title: 'Read an AVEVA docs topic',
      description: 'One topic in full, as Markdown, with its breadcrumb, publication and docs.aveva.com url.',
      inputSchema: { id: z.string().describe('Topic id from search_aveva_docs, e.g. "connect/885323"') },
      annotations: { readOnlyHint: true },
    },
    ({ id }) =>
      run(async () => {
        const t = await getAvevaTopic(id);
        if (!t) throw new ToolError(`No AVEVA topic with id "${id}". Use an id from search_aveva_docs.`);
        return t;
      }),
  );

  server.registerTool(
    'list_aveva_publications',
    {
      title: 'List AVEVA publications',
      description: 'The AVEVA publications in the library, by family, with topic counts and when each was last synced.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    () => run(async () => ({ publications: await listAvevaPublications() })),
  );

  return server;
}

const propShape = (p: ObjectProperty) => ({ name: p.name, kind: p.kind, ...(p.kind === 'select' ? { choices: p.options.split('\n') } : {}), ...(p.kind === 'object' && p.options ? { links_to: p.options } : {}) });

/** An object as Claude sees it: properties by name, links by name. */
async function objectShape(o: Obj, props: ObjectProperty[]) {
  const out = await outgoing(o.id);
  const properties: Record<string, unknown> = {};
  for (const p of props.filter((x) => x.type_id === o.type_id)) {
    if (p.kind === 'object') { const l = out.get(p.id); if (l?.length) properties[p.name] = l.map((x) => ({ id: x.id, title: x.title })); }
    else if (o.props[p.id] !== null && o.props[p.id] !== undefined) properties[p.name] = o.props[p.id];
  }
  const related = out.get('') ?? [];
  return {
    id: o.id, type: o.type_id, title: o.title, properties,
    ...(related.length ? { related: related.map((x) => ({ id: x.id, type: x.type_id, title: x.title })) } : {}),
    ...(o.notes ? { notes: o.notes } : {}),
    workspace: o.workspace_id,
  };
}
