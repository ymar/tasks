/**
 * Pure period helpers. A period key names a year ('2027'), a quarter ('2027-Q1') or a month
 * ('2027-03'), and its form decides the level of a goal planned for it.
 */
export type Level = 'year' | 'quarter' | 'month';
export const LEVELS: Level[] = ['year', 'quarter', 'month'];
export const LEVEL_NAMES: Record<Level, string> = { year: 'Yearly goal', quarter: 'Quarterly goal', month: 'Milestone' };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function levelOf(key: string): Level | null {
  if (/^\d{4}$/.test(key)) return 'year';
  if (/^\d{4}-Q[1-4]$/.test(key)) return 'quarter';
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) return 'month';
  return null;
}
export const isPeriod = (key: string) => levelOf(key) !== null;

export const yearOf = (key: string) => key.slice(0, 4);

/** The quarter a month key falls in: '2027-05' -> '2027-Q2'. */
export const quarterOfMonth = (month: string) => `${yearOf(month)}-Q${Math.ceil(Number(month.slice(5, 7)) / 3)}`;

/** The year, quarter and month a day (YYYY-MM-DD) falls in. */
export function periodsOfDay(iso: string): Record<Level, string> {
  const month = iso.slice(0, 7);
  return { year: yearOf(iso), quarter: quarterOfMonth(month), month };
}

/** One level down: a year's four quarters, a quarter's three months. */
export function childPeriods(key: string): string[] {
  const level = levelOf(key);
  const y = yearOf(key);
  if (level === 'year') return [1, 2, 3, 4].map((q) => `${y}-Q${q}`);
  if (level === 'quarter') {
    const q = Number(key.slice(6));
    return [1, 2, 3].map((i) => `${y}-${String((q - 1) * 3 + i).padStart(2, '0')}`);
  }
  return [];
}

/** The period one level up, or null for a year. */
export function parentPeriod(key: string): string | null {
  const level = levelOf(key);
  if (level === 'quarter') return yearOf(key);
  if (level === 'month') return quarterOfMonth(key);
  return null;
}

/** Does `outer` contain `inner` (or equal it)? */
export function contains(outer: string, inner: string): boolean {
  for (let k: string | null = inner; k; k = parentPeriod(k)) if (k === outer) return true;
  return false;
}

/** Every period of a year, in order: the year, its quarters, then each quarter's months. */
export function periodsOfYear(year: string): string[] {
  return [year, ...childPeriods(year).flatMap((q) => [q, ...childPeriods(q)])];
}

/** '2027' -> '2027', '2027-Q1' -> 'Q1 2027', '2027-03' -> 'March 2027'. */
export function periodLabel(key: string, withYear = true): string {
  const level = levelOf(key);
  const y = withYear ? ` ${yearOf(key)}` : '';
  if (level === 'quarter') return `${key.slice(5)}${y}`;
  if (level === 'month') return `${MONTHS[Number(key.slice(5, 7)) - 1]}${y}`;
  return key;
}

/** The year the goals pages open on: this year, or next year once December starts (planning season). */
export function planningYear(today: string): string {
  const y = Number(yearOf(today));
  return String(today.slice(5, 7) === '12' ? y + 1 : y);
}

/** The first and last day of a period, or null for something that isn't one. */
export function periodRange(key: string): { from: string; to: string } | null {
  const level = levelOf(key);
  if (!level) return null;
  const y = Number(yearOf(key));
  const first = level === 'year' ? 1 : level === 'quarter' ? (Number(key.slice(6)) - 1) * 3 + 1 : Number(key.slice(5, 7));
  const months = level === 'year' ? 12 : level === 'quarter' ? 3 : 1;
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { from: iso(new Date(Date.UTC(y, first - 1, 1))), to: iso(new Date(Date.UTC(y, first - 1 + months, 0))) };
}

/** The period of the same length `n` further on: '2027-Q4' + 1 -> '2028-Q1'. */
export function shiftPeriod(key: string, n: number): string {
  const level = levelOf(key);
  const y = Number(yearOf(key));
  if (level === 'quarter') {
    const i = y * 4 + Number(key.slice(6)) - 1 + n;
    return `${Math.floor(i / 4)}-Q${(i % 4) + 1}`;
  }
  if (level === 'month') {
    const i = y * 12 + Number(key.slice(5, 7)) - 1 + n;
    return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
  }
  return String(y + n);
}

/** The share of a period that has passed by the end of `today`, 0 to 1. */
export function elapsed(key: string, today: string): number {
  const r = periodRange(key);
  if (!r || today < r.from) return 0;
  const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000 + 1;
  return Math.min(1, days(r.from, today) / days(r.from, r.to));
}

/** The Mondays of the weeks that count for a period: each week belongs to the period it starts in. */
export function mondaysIn(key: string): string[] {
  const r = periodRange(key);
  const out: string[] = [];
  if (!r) return out;
  const d = new Date(`${r.from}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7));
  for (; d.toISOString().slice(0, 10) <= r.to; d.setUTCDate(d.getUTCDate() + 7)) out.push(d.toISOString().slice(0, 10));
  return out;
}
