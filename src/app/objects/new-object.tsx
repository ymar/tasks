'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { createObjectAction, createTypeAction } from './actions';

export type ClientType = { id: string; name: string; plural: string; icon: string };

type Choice = { kind: 'type'; type: ClientType } | { kind: 'new'; name: string } | { kind: 'page' };

const EVENT = 'tasks:new-object';
/** Open the create dialog from anywhere, optionally with the type already picked. */
export const openNewObject = (typeId?: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: typeId }));

/**
 * Capacities' create flow: pick a type, then name it. Opens on Ctrl/⌘+Shift+N, the sidebar's
 * "+ New", a type's "+" and "New …" in the command palette. Enter creates it and opens it.
 */
export function NewObjectDialog({ types }: { types: ClientType[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [type, setType] = useState<ClientType | null>(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [pending, start] = useTransition();
  const typesRef = useRef(types);
  typesRef.current = types;

  useEffect(() => {
    const open = (typeId?: string) => {
      setType(typesRef.current.find((t) => t.id === typeId) ?? null);
      setQ('');
      setSel(0);
      if (!dialog.current?.open) dialog.current?.showModal();
      requestAnimationFrame(() => input.current?.focus());
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        open();
      }
    };
    const onEvent = (e: Event) => open((e as CustomEvent<string | undefined>).detail);
    window.addEventListener('keydown', onKey);
    window.addEventListener(EVENT, onEvent);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(EVENT, onEvent);
    };
  }, []);

  // The type list, then a way to make a new type: "Create type “Film”" for a name that isn't a
  // type yet, or "New type…" (the Object types page) when nothing is typed.
  // Back to the input once a new type is made (it's disabled while that runs).
  useEffect(() => { if (!pending && dialog.current?.open) input.current?.focus(); }, [pending, type]);

  const shown = useMemo<Choice[]>(() => {
    const s = q.trim().toLowerCase();
    const list: Choice[] = types.filter((t) => !s || t.name.toLowerCase().includes(s) || t.plural.toLowerCase().includes(s)).map((t) => ({ kind: 'type', type: t }));
    const exact = types.some((t) => t.name.toLowerCase() === s || t.plural.toLowerCase() === s);
    if (!s) list.push({ kind: 'page' });
    else if (!exact) list.push({ kind: 'new', name: q.trim() });
    return list;
  }, [q, types]);

  const pick = (t: ClientType) => {
    setType(t);
    setQ('');
    input.current?.focus();
  };
  const choose = (c: Choice) => {
    if (c.kind === 'type') return pick(c.type);
    if (c.kind === 'page') { dialog.current?.close(); router.push('/types#new-type'); return; }
    start(async () => {
      const t = await createTypeAction(c.name);
      if (t) { pick(t); router.refresh(); }
    });
  };
  const create = () => {
    const title = q.trim();
    if (!type || !title) return;
    start(async () => {
      const id = await createObjectAction(type.id, title);
      dialog.current?.close();
      if (id) router.push(`/o/${id}`);
    });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!type) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel((i) => Math.min(shown.length - 1, i + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((i) => Math.max(0, i - 1)); }
      else if (e.key === 'Enter') { e.preventDefault(); const c = shown[Math.min(sel, shown.length - 1)]; if (c) choose(c); }
    } else if (e.key === 'Enter') { e.preventDefault(); create(); }
    else if (e.key === 'Backspace' && !q) { e.preventDefault(); setType(null); setSel(0); }
  };

  return (
    <dialog ref={dialog} aria-label="New object" onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}
      className="m-auto mt-[12vh] w-[min(30rem,calc(100vw-2rem))] rounded-xl border border-border bg-popover p-0 text-popover-foreground shadow-xl backdrop:bg-black/30">
      <div className="flex items-center gap-2 border-b border-border px-4">
        {type && (
          <button type="button" onClick={() => { setType(null); input.current?.focus(); }} title="Pick another type"
            className="flex shrink-0 items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-sm" data-testid="new-object-type">
            <span aria-hidden="true">{type.icon}</span>{type.name}
          </button>
        )}
        <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }} onKeyDown={onKeyDown} disabled={pending}
          role={type ? undefined : 'combobox'} aria-expanded={type ? undefined : true} aria-controls={type ? undefined : 'new-object-types'}
          aria-activedescendant={!type && shown[sel] ? `new-type-${sel}` : undefined}
          aria-label={type ? `Name of the new ${type.name.toLowerCase()}` : 'Object type'}
          placeholder={type ? `Name the ${type.name.toLowerCase()}…` : 'What do you want to create?'}
          className="h-12 min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
      </div>
      {type ? (
        <p className="px-4 py-3 text-xs text-muted-foreground">Enter creates it and opens it. Backspace on an empty name picks another type.</p>
      ) : (
        <ul id="new-object-types" role="listbox" aria-label="Object types" className="max-h-80 overflow-y-auto p-1.5">
          {shown.map((c, i) => (
            <li key={c.kind === 'type' ? c.type.id : c.kind} id={`new-type-${i}`} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => choose(c)}
              className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm aria-selected:bg-muted ${c.kind !== 'type' ? 'text-muted-foreground' : ''}`}>
              {c.kind === 'type' ? (
                <><span aria-hidden="true" className="w-5 text-center">{c.type.icon}</span>{c.type.name}</>
              ) : (
                <><Plus aria-hidden="true" className="mx-0.5 h-4 w-4" />{c.kind === 'new' ? `Create type “${c.name}”` : 'New type…'}</>
              )}
            </li>
          ))}
        </ul>
      )}
    </dialog>
  );
}

/** A button that opens the create dialog. */
export function NewObjectButton({ typeId, label, className, children }: { typeId?: string; label: string; className?: string; children?: React.ReactNode }) {
  return (
    <button type="button" onClick={() => openNewObject(typeId)} aria-label={label} title={label} className={className}>
      {children ?? <Plus aria-hidden="true" className="h-4 w-4" />}
    </button>
  );
}
