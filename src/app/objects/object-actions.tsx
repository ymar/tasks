'use client';

import { createContext, useContext, useRef, useState, useTransition, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MoreHorizontal, Pencil, SquarePen, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { deleteObjectsAction, renameObjectAction } from './actions';

// ---------------------------------------------------------------- selection

type Sel = { picked: Set<string>; toggle: (id: string) => void; setAll: (on: boolean) => void; all: string[] };
const SelCtx = createContext<Sel | null>(null);

/** Wraps a type's list: checkboxes on the rows, and a bar to delete the picked ones at once. */
export function Selection({ ids, plural, children }: { ids: string[]; plural: string; children: ReactNode }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const live = new Set([...picked].filter((id) => ids.includes(id)));
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const setAll = (on: boolean) => setPicked(on ? new Set(ids) : new Set());
  const remove = () => start(async () => {
    await deleteObjectsAction([...live]);
    setPicked(new Set());
    setAsking(false);
    router.refresh();
  });
  return (
    <SelCtx.Provider value={{ picked: live, toggle, setAll, all: ids }}>
      {live.size > 0 && (
        <div role="region" aria-label="Selection" data-selection-bar
          className="sticky top-2 z-10 mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-background/95 px-3 py-2 text-sm shadow-sm backdrop-blur">
          <span className="font-medium">{live.size} selected</span>
          <button type="button" onClick={() => setAll(true)} className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Select all {ids.length}</button>
          <button type="button" onClick={() => setAll(false)} className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Clear</button>
          <span className="ml-auto flex items-center gap-2">
            {asking ? (
              <>
                <span className="text-muted-foreground">Delete {live.size} {live.size === 1 ? 'item' : plural.toLowerCase()}?</span>
                <button type="button" disabled={pending} onClick={remove} className="h-7 rounded-lg bg-destructive px-2.5 text-xs font-medium text-white disabled:opacity-60">{pending ? 'Deleting…' : 'Delete'}</button>
                <button type="button" onClick={() => setAsking(false)} className="h-7 rounded-lg border border-input px-2.5 text-xs">Cancel</button>
              </>
            ) : (
              <button type="button" onClick={() => setAsking(true)} className="flex h-7 items-center gap-1.5 rounded-lg border border-input px-2.5 text-xs font-medium text-destructive hover:bg-destructive/10">
                <Trash2 aria-hidden="true" className="h-3.5 w-3.5" /> Delete selected
              </button>
            )}
          </span>
        </div>
      )}
      {children}
    </SelCtx.Provider>
  );
}

/** The checkbox on one row or card. */
/** `reveal`: hidden until hover or focus on a big screen, and shown on every card once anything is picked. */
export function SelectBox({ id, title, className = '', reveal = false }: { id: string; title: string; className?: string; reveal?: boolean }) {
  const s = useContext(SelCtx);
  if (!s) return null;
  const on = s.picked.has(id);
  const hide = reveal && !on && s.picked.size === 0 ? 'sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 sm:group-focus-within:opacity-100' : '';
  return (
    <input type="checkbox" aria-label={`Select ${title}`} checked={on} onChange={() => s.toggle(id)}
      className={`h-4 w-4 shrink-0 cursor-pointer accent-primary transition-opacity ${hide} ${className}`} />
  );
}

/** The checkbox in a table header: all or none. */
export function SelectAllBox() {
  const s = useContext(SelCtx);
  if (!s) return null;
  const all = s.all.length > 0 && s.picked.size === s.all.length;
  return <input type="checkbox" aria-label="Select all" checked={all} onChange={() => s.setAll(!all)} className="h-4 w-4 cursor-pointer accent-primary" />;
}

// ---------------------------------------------------------------- row menu

/** "⋯" on a row or card: edit (opens it), rename in place, delete with a second click to confirm. */
export function ObjectMenu({ id, title, className = '' }: { id: string; title: string; className?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<'menu' | 'rename' | 'delete'>('menu');
  const [name, setName] = useState(title);
  const [pending, start] = useTransition();
  const rename = () => start(async () => {
    if (name.trim() && name.trim() !== title) await renameObjectAction(id, name);
    setMode('menu');
    router.refresh();
  });
  const remove = () => start(async () => {
    await deleteObjectsAction([id]);
    setMode('menu');
    router.refresh();
  });

  // Rename and the delete confirm float over the page, lined up with the ⋯ button, so a narrow
  // column or a scrolling table can't cut them off.
  const anchor = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const open = (m: 'rename' | 'delete') => {
    const r = anchor.current?.getBoundingClientRect();
    if (r) setPos({ top: r.top + r.height / 2, right: Math.max(8, window.innerWidth - r.right) });
    setMode(m);
  };
  const close = () => { setName(title); setMode('menu'); };
  const floating = mode !== 'menu' && pos && createPortal(
    <div role="dialog" aria-label={mode === 'rename' ? `Rename ${title}` : `Delete ${title}`}
      style={{ position: 'fixed', top: pos.top, right: pos.right, transform: 'translateY(-50%)' }}
      onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
      className="z-50 flex max-w-[calc(100vw-16px)] items-center gap-1 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md">
      {mode === 'rename' ? (
        <form onSubmit={(e) => { e.preventDefault(); rename(); }} className="flex min-w-0 items-center gap-1">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label={`New name for ${title}`} maxLength={300}
            className="h-7 w-56 min-w-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
          <button type="submit" disabled={pending} className="h-7 shrink-0 rounded-md bg-primary px-2 text-xs font-medium text-primary-foreground">Save</button>
          <button type="button" onClick={close} className="h-7 shrink-0 rounded-md border border-input px-2 text-xs">Cancel</button>
        </form>
      ) : (
        <>
          <span className="px-1.5 text-xs text-muted-foreground">Delete?</span>
          <button type="button" autoFocus disabled={pending} onClick={remove} aria-label={`Confirm delete ${title}`}
            className="h-7 shrink-0 rounded-md bg-destructive px-2 text-xs font-medium text-white disabled:opacity-60">{pending ? 'Deleting…' : 'Delete'}</button>
          <button type="button" onClick={close} className="h-7 shrink-0 rounded-md border border-input px-2 text-xs">Cancel</button>
        </>
      )}
    </div>,
    document.body,
  );

  return (
    <span ref={anchor} className={`inline-flex ${className}`}>
    {floating}
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions: ${title}`} />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuItem render={<Link href={`/o/${id}`} />}><SquarePen /> Edit</DropdownMenuItem>
        <DropdownMenuItem onClick={() => open('rename')}><Pencil /> Rename</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => open('delete')}><Trash2 /> Delete…</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    </span>
  );
}
