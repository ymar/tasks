'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, LayoutGrid, List, ListFilter, Search, Table2, X } from 'lucide-react';
import type { PropertyKind } from '@/lib/object-logic';
import { BUILTIN, DEFAULT_VIEW, needsValue, opsFor, viewQuery, type Filter, type FilterOp, type Layout, type View } from '@/lib/object-view';
import { saveViewAction } from './actions';

export interface ToolbarProp { id: string; name: string; kind: PropertyKind; choices: string[]; targets: { id: string; title: string }[] }

const ctl = 'h-8 rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30';
const LAYOUTS: { id: Layout; label: string; Icon: typeof Table2 }[] = [
  { id: 'table', label: 'Table', Icon: Table2 },
  { id: 'list', label: 'List', Icon: List },
  { id: 'gallery', label: 'Gallery', Icon: LayoutGrid },
];

/** Search, sort, filters and layout for a type's page. Every change goes in the URL and is saved for the type. */
export function ViewToolbar({ typeId, view, props, shown, total }: { typeId: string; view: View; props: ToolbarProp[]; shown: number; total: number }) {
  const router = useRouter();
  const path = usePathname();
  const fields = [...BUILTIN.map((b) => ({ ...b, choices: [], targets: [] })), ...props];
  const field = (id: string) => fields.find((f) => f.id === id);

  // The latest view, including changes whose URL update hasn't come back yet (the search box
  // waits 300 ms), so a quick sort click and a pending search don't undo each other.
  const latest = useRef(view);
  const seen = useRef(view);
  if (seen.current !== view) { seen.current = view; latest.current = view; }
  const go = (next: Partial<View>) => {
    const v = { ...latest.current, ...next };
    latest.current = v;
    const q = viewQuery(v);
    // An empty query would bring back the saved view, so the default view is written out.
    router.replace(`${path}?${q || 'sort=updated'}`, { scroll: false });
    void saveViewAction(typeId, q);
  };

  const [q, setQ] = useState(view.q);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => setQ(view.q), [view.q]);
  const search = (s: string) => {
    setQ(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => go({ q: s }), 300);
  };

  // The filter being added.
  const [adding, setAdding] = useState(false);
  const [fp, setFp] = useState(props[0]?.id ?? 'title');
  const fKind = field(fp)?.kind ?? 'text';
  const [fop, setFop] = useState<FilterOp>(opsFor(fKind)[0].op);
  const [fv, setFv] = useState('');
  const pick = (id: string) => { setFp(id); setFop(opsFor(field(id)?.kind ?? 'text')[0].op); setFv(''); };
  const addFilter = () => {
    if (needsValue(fop) && !fv.trim()) return;
    go({ filters: [...view.filters, { p: fp, op: fop, v: needsValue(fop) ? fv.trim() : '' }] });
    setAdding(false);
    setFv('');
  };
  const describe = (f: Filter) => {
    const fl = field(f.p);
    if (!fl) return null;
    const op = opsFor(fl.kind).find((o) => o.op === f.op)?.label ?? f.op;
    const val = fl.kind === 'object' && f.op !== 'has' ? fl.targets.find((t) => t.id === f.v)?.title ?? f.v : f.v;
    return `${fl.name} ${op}${needsValue(f.op) ? ` ${val}` : ''}`;
  };
  const changed = viewQuery(view) !== viewQuery(DEFAULT_VIEW);

  const fk = field(fp);
  return (
    <div className="space-y-2" data-view-toolbar>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-40 flex-1">
          <Search aria-hidden="true" className="pointer-events-none absolute top-2 left-2 h-4 w-4 text-muted-foreground" />
          <input type="search" value={q} onChange={(e) => search(e.target.value)} placeholder="Search names and notes" aria-label="Search"
            className={`${ctl} w-full pl-8`} />
        </label>
        <div className="flex items-center gap-1">
          <select aria-label="Sort by" value={view.sort} onChange={(e) => go({ sort: e.target.value })} className={`${ctl} max-w-44`}>
            {fields.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <button type="button" onClick={() => go({ dir: view.dir === 'asc' ? 'desc' : 'asc' })}
            aria-label={view.dir === 'asc' ? 'Ascending, switch to descending' : 'Descending, switch to ascending'} title={view.dir === 'asc' ? 'Ascending' : 'Descending'}
            className={`${ctl} flex w-8 items-center justify-center px-0 hover:bg-muted`}>
            {view.dir === 'asc' ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
          </button>
        </div>
        <button type="button" onClick={() => setAdding((a) => !a)} aria-expanded={adding}
          className={`${ctl} flex items-center gap-1.5 hover:bg-muted`}>
          <ListFilter aria-hidden="true" className="h-4 w-4" /> Filter
        </button>
        <div role="group" aria-label="Layout" className="flex overflow-hidden rounded-lg border border-input">
          {LAYOUTS.map(({ id, label, Icon }) => (
            <button key={id} type="button" aria-pressed={view.layout === id} title={label} onClick={() => go({ layout: id })}
              className={`flex h-8 items-center gap-1.5 px-2 text-sm ${view.layout === id ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60'}`}>
              <Icon aria-hidden="true" className="h-4 w-4" /><span className="sr-only sm:not-sr-only">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {adding && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 p-2" role="group" aria-label="New filter">
          <select aria-label="Filter on" value={fp} onChange={(e) => pick(e.target.value)} className={ctl}>
            {fields.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <select aria-label="Condition" value={fop} onChange={(e) => setFop(e.target.value as FilterOp)} className={ctl}>
            {opsFor(fKind).map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}
          </select>
          {needsValue(fop) && (
            fk?.kind === 'select' ? (
              <select aria-label="Value" value={fv} onChange={(e) => setFv(e.target.value)} className={ctl}>
                <option value="">Choose…</option>
                {fk.choices.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            ) : fk?.kind === 'object' && fop !== 'has' ? (
              <select aria-label="Value" value={fv} onChange={(e) => setFv(e.target.value)} className={ctl}>
                <option value="">Choose…</option>
                {fk.targets.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            ) : (
              <input aria-label="Value" value={fv} onChange={(e) => setFv(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addFilter(); }}
                type={fKind === 'number' ? 'number' : fKind === 'date' ? 'date' : 'text'} className={`${ctl} w-44`} />
            )
          )}
          <button type="button" onClick={addFilter} className="h-8 rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/80">Add filter</button>
        </div>
      )}

      {(view.filters.length > 0 || changed) && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {view.filters.map((f, i) => {
            const d = describe(f);
            return d && (
              <span key={i} data-filter className="inline-flex items-center gap-1 rounded-full bg-muted py-0.5 pr-1 pl-2.5">
                {d}
                <button type="button" aria-label={`Remove filter ${d}`} onClick={() => go({ filters: view.filters.filter((_, j) => j !== i) })}
                  className="rounded-full p-0.5 hover:bg-background"><X className="h-3 w-3" /></button>
              </span>
            );
          })}
          <span className="text-muted-foreground" data-view-count>{shown === total ? `${total}` : `${shown} of ${total}`}</span>
          {changed && <button type="button" onClick={() => { setQ(''); go(DEFAULT_VIEW); }} className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Reset</button>}
        </div>
      )}
    </div>
  );
}
