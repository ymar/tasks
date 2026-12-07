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
