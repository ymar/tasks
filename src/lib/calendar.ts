/**
 * Read-only calendars: a published ICS link per workspace (Outlook: Settings > Calendar > Shared
 * calendars > Publish a calendar). The link is a secret, so it lives in D1 settings, never in the repo.
 * Busy time per day comes off the day's capacity on the boards.
 */
import { cf, database, listWorkspaces } from './db';
import { expand, ianaOffset, parseIcs, wallToUtc, type Calendar, type Occurrence } from './ics';
import { addDays } from './format';

const KEY = 'calendar_url:';
/** Only meetings inside working hours eat into a day's capacity. Minutes from midnight, app time zone. */
export const WORK_START = 8 * 60;
export const WORK_END = 18 * 60;
/** How long a downloaded calendar is reused, in this isolate and in Cloudflare's cache. */
const TTL_S = 600;

export interface CalendarLink {
  workspace_id: string;
  url: string;
}
export interface CalendarEvent extends Occurrence {
  workspace_id: string;
}
export interface DayCalendar {
  events: CalendarEvent[];
  /** Minutes of busy time inside working hours, overlaps counted once (every calendar). */
  busy: number;
}
export interface CalendarRead {
  days: Map<string, DayCalendar>;
  /** Workspace ids whose calendar could not be read just now. */
  failed: string[];
}

// ---------------------------------------------------------------- settings

export async function calendarLinks(): Promise<CalendarLink[]> {
  const { results } = await (await database())
    .prepare('SELECT key, value FROM settings WHERE key LIKE ?1')
    .bind(`${KEY}%`)
    .all<{ key: string; value: string }>();
  return results.map((r) => ({ workspace_id: r.key.slice(KEY.length), url: r.value })).filter((x) => x.url);
}
export async function setCalendarLink(workspaceId: string, url: string | null): Promise<void> {
  const db = await database();
  if (!url) await db.prepare('DELETE FROM settings WHERE key = ?1').bind(KEY + workspaceId).run();
  else await db.prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2').bind(KEY + workspaceId, url).run();
  cache.clear();
}

/** An https URL for a pasted link (webcal:// becomes https://), or null if it isn't one. */
export function normalizeLink(raw: string): string | null {
  const s = raw.trim().replace(/^webcals?:\/\//i, 'https://');
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' && u.hostname.includes('.')) return u.toString();
    // Local test fixtures (Playwright serves one over plain http).
    if (process.env.NODE_ENV !== 'production' && u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)) return u.toString();
    return null;
  } catch {
    return null;
  }
}

/** "outlook.office365.com/…/calendar.ics": enough to recognize a link without showing its key. */
export function describeLink(url: string): string {
  try {
    const u = new URL(url);
    const file = u.pathname.split('/').filter(Boolean).pop() ?? '';
    return `${u.hostname}/…/${file}`;
  } catch {
    return 'calendar link';
  }
}

// ---------------------------------------------------------------- reading

const cache = new Map<string, { at: number; cal: Calendar }>();

/** Download and parse a calendar. Throws with a short reason when it can't. */
export async function fetchCalendar(url: string, fresh = false): Promise<Calendar> {
  const hit = cache.get(url);
  if (!fresh && hit && Date.now() - hit.at < TTL_S * 1000) return hit.cal;
  const init: RequestInit & { cf?: Record<string, unknown> } = {
    headers: { accept: 'text/calendar, */*' },
    signal: AbortSignal.timeout(8000),
    // On Workers: keep a copy in Cloudflare's cache so busy pages don't hit Outlook every time.
    cf: fresh ? { cacheTtl: 0 } : { cacheTtl: TTL_S, cacheEverything: true },
  };
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`The calendar link answered ${res.status}${res.status === 404 ? ' (unpublished or wrong link?)' : ''}`);
  const text = await res.text();
  if (!/BEGIN:VCALENDAR/i.test(text.slice(0, 2000))) throw new Error("The link doesn't return a calendar (ICS) file");
  const cal = parseIcs(text);
  cache.set(url, { at: Date.now(), cal });
  return cal;
}

/** Minutes of `[start, end)` (UTC ms) intervals, overlaps merged. */
function union(intervals: [number, number][]): number {
  const s = intervals.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let total = 0;
  let cur: [number, number] | null = null;
  for (const [a, b] of s) {
    if (!cur || a > cur[1]) { if (cur) total += cur[1] - cur[0]; cur = [a, b]; }
    else cur[1] = Math.max(cur[1], b);
  }
  if (cur) total += cur[1] - cur[0];
  return Math.round(total / 60_000);
}

/** Busy minutes inside working hours on a day, from its events. Free and "working elsewhere" don't count. */
export function busyMinutes(events: Occurrence[], day: string, tz: string): number {
  const off = (u: number) => ianaOffset(tz, u) ?? 0;
  const midnight = Date.parse(`${day}T00:00:00Z`);
  const from = wallToUtc(midnight + WORK_START * 60_000, off);
  const to = wallToUtc(midnight + WORK_END * 60_000, off);
  const spans: [number, number][] = [];
  for (const e of events) {
    if (e.busy === 'free' || e.busy === 'elsewhere') continue;
    if (e.allDay) {
      // A day off (or an all-day block marked busy) takes the whole working day.
      if ((e.busy === 'oof' || e.busy === 'busy') && e.startDay! <= day && e.endDay! > day) spans.push([from, to]);
      continue;
    }
    spans.push([Math.max(e.start, from), Math.min(e.end, to)]);
  }
  return union(spans);
}

/** Events and busy time for each day from `from` to `to` (inclusive), from every linked calendar. */
export async function readCalendars(from: string, to: string): Promise<CalendarRead> {
  const days = new Map<string, DayCalendar>();
  for (let d = from; d <= to; d = addDays(d, 1)) days.set(d, { events: [], busy: 0 });
  const links = await calendarLinks().catch(() => [] as CalendarLink[]);
  if (!links.length) return { days, failed: [] };
  const tz = (await cf()).TIMEZONE || 'UTC';
  const known = new Set((await listWorkspaces()).map((w) => w.id));
  const failed: string[] = [];
  const all: CalendarEvent[] = [];
  await Promise.all(links.filter((l) => known.has(l.workspace_id)).map(async (l) => {
    try {
      const cal = await fetchCalendar(l.url);
      for (const o of expand(cal, from, to, tz)) all.push({ ...o, workspace_id: l.workspace_id });
    } catch {
      failed.push(l.workspace_id);
    }
  }));
  all.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start);
  const off = (u: number) => ianaOffset(tz, u) ?? 0;
  for (const [day, slot] of days) {
    const start = wallToUtc(Date.parse(`${day}T00:00:00Z`), off);
    const end = wallToUtc(Date.parse(`${day}T00:00:00Z`) + 86_400_000, off);
    slot.events = all.filter((e) => (e.allDay ? e.startDay! <= day && e.endDay! > day : e.start < end && e.end > start));
    slot.busy = busyMinutes(slot.events, day, tz);
  }
  return { days, failed };
}

/** "09:15–09:30", in the app's time zone; all-day events say so. */
export function eventTime(e: Occurrence, tz: string): string {
  if (e.allDay) return 'All day';
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${f.format(e.start)}–${f.format(e.end)}`;
}
