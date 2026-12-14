'use client';

import { useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import type { ClientType } from './new-object';

export type PickerObject = { id: string; type_id: string; title: string };

/**
 * Link objects from inside a form: chips for what is linked, a search box for more, and
 * "Create Person “Julie”" when nothing matches. Each pick becomes a hidden input named `name`:
 * an object id, or "new:<type>:<title>" that the server action turns into a real object on save.
 */
export function ObjectPicker({ name, label, initial, objects, types, target, exclude, bare }: {
  name: string;
  label: string;
  initial: PickerObject[];
  objects: PickerObject[];
  types: ClientType[];
  /** Only objects of this type, '' or undefined for any. */
  target?: string;
  /** An object that can't link to itself. */
  exclude?: string;
  /** Borderless until hovered or focused: a property row on an object page. */
  bare?: boolean;
}) {
  const [picked, setPicked] = useState<PickerObject[]>(initial);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const typeOf = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);

  const options = useMemo(() => {
    const s = q.trim().toLowerCase();
    const taken = new Set(picked.map((p) => p.id));
    const hits = objects
      .filter((o) => (!target || o.type_id === target) && o.id !== exclude && !taken.has(o.id) && (!s || o.title.toLowerCase().includes(s)))
      .slice(0, 8)
      .map((o) => ({ key: o.id, obj: o, create: false }));
    const exact = objects.some((o) => (!target || o.type_id === target) && o.title.toLowerCase() === s);
    const creatable = s && !exact ? (target ? types.filter((t) => t.id === target) : types) : [];
    const title = q.trim();
    return [...hits, ...creatable.map((t) => ({ key: `new:${t.id}:${title}`, obj: { id: `new:${t.id}:${title}`, type_id: t.id, title }, create: true }))];
  }, [q, objects, picked, target, types, exclude]);

  const add = (o: PickerObject) => {
    setPicked((p) => [...p, o]);
    setQ('');
    setSel(0);
    input.current?.focus();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setSel((i) => Math.min(options.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') {
      // Enter picks; it never submits the surrounding form from here.
      e.preventDefault();
      const o = options[Math.min(sel, options.length - 1)];
      if (o && open) add(o.obj);
    } else if (e.key === 'Escape') { setOpen(false); }
    else if (e.key === 'Backspace' && !q && picked.length) { setPicked((p) => p.slice(0, -1)); }
  };

  return (
    <div className="relative" data-picker={name}>
      <div className={bare
        ? 'flex min-h-7 flex-wrap items-center gap-1 rounded-md border border-transparent px-1 py-0.5 hover:bg-muted focus-within:border-input focus-within:bg-transparent'
        : 'flex min-h-8 flex-wrap items-center gap-1 rounded-lg border border-input px-1.5 py-1 focus-within:ring-3 focus-within:ring-ring/50'}>
        {picked.map((p) => {
          const t = typeOf.get(p.type_id);
          const isNew = p.id.startsWith('new:');
          return (
            <span key={p.id} className="flex max-w-full items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-sm" data-chip={p.title}>
              <input type="hidden" name={name} value={p.id} />
              <span aria-hidden="true">{t?.icon}</span>
              {isNew ? <span className="truncate italic" title="Created when you save">{p.title}</span> : <Link href={`/o/${p.id}`} className="truncate hover:underline">{p.title}</Link>}
              <button type="button" onClick={() => setPicked((x) => x.filter((y) => y.id !== p.id))} aria-label={`Unlink ${p.title}`} className="text-muted-foreground hover:text-destructive">
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          );
        })}
        <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); setSel(0); }} onKeyDown={onKeyDown}
          onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          role="combobox" aria-expanded={open && options.length > 0} aria-controls={listId} aria-label={label}
          aria-activedescendant={open && options[sel] ? `${listId}-${sel}` : undefined} autoComplete="off"
          placeholder={picked.length ? '' : bare ? 'Empty' : target ? `Link a ${typeOf.get(target)?.name.toLowerCase() ?? 'object'}…` : 'Link an object…'}
          className="h-6 min-w-24 flex-1 bg-transparent px-1 text-sm outline-none" />
      </div>
      {open && options.length > 0 && (
        <ul id={listId} role="listbox" aria-label={label} className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg">
          {options.map((o, i) => {
            const t = typeOf.get(o.obj.type_id);
            return (
              <li key={o.key} id={`${listId}-${i}`} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)}
                onMouseDown={(e) => { e.preventDefault(); add(o.obj); }}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm aria-selected:bg-muted">
                <span aria-hidden="true" className="w-5 text-center">{t?.icon}</span>
                {o.create ? <span>Create {t?.name} “{o.obj.title}”</span> : <span className="truncate">{o.obj.title}</span>}
                {!o.create && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{t?.name}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
