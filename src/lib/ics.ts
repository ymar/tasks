/**
 * A small iCalendar (RFC 5545) reader for published calendars, Outlook's first of all: VEVENTs with
 * time zones (IANA names or VTIMEZONE blocks such as Outlook's "W. Europe Standard Time"), recurring
 * events (RRULE, RDATE, EXDATE) and moved or cancelled occurrences (RECURRENCE-ID).
 * Pure: no I/O. `parseIcs` once per download, then `expand` for any window of days.
 */

/** A wall-clock moment, kept as if it were UTC so the arithmetic stays simple. */
type Wall = number;

interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}
interface Component {
  type: string;
  props: Prop[];
  children: Component[];
}

/** When an event takes your time, the way Outlook says it. */
export type BusyStatus = 'busy' | 'tentative' | 'oof' | 'free' | 'elsewhere';

/** A moment as written in the file: a date, a UTC time, or a wall time in a zone (floating = null). */
type Stamp = { kind: 'date'; wall: Wall } | { kind: 'utc'; utc: number } | { kind: 'local'; wall: Wall; tzid: string | null };

interface RawEvent {
  uid: string;
  title: string;
  location: string;
  start: Stamp;
  /** Length in wall-clock ms (whole days for all-day events). */
  duration: number;
  busy: BusyStatus;
  cancelled: boolean;
  rrule: string | null;
  rdates: Stamp[];
  exdates: Stamp[];
  recurrenceId: Stamp | null;
}

/** The parsed file: its events and the zones it defines. */
export interface Calendar {
  events: RawEvent[];
  zones: Map<string, ZoneRule[]>;
}

/** One occurrence in a window. All-day events carry days (end exclusive), others UTC ms. */
export interface Occurrence {
  uid: string;
  title: string;
  location: string;
  busy: BusyStatus;
  allDay: boolean;
  /** UTC ms. For all-day events: midnight UTC of the first day. */
  start: number;
  end: number;
  /** All-day events only: first day and the day after the last (YYYY-MM-DD). */
  startDay?: string;
  endDay?: string;
}

const DAY = 86_400_000;

// ---------------------------------------------------------------- parsing

function unescape(v: string): string {
  return v.replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));
}

function parseLine(line: string): Prop | null {
  // NAME;PARAM=a;PARAM="b:c":value. The first colon outside quotes ends the name and parameters.
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    else if (c === ':' && !quoted) { colon = i; break; }
  }
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const parts: string[] = [];
  let cur = '';
  quoted = false;
  for (const c of head) {
    if (c === '"') { quoted = !quoted; continue; }
    if (c === ';' && !quoted) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  parts.push(cur);
  const params: Record<string, string> = {};
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1);
  }
  return { name: parts[0].toUpperCase(), params, value: line.slice(colon + 1) };
}

function tree(text: string): Component {
  const root: Component = { type: 'ROOT', props: [], children: [] };
  const stack = [root];
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (!line) continue;
    const p = parseLine(line);
    if (!p) continue;
    const top = stack[stack.length - 1];
    if (p.name === 'BEGIN') {
      const c: Component = { type: p.value.trim().toUpperCase(), props: [], children: [] };
      top.children.push(c);
      stack.push(c);
    } else if (p.name === 'END') {
      if (stack.length > 1) stack.pop();
    } else top.props.push(p);
  }
  return root;
}

const prop = (c: Component, name: string) => c.props.find((p) => p.name === name);

/** "20261209", "20261209T100000" or "20261209T100000Z". */
function wallOf(v: string): { wall: Wall; date: boolean; utc: boolean } | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v.trim());
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  return { wall, date: m[4] === undefined, utc: !!m[7] };
}

function stamps(p: Prop | undefined): Stamp[] {
  if (!p) return [];
  const out: Stamp[] = [];
  for (const v of p.value.split(',')) {
    const w = wallOf(v);
    if (!w) continue;
    if (w.date || p.params.VALUE === 'DATE') out.push({ kind: 'date', wall: w.wall });
    else if (w.utc) out.push({ kind: 'utc', utc: w.wall });
    else out.push({ kind: 'local', wall: w.wall, tzid: p.params.TZID ?? null });
  }
  return out;
}

/** "PT1H30M", "P1D", "-PT15M". */
function durationMs(v: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return null;
  const ms = (+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * DAY + (+(m[4] ?? 0) * 3600 + +(m[5] ?? 0) * 60 + +(m[6] ?? 0)) * 1000;
  return m[1] === '-' ? -ms : ms;
}

function busyOf(c: Component): BusyStatus {
  const ms = prop(c, 'X-MICROSOFT-CDO-BUSYSTATUS')?.value.trim().toUpperCase();
  if (ms === 'FREE') return 'free';
  if (ms === 'TENTATIVE') return 'tentative';
  if (ms === 'OOF') return 'oof';
  if (ms === 'WORKINGELSEWHERE') return 'elsewhere';
  if (ms === 'BUSY') return 'busy';
  if (prop(c, 'TRANSP')?.value.trim().toUpperCase() === 'TRANSPARENT') return 'free';
  if (prop(c, 'STATUS')?.value.trim().toUpperCase() === 'TENTATIVE') return 'tentative';
  return 'busy';
}

export function parseIcs(text: string): Calendar {
  const root = tree(text);
  const cals = root.children.filter((c) => c.type === 'VCALENDAR');
  const events: RawEvent[] = [];
  const zones = new Map<string, ZoneRule[]>();
  for (const cal of cals.length ? cals : [root]) {
    for (const c of cal.children) {
      if (c.type === 'VTIMEZONE') {
        const id = prop(c, 'TZID')?.value;
        if (id) zones.set(id, zoneRules(c));
        continue;
      }
      if (c.type !== 'VEVENT') continue;
      const [start] = stamps(prop(c, 'DTSTART'));
      if (!start) continue;
      const [end] = stamps(prop(c, 'DTEND'));
      const dur = prop(c, 'DURATION');
      let duration = start.kind === 'date' ? DAY : 0;
      if (end) duration = wallMs(end, zones) - wallMs(start, zones);
      else if (dur) duration = durationMs(dur.value) ?? duration;
      events.push({
        uid: prop(c, 'UID')?.value ?? '',
        title: unescape(prop(c, 'SUMMARY')?.value ?? '').trim() || 'Busy',
        location: unescape(prop(c, 'LOCATION')?.value ?? '').trim(),
        start,
        duration: Math.max(0, duration),
        busy: busyOf(c),
        cancelled: prop(c, 'STATUS')?.value.trim().toUpperCase() === 'CANCELLED',
        rrule: prop(c, 'RRULE')?.value ?? null,
        rdates: c.props.filter((p) => p.name === 'RDATE').flatMap((p) => stamps(p)),
        exdates: c.props.filter((p) => p.name === 'EXDATE').flatMap((p) => stamps(p)),
        recurrenceId: stamps(prop(c, 'RECURRENCE-ID'))[0] ?? null,
      });
    }
  }
  return { events, zones };
}

// Used only to measure DTEND - DTSTART: a duration in wall time, whatever the zones.
function wallMs(s: Stamp, _zones: Map<string, ZoneRule[]>): number {
  return s.kind === 'utc' ? s.utc : s.wall;
}

// ---------------------------------------------------------------- time zones

/** One STANDARD or DAYLIGHT block: from `start` on (and yearly by `rule`), the offset is `to`. */
interface ZoneRule {
  start: Wall;
  from: number; // minutes
  to: number;
  month?: number; // 1-12
  /** e.g. -1SU = last Sunday, 2SU = second Sunday. */
  nth?: number;
  weekday?: number; // 0 = Sunday
  monthDay?: number;
}

const offsetMin = (v: string | undefined) => {
  const m = /^([+-])(\d{2})(\d{2})/.exec(v?.trim() ?? '');
  return m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) : 0;
};
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function zoneRules(c: Component): ZoneRule[] {
  return c.children.filter((x) => x.type === 'STANDARD' || x.type === 'DAYLIGHT').map((x) => {
    const start = wallOf(prop(x, 'DTSTART')?.value ?? '')?.wall ?? 0;
    const r: ZoneRule = { start, from: offsetMin(prop(x, 'TZOFFSETFROM')?.value), to: offsetMin(prop(x, 'TZOFFSETTO')?.value) };
    const rr = rruleParts(prop(x, 'RRULE')?.value ?? '');
    if (rr.FREQ === 'YEARLY') {
      r.month = Number(rr.BYMONTH) || new Date(start).getUTCMonth() + 1;
      const d = /^([+-]?\d+)?([A-Z]{2})$/.exec(rr.BYDAY ?? '');
      if (d) { r.nth = d[1] ? Number(d[1]) : 1; r.weekday = WEEKDAYS.indexOf(d[2]); }
      else r.monthDay = Number(rr.BYMONTHDAY) || new Date(start).getUTCDate();
    }
    return r;
  });
}

/** When a rule takes effect in a given year, in UTC ms, or null if it doesn't that year. */
function onset(r: ZoneRule, year: number): number | null {
  const sy = new Date(r.start).getUTCFullYear();
  if (r.month === undefined) return year === sy ? r.start - r.from * 60_000 : null;
  if (year < sy) return null;
  const s = new Date(r.start);
  const tod = s.getUTCHours() * 3600_000 + s.getUTCMinutes() * 60_000;
  let day: number;
  if (r.weekday !== undefined && r.nth !== undefined) day = nthWeekday(year, r.month, r.weekday, r.nth) ?? 0;
  else day = Math.min(r.monthDay ?? 1, daysIn(year, r.month));
  if (!day) return null;
  return Date.UTC(year, r.month - 1, day) + tod - r.from * 60_000;
}

/** Offset in minutes of a VTIMEZONE at a UTC moment. */
function zoneOffset(rules: ZoneRule[], utc: number): number {
  const y = new Date(utc).getUTCFullYear();
  let best: { at: number; to: number } | null = null;
  for (const r of rules) {
    for (const yy of [y - 1, y]) {
      const at = onset(r, yy);
      if (at !== null && at <= utc && (!best || at > best.at)) best = { at, to: r.to };
    }
  }
  if (best) return best.to;
  // Before every rule: the earliest rule's "from" offset.
  const first = [...rules].sort((a, b) => a.start - b.start)[0];
  return first ? first.from : 0;
}

// Outlook writes Windows zone names. They come with a VTIMEZONE, but just in case it is missing.
const WINDOWS: Record<string, string> = {
  'W. Europe Standard Time': 'Europe/Amsterdam',
  'Romance Standard Time': 'Europe/Paris',
  'Central Europe Standard Time': 'Europe/Budapest',
  'Central European Standard Time': 'Europe/Warsaw',
  'GMT Standard Time': 'Europe/London',
  'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'E. Europe Standard Time': 'Europe/Chisinau',
  'FLE Standard Time': 'Europe/Helsinki',
  'Eastern Standard Time': 'America/New_York',
  'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver',
  'Pacific Standard Time': 'America/Los_Angeles',
  'India Standard Time': 'Asia/Kolkata',
  'China Standard Time': 'Asia/Shanghai',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'AUS Eastern Standard Time': 'Australia/Sydney',
  UTC: 'UTC',
  'Coordinated Universal Time': 'UTC',
};

const formatters = new Map<string, Intl.DateTimeFormat | null>();
function formatter(tz: string): Intl.DateTimeFormat | null {
  if (!formatters.has(tz)) {
    try {
      formatters.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
    } catch {
      formatters.set(tz, null);
    }
  }
  return formatters.get(tz)!;
}

/** Offset in minutes of an IANA zone at a UTC moment, or null if the name isn't one. */
export function ianaOffset(tz: string, utc: number): number | null {
  const f = formatter(tz);
  if (!f) return null;
  const p = Object.fromEntries(f.formatToParts(new Date(utc)).map((x) => [x.type, x.value]));
  const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((wall - Math.floor(utc / 1000) * 1000) / 60_000);
}

/** A function from UTC ms to the zone's offset in minutes. */
type Offset = (utc: number) => number;
function zone(tzid: string | null, cal: Calendar, fallback: string): Offset {
  const tz = tzid?.replace(/^\//, '') ?? null;
  if (tz && formatter(tz)) return (u) => ianaOffset(tz, u)!;
  const rules = tz ? cal.zones.get(tzid!) : undefined;
  if (rules?.length) return (u) => zoneOffset(rules, u);
  const mapped = tz ? WINDOWS[tz] : undefined;
  const name = mapped ?? fallback;
  return (u) => ianaOffset(name, u) ?? 0;
}

/** Wall time in a zone to UTC ms. Times that don't exist (spring forward) land an hour later. */
export function wallToUtc(wall: Wall, off: Offset): number {
  let utc = wall - off(wall) * 60_000;
  utc = wall - off(utc) * 60_000;
  return utc;
}

// ---------------------------------------------------------------- recurrence

function rruleParts(v: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const kv of v.split(';')) {
    const eq = kv.indexOf('=');
    if (eq > 0) out[kv.slice(0, eq).trim().toUpperCase()] = kv.slice(eq + 1).trim().toUpperCase();
  }
  return out;
}

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1-12

/** Day of month of the nth (negative = from the end) weekday in a month, or null. */
function nthWeekday(y: number, m: number, wd: number, n: number): number | null {
  const all = weekdaysIn(y, m, wd);
  const d = n > 0 ? all[n - 1] : all[all.length + n];
  return d ?? null;
}
function weekdaysIn(y: number, m: number, wd: number): number[] {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const out: number[] = [];
  for (let d = 1 + ((wd - first + 7) % 7); d <= daysIn(y, m); d += 7) out.push(d);
  return out;
}

interface ByDay { wd: number; n: number | null }

/** Days (day-of-month numbers) of one month that match BYDAY / BYMONTHDAY, sorted. */
function monthDays(y: number, m: number, byDay: ByDay[], byMonthDay: number[], fallbackDay: number): number[] {
  const len = daysIn(y, m);
  let days: number[];
  const fromMonthDay = byMonthDay.map((d) => (d < 0 ? len + d + 1 : d)).filter((d) => d >= 1 && d <= len);
  if (byDay.length) {
    const set = new Set<number>();
    for (const b of byDay) {
      if (b.n === null) weekdaysIn(y, m, b.wd).forEach((d) => set.add(d));
      else { const d = nthWeekday(y, m, b.wd, b.n); if (d) set.add(d); }
    }
    days = [...set];
    if (byMonthDay.length) days = days.filter((d) => fromMonthDay.includes(d));
  } else if (byMonthDay.length) days = fromMonthDay;
  else days = fallbackDay <= len ? [fallbackDay] : [];
  return days.sort((a, b) => a - b);
}

function setPos<T>(list: T[], pos: number[]): T[] {
  if (!pos.length) return list;
  const out: T[] = [];
  for (const p of pos) {
    const x = p > 0 ? list[p - 1] : list[list.length + p];
    if (x !== undefined && !out.includes(x)) out.push(x);
  }
  return out;
}

/**
 * Wall-time starts of a recurring event up to `until` (wall). Follows COUNT from the first
 * occurrence, so it walks from DTSTART; `limit` guards against runaway rules.
 */
function recur(startWall: Wall, rule: string, untilWall: Wall, toUtc: (w: Wall) => number): Wall[] {
  const r = rruleParts(rule);
  const freq = r.FREQ;
  const interval = Math.max(1, Number(r.INTERVAL) || 1);
  const count = r.COUNT ? Number(r.COUNT) : Infinity;
  let until = Infinity;
  let untilIsUtc = false;
  if (r.UNTIL) {
    const u = wallOf(r.UNTIL);
    if (u) { untilIsUtc = u.utc; until = u.date ? u.wall + DAY - 1 : u.wall; }
  }
  const byDay: ByDay[] = (r.BYDAY ?? '').split(',').filter(Boolean).flatMap((s) => {
    const m = /^([+-]?\d+)?([A-Z]{2})$/.exec(s);
    return m && WEEKDAYS.includes(m[2]) ? [{ wd: WEEKDAYS.indexOf(m[2]), n: m[1] ? Number(m[1]) : null }] : [];
  });
  const byMonthDay = (r.BYMONTHDAY ?? '').split(',').filter(Boolean).map(Number).filter((n) => n && Number.isFinite(n));
  const byMonth = (r.BYMONTH ?? '').split(',').filter(Boolean).map(Number).filter((n) => n >= 1 && n <= 12);
  const bySetPos = (r.BYSETPOS ?? '').split(',').filter(Boolean).map(Number).filter(Boolean);
  const wkst = WEEKDAYS.indexOf(r.WKST ?? 'MO');

  const s = new Date(startWall);
  const sy = s.getUTCFullYear();
  const sm = s.getUTCMonth() + 1;
  const sd = s.getUTCDate();
  const tod = startWall - Date.UTC(sy, sm - 1, sd);
  const startDay = Date.UTC(sy, sm - 1, sd);

  const out: Wall[] = [];
  let n = 0;
  const past = (w: Wall) => (untilIsUtc ? toUtc(w) : w) > until;
  // Returns false once the series has ended or passed the window.
  const emit = (days: number[]): boolean => {
    for (const d of days.sort((a, b) => a - b)) {
      const w = d + tod;
      if (w < startWall) continue;
      if (past(w) || n >= count || w > untilWall) return false;
      n++;
      out.push(w);
    }
    return true;
  };

  const okMonth = (t: number) => !byMonth.length || byMonth.includes(new Date(t).getUTCMonth() + 1);
  const LIMIT = 50_000;
  for (let k = 0; k < LIMIT; k++) {
    let days: number[] = [];
    if (freq === 'DAILY') {
      const d = startDay + k * interval * DAY;
      const dt = new Date(d);
      const ok = okMonth(d) && (!byMonthDay.length || byMonthDay.includes(dt.getUTCDate())) && (!byDay.length || byDay.some((b) => b.wd === dt.getUTCDay()));
      days = ok ? [d] : [];
      if (d > untilWall) break;
    } else if (freq === 'WEEKLY') {
      const weekStart = startDay - (((s.getUTCDay() - wkst + 7) % 7) * DAY) + k * interval * 7 * DAY;
      const wds = byDay.length ? byDay.map((b) => b.wd) : [s.getUTCDay()];
      days = wds.map((wd) => weekStart + ((wd - wkst + 7) % 7) * DAY).filter(okMonth);
      days = setPos(days.sort((a, b) => a - b), bySetPos);
      if (weekStart > untilWall) break;
    } else if (freq === 'MONTHLY') {
      const mi = sm - 1 + k * interval;
      const y = sy + Math.floor(mi / 12);
      const m = (mi % 12) + 1;
      if (Date.UTC(y, m - 1, 1) > untilWall) break;
      if (byMonth.length && !byMonth.includes(m)) continue;
      days = setPos(monthDays(y, m, byDay, byMonthDay, sd), bySetPos).map((d) => Date.UTC(y, m - 1, d));
    } else if (freq === 'YEARLY') {
      const y = sy + k * interval;
      if (Date.UTC(y, 0, 1) > untilWall) break;
      const months = byMonth.length ? byMonth : [sm];
      for (const m of months) days.push(...monthDays(y, m, byDay, byMonthDay, sd).map((d) => Date.UTC(y, m - 1, d)));
      days = setPos(days.sort((a, b) => a - b), bySetPos);
    } else {
      // Unsupported (HOURLY and finer): just the first occurrence.
      emit([startDay]);
      break;
    }
    if (!emit(days)) break;
  }
  return out;
}

// ---------------------------------------------------------------- expansion

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Every occurrence that overlaps the days `from`..`to` (inclusive, YYYY-MM-DD, in `tz`), sorted by start.
 * Cancelled ones are left out; free ones stay in, marked free.
 */
export function expand(cal: Calendar, from: string, to: string, tz: string): Occurrence[] {
  const appZone: Offset = (u) => ianaOffset(tz, u) ?? 0;
  const winStart = wallToUtc(Date.parse(`${from}T00:00:00Z`), appZone);
  const winEnd = wallToUtc(Date.parse(`${to}T00:00:00Z`) + DAY, appZone);
  // Generous in wall time: zones differ from the app's by at most a day.
  const wallLimit = Date.parse(`${to}T00:00:00Z`) + 2 * DAY;

  const offsets = new Map<string, Offset>();
  const zoneOf = (tzid: string | null) => {
    const key = tzid ?? '';
    if (!offsets.has(key)) offsets.set(key, tzid ? zone(tzid, cal, tz) : appZone);
    return offsets.get(key)!;
  };
  /** The instant a stamp names, for matching EXDATE and RECURRENCE-ID. */
  const instant = (st: Stamp) => (st.kind === 'utc' ? st.utc : st.kind === 'date' ? st.wall : wallToUtc(st.wall, zoneOf(st.tzid)));

  // Moved or cancelled occurrences, by series and original start.
  const overrides = new Map<string, Set<number>>();
  for (const e of cal.events) {
    if (!e.recurrenceId) continue;
    if (!overrides.has(e.uid)) overrides.set(e.uid, new Set());
    overrides.get(e.uid)!.add(instant(e.recurrenceId));
  }

  const out: Occurrence[] = [];
  const push = (e: RawEvent, startStamp: Stamp) => {
    if (startStamp.kind === 'date') {
      const days = Math.max(1, Math.round(e.duration / DAY));
      const startDay = iso(startStamp.wall);
      const endDay = iso(startStamp.wall + days * DAY);
      if (endDay <= from || startDay > to) return;
      out.push({ uid: e.uid, title: e.title, location: e.location, busy: e.busy, allDay: true, start: startStamp.wall, end: startStamp.wall + days * DAY, startDay, endDay });
      return;
    }
    let start: number;
    let end: number;
    if (startStamp.kind === 'utc') { start = startStamp.utc; end = start + e.duration; }
    else {
      const off = zoneOf(startStamp.tzid);
      start = wallToUtc(startStamp.wall, off);
      end = wallToUtc(startStamp.wall + e.duration, off);
    }
    if (end <= winStart || start >= winEnd) return;
    if (end === start && (start < winStart || start >= winEnd)) return;
    out.push({ uid: e.uid, title: e.title, location: e.location, busy: e.busy, allDay: false, start, end });
  };

  for (const e of cal.events) {
    if (e.cancelled) continue;
    if (e.recurrenceId || (!e.rrule && !e.rdates.length)) { push(e, e.start); continue; }

    const skip = new Set([...e.exdates.map(instant), ...(overrides.get(e.uid) ?? [])]);
    const starts: Stamp[] = [];
    if (e.rrule) {
      const base = e.start.kind === 'utc' ? e.start.utc : e.start.wall;
      const toUtc = (w: Wall) => (e.start.kind === 'local' ? wallToUtc(w, zoneOf(e.start.tzid)) : w);
      for (const w of recur(base, e.rrule, wallLimit, toUtc)) {
        starts.push(e.start.kind === 'utc' ? { kind: 'utc', utc: w } : e.start.kind === 'date' ? { kind: 'date', wall: w } : { kind: 'local', wall: w, tzid: e.start.tzid });
      }
    } else starts.push(e.start);
    starts.push(...e.rdates);
    const seen = new Set<number>();
    for (const st of starts) {
      const at = instant(st);
      if (skip.has(at) || seen.has(at)) continue;
      seen.add(at);
      push(e, st);
    }
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}
