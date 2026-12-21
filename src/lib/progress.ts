/**
 * Pure helpers for measurable goals: reading and showing numbers, how far a goal is, whether it
 * keeps pace with its quarter, and the score it would get.
 */
import { addDays } from './format';
import { elapsed, periodRange } from './period';

export interface Metric {
  metric_unit: string;
  metric_start: number | null;
  metric_target: number | null;
  /** The latest check-in, or null when there is none yet. */
  metric_current: number | null;
}
export interface Measured extends Metric {
  period: string;
  done_at: string | null;
}
export interface Checkin {
  id: string;
  goal_id: string;
  day: string;
  value: number;
  note: string;
}

/**
 * "1.500,50", "1,500.50", "€ 12 000", "0,7" -> a number, or null. A lone separator before exactly
 * three digits is a thousands separator ("1.500" is 1500), unless the number starts with 0.
 */
export function parseNumber(raw: string): number | null {
  let s = raw.replace(/[\s€$£%]/g, '');
  if (!/^[+-]?\d[\d.,]*$/.test(s)) return null;
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  if (last >= 0) {
    const sep = s[last];
    const both = s.includes('.') && s.includes(',');
    const grouped = new RegExp(`^[+-]?[1-9]\\d{0,2}(\\${sep}\\d{3})+$`).test(s);
    if (!both && grouped) s = s.replaceAll(sep, '');
    else {
      const whole = s.slice(0, last);
      if (whole.includes(sep)) return null;
      s = `${whole.replace(/[.,]/g, '')}.${s.slice(last + 1)}`;
    }
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const formatNumber = (n: number) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }).format(n);

/** 1500, "€" -> "€1,500"; 40, "%" -> "40%"; 3, "clients" -> "3 clients". */
export function formatValue(n: number, unit: string): string {
  const v = formatNumber(n);
  if (/^[€$£]$/.test(unit)) return n < 0 ? `-${unit}${v.slice(1)}` : `${unit}${v}`;
  if (unit === '%') return `${v}%`;
  return unit ? `${v} ${unit}` : v;
}

export const startOf = (g: Metric) => g.metric_start ?? 0;
export const currentOf = (g: Metric) => g.metric_current ?? startOf(g);

/** How far from start to target, 0 to 1. Works downwards too (90 kg to 80 kg). Null without a target. */
export function progressOf(g: Metric, value = currentOf(g)): number | null {
  if (g.metric_target === null) return null;
  const span = g.metric_target - startOf(g);
  if (span === 0) return 1;
  return Math.min(1, Math.max(0, (value - startOf(g)) / span));
}

export const isReached = (g: Measured) => (g.metric_target === null ? !!g.done_at : progressOf(g) === 1);

/** Behind means more than this share of the period behind an even pace: about two weeks of a quarter. */
const SLACK = 0.15;
export type Pace = 'reached' | 'on track' | 'behind' | 'not reached';
/** Null when there's nothing to say: no target, or the period hasn't started. */
export function paceOf(g: Measured, today: string): Pace | null {
  if (isReached(g)) return 'reached';
  const p = progressOf(g);
  const range = periodRange(g.period);
  if (p === null || !range || today < range.from) return null;
  if (today > range.to) return 'not reached';
  return p + SLACK < elapsed(g.period, today) ? 'behind' : 'on track';
}

/** The score the numbers suggest: progress to two decimals, or 1 / 0 for done / not done. */
export function suggestScore(g: Measured): number {
  const p = progressOf(g);
  return p === null ? (g.done_at ? 1 : 0) : Math.round(p * 100) / 100;
}

/** A yearly goal's score: the average of its scored quarterly goals. Null when none is scored yet. */
export function averageScore(goals: { score: number | null }[]): number | null {
  const scores = goals.flatMap((g) => (g.score === null ? [] : [g.score]));
  return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
}
export const formatScore = (n: number) => (Math.round(n * 100) / 100).toFixed(2).replace(/0$/, '');

/** Where a goal stood at the end of a day. `checkins` run oldest to newest. */
export function valueOn(g: Metric & { id: string }, checkins: Checkin[], day: string): number {
  return checkins.filter((c) => c.goal_id === g.id && c.day <= day).at(-1)?.value ?? startOf(g);
}

/** A running goal with a target that nobody updated in two weeks. */
export function needsCheckin(g: Measured & { closed_at: string | null; last_checkin: string | null }, today: string): boolean {
  const range = periodRange(g.period);
  if (g.metric_target === null || g.closed_at || !range || today < range.from || today > range.to || isReached(g)) return false;
  const since = g.last_checkin && g.last_checkin > range.from ? g.last_checkin : range.from;
  return since <= addDays(today, -14);
}
