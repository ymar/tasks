/** Pure week helpers. A week runs Monday to Sunday; dates are YYYY-MM-DD (UTC math). */
import { addDays } from './format';

const dow = (iso: string) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0

/** The Monday of the week `iso` falls in. */
export const mondayOf = (iso: string): string => addDays(iso, -dow(iso));

/** The columns of the week board: five weekdays, then the weekend as one column. */
export interface WeekColumn {
  key: string;
  label: string;
  /** Dates (inclusive) this column holds. */
  from: string;
  to: string;
  weekday: boolean;
}
export function weekColumns(monday: string): WeekColumn[] {
  const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const cols: WeekColumn[] = names.map((label, i) => {
    const d = addDays(monday, i);
    return { key: d, label, from: d, to: d, weekday: true };
  });
  cols.push({ key: addDays(monday, 5), label: 'Weekend', from: addDays(monday, 5), to: addDays(monday, 6), weekday: false });
  return cols;
}

/** "1 – 7 Dec 2026", or across months "29 Dec – 4 Jan 2027". */
export function weekRange(monday: string): string {
  const sun = addDays(monday, 6);
  const f = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
  const sameMonth = monday.slice(0, 7) === sun.slice(0, 7);
  return `${f(monday, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${f(sun, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

/** The ISO week number (1–53) of a date. */
export function isoWeek(iso: string): number {
  const thu = addDays(mondayOf(iso), 3);
  const jan1 = `${thu.slice(0, 4)}-01-01`;
  const days = (Date.parse(`${thu}T00:00:00Z`) - Date.parse(`${jan1}T00:00:00Z`)) / 86_400_000;
  return Math.floor(days / 7) + 1;
}

/** The calendar date (YYYY-MM-DD) of an ISO timestamp in a time zone. */
export function localDate(timestamp: string, timeZone: string | undefined): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || 'UTC' }).format(new Date(timestamp));
  } catch {
    return timestamp.slice(0, 10);
  }
}

/**
 * Where "wrap up the day" sends what is left: the next weekday. Friday, Saturday and Sunday
 * all go to Monday, so nothing lands on the weekend by itself.
 */
export function nextWorkday(iso: string): string {
  let n = addDays(iso, 1);
  while (dow(n) > 4) n = addDays(n, 1);
  return n;
}
