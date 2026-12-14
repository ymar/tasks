/**
 * Sorting, filtering and the layout of a type's page (like Capacities' collection views).
 * A view lives in the URL (?q=&sort=&dir=&view=&f=...) and is saved per type, so a type
 * opens the way it was left. Pure functions: no database.
 */
import type { PropertyKind } from './object-logic';

export type Layout = 'table' | 'list' | 'gallery';
export type FilterOp = 'has' | 'is' | 'not' | 'gte' | 'lte' | 'empty' | 'set' | 'on' | 'off';
export interface Filter { p: string; op: FilterOp; v: string }
export interface View { q: string; sort: string; dir: 'asc' | 'desc'; layout: Layout; filters: Filter[] }

/** Fields every object has, next to its properties. */
export const BUILTIN: { id: string; name: string; kind: PropertyKind }[] = [
  { id: 'title', name: 'Name', kind: 'text' },
  { id: 'created', name: 'Created', kind: 'date' },
  { id: 'updated', name: 'Modified', kind: 'date' },
];

export const DEFAULT_VIEW: View = { q: '', sort: 'updated', dir: 'desc', layout: 'table', filters: [] };

const OPS: FilterOp[] = ['has', 'is', 'not', 'gte', 'lte', 'empty', 'set', 'on', 'off'];
const NO_VALUE: FilterOp[] = ['empty', 'set', 'on', 'off'];

/** The operators that make sense for a kind, with their labels. */
export function opsFor(kind: PropertyKind): { op: FilterOp; label: string }[] {
  const empty = [{ op: 'empty' as const, label: 'is empty' }, { op: 'set' as const, label: 'is not empty' }];
  switch (kind) {
    case 'checkbox': return [{ op: 'on', label: 'is checked' }, { op: 'off', label: 'is not checked' }];
    case 'number': return [{ op: 'is', label: '=' }, { op: 'gte', label: '≥' }, { op: 'lte', label: '≤' }, ...empty];
    case 'date': return [{ op: 'is', label: 'is on' }, { op: 'gte', label: 'is on or after' }, { op: 'lte', label: 'is on or before' }, ...empty];
    case 'select': return [{ op: 'is', label: 'is' }, { op: 'not', label: 'is not' }, ...empty];
    case 'object': return [{ op: 'is', label: 'is' }, { op: 'not', label: 'is not' }, { op: 'has', label: 'contains' }, ...empty];
    default: return [{ op: 'has', label: 'contains' }, { op: 'is', label: 'is' }, { op: 'not', label: 'is not' }, ...empty];
  }
}
export const needsValue = (op: FilterOp) => !NO_VALUE.includes(op);

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
const many = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

/** True when the URL says nothing about the view, so the saved one applies. */
export const viewInParams = (sp: Params) => ['q', 'sort', 'dir', 'view', 'f'].some((k) => sp[k] !== undefined);

/** A saved query string as search params (repeated keys become arrays). */
export function paramsFromQuery(q: string): Params {
  const out: Record<string, string[]> = {};
  for (const [k, v] of new URLSearchParams(q)) (out[k] ??= []).push(v);
  return out;
}

export function parseView(sp: Params): View {
  const layout = one(sp.view);
  return {
    q: one(sp.q).slice(0, 200),
    sort: one(sp.sort) || DEFAULT_VIEW.sort,
    dir: one(sp.dir) === 'asc' ? 'asc' : one(sp.dir) === 'desc' ? 'desc' : DEFAULT_VIEW.dir,
    layout: layout === 'list' || layout === 'gallery' ? layout : 'table',
    filters: many(sp.f).slice(0, 20).flatMap((s) => {
      const [p, op, ...rest] = s.split('~');
      return p && OPS.includes(op as FilterOp) ? [{ p, op: op as FilterOp, v: rest.join('~') }] : [];
    }),
  };
}

/** The query string for a view, leaving out defaults. */
export function viewQuery(v: View): string {
  const q = new URLSearchParams();
  if (v.q) q.set('q', v.q);
  if (v.sort !== DEFAULT_VIEW.sort) q.set('sort', v.sort);
  if (v.dir !== DEFAULT_VIEW.dir) q.set('dir', v.dir);
  if (v.layout !== DEFAULT_VIEW.layout) q.set('view', v.layout);
  for (const f of v.filters) q.append('f', `${f.p}~${f.op}~${f.v}`);
  return q.toString();
}

export interface ViewObject {
  id: string;
  title: string;
  notes: string;
  props: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}
export interface ViewProp { id: string; kind: PropertyKind }
/** Linked objects per object, per property (for "object" properties). */
export type LinkMap = Map<string, Map<string, { id: string; title: string }[]>>;

const blank = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);

function raw(o: ViewObject, p: string, links: LinkMap): unknown {
  if (p === 'title') return o.title;
  if (p === 'created') return o.created_at.slice(0, 10);
  if (p === 'updated') return o.updated_at.slice(0, 10);
  const l = links.get(o.id)?.get(p);
  return l ? l : o.props[p];
}

function matches(o: ViewObject, f: Filter, kind: PropertyKind, links: LinkMap): boolean {
  const v = raw(o, f.p, links);
  if (f.op === 'empty') return blank(v);
  if (f.op === 'set') return !blank(v);
  if (f.op === 'on') return !!v;
  if (f.op === 'off') return !v;
  const want = f.v.trim().toLowerCase();
  if (kind === 'object') {
    const list = (Array.isArray(v) ? v : []) as { id: string; title: string }[];
    if (f.op === 'is') return list.some((x) => x.id === f.v);
    if (f.op === 'not') return !list.some((x) => x.id === f.v);
    return list.some((x) => x.title.toLowerCase().includes(want));
  }
  if (blank(v)) return f.op === 'not';
  if (kind === 'number') {
    const a = Number(v), b = Number(f.v);
    if (Number.isNaN(b)) return true;
    return f.op === 'gte' ? a >= b : f.op === 'lte' ? a <= b : f.op === 'not' ? a !== b : a === b;
  }
  const s = String(v).toLowerCase();
  if (kind === 'date') {
    const d = s.slice(0, 10);
    return f.op === 'gte' ? d >= want : f.op === 'lte' ? d <= want : f.op === 'not' ? d !== want : d === want;
  }
  if (f.op === 'is') return s === want;
  if (f.op === 'not') return s !== want;
  return s.includes(want);
}

function sortKey(o: ViewObject, p: string, kind: PropertyKind, links: LinkMap): string | number | null {
  const v = raw(o, p, links);
  if (blank(v)) return kind === 'checkbox' ? 0 : null;
  if (kind === 'object') return ((v as { title: string }[])[0]?.title ?? '').toLowerCase();
  if (kind === 'number') return Number(v);
  if (kind === 'checkbox') return v ? 1 : 0;
  if (p === 'created' || p === 'updated') return p === 'created' ? o.created_at : o.updated_at;
  return String(v).toLowerCase();
}

/** Filter, search and sort. Empty values always go last. */
export function applyView<T extends ViewObject>(objects: T[], v: View, props: ViewProp[], links: LinkMap): T[] {
  const kindOf = (p: string) => BUILTIN.find((b) => b.id === p)?.kind ?? props.find((x) => x.id === p)?.kind;
  const q = v.q.trim().toLowerCase();
  let list = objects.filter((o) => !q || o.title.toLowerCase().includes(q) || o.notes.toLowerCase().includes(q));
  for (const f of v.filters) {
    const k = kindOf(f.p);
    if (k) list = list.filter((o) => matches(o, f, k, links));
  }
  const sk = kindOf(v.sort) ?? 'date';
  const sort = kindOf(v.sort) ? v.sort : 'updated';
  const keyed = list.map((o) => ({ o, k: sortKey(o, sort, sk, links) }));
  const dir = v.dir === 'asc' ? 1 : -1;
  keyed.sort((a, b) => {
    if (a.k === null && b.k === null) return a.o.title.localeCompare(b.o.title);
    if (a.k === null) return 1;
    if (b.k === null) return -1;
    const c = typeof a.k === 'number' && typeof b.k === 'number' ? a.k - b.k : String(a.k).localeCompare(String(b.k), undefined, { numeric: true });
    return c ? c * dir : a.o.title.localeCompare(b.o.title);
  });
  return keyed.map((x) => x.o);
}
