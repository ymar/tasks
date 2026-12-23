'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { addTask, setWorkspace } from './actions';
import type { SidebarGoal, SidebarType } from './app-sidebar';
import { openNewObject } from './objects/new-object';
import type { SidebarWorkspace } from './workspace-switcher';

type Item = { id: string; label: string; hint?: string; run: () => void };

const PAGES: [string, string][] = [
  ['Today', '/?view=today'],
  ['Week', '/week'],
  ['Next 7 days', '/?view=week'],
  ['Inbox', '/?view=inbox'],
  ['Icebox', '/?view=icebox'],
  ['Scheduled', '/?view=scheduled'],
  ['Done', '/?view=done'],
  ['Goals', '/goals'],
  ['Quarter', '/plan'],
  ['Review last week', '/review'],
  ['Archive', '/archive'],
  ['Search', '/search'],
  ['Object types', '/types'],
];

/** Ctrl/⌘+K: jump to a view or goal, add a task, or search. */
export function CommandPalette({ goals, workspaces, types, objects }: {
  goals: SidebarGoal[];
  workspaces: SidebarWorkspace[];
  types: SidebarType[];
  objects: { id: string; title: string; hint: string }[];
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [, start] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function open() {
    setQ('');
    setSel(0);
    if (!dialog.current?.open) dialog.current?.showModal();
    input.current?.focus();
  }
  const close = () => dialog.current?.close();
  const go = (href: string) => { close(); router.push(href); };

  const items = useMemo<Item[]>(() => {
    const s = q.trim().toLowerCase();
    const match = (label: string) => !s || label.toLowerCase().includes(s);
    const list: Item[] = [
      ...PAGES.filter(([l]) => match(l)).map(([label, href]) => ({ id: href, label, hint: 'Go to', run: () => go(href) })),
      ...goals.filter((g) => match(g.name)).map((g) => ({ id: g.id, label: g.name, hint: 'Goal', run: () => go(`/goals/${g.id}`) })),
      ...types.filter((t) => match(t.plural)).map((t) => ({ id: `type-${t.id}`, label: `${t.icon} ${t.plural}`.trim(), hint: 'Go to', run: () => go(`/types/${t.id}`) })),
      // "New meeting": the create dialog with the type picked, like Capacities' palette.
      ...types.filter((t) => match(`New ${t.name}`)).map((t) => ({ id: `new-${t.id}`, label: `New ${t.name.toLowerCase()}`, hint: 'Create', run: () => { close(); openNewObject(t.id); } })),
      ...(s ? objects.filter((o) => match(o.title)).slice(0, 8).map((o) => ({ id: `o-${o.id}`, label: o.title, hint: o.hint, run: () => go(`/o/${o.id}`) })) : []),
      ...[...workspaces, { id: 'all', name: 'All workspaces' }].filter((w) => match(`Switch to ${w.name}`)).map((w) => ({
        id: `ws-${w.id}`, label: `Switch to ${w.name}`, hint: 'Workspace',
        run: () => { close(); const f = new FormData(); f.set('workspace', w.id); start(async () => { await setWorkspace(f); router.refresh(); }); },
      })),
    ];
    if (s) {
      const title = q.trim();
      list.push({
        id: 'add', label: `Add “${title}”`, hint: 'New task',
        run: () => { close(); const f = new FormData(); f.set('title', title); start(async () => { await addTask(f); router.refresh(); }); },
      });
      list.push({ id: 'search', label: `Search for “${title}”`, hint: 'Search', run: () => go(`/search?q=${encodeURIComponent(title)}`) });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, goals, workspaces, types, objects]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((i) => Math.min(items.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); items[Math.min(sel, items.length - 1)]?.run(); }
  };

  return (
    <>
      <button type="button" onClick={open} aria-keyshortcuts="Control+K Meta+K"
        className="ml-auto flex h-8 items-center gap-2 rounded-lg border border-input px-2.5 text-sm text-muted-foreground hover:bg-muted">
        <Search className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Jump or add…</span>
        <kbd className="hidden rounded border border-border px-1 text-[10px] sm:inline">Ctrl K</kbd>
      </button>
      <dialog ref={dialog} aria-label="Command palette" onClick={(e) => { if (e.target === dialog.current) close(); }}
        className="m-auto mt-[12vh] w-[min(34rem,calc(100vw-2rem))] rounded-xl border border-border bg-popover p-0 text-popover-foreground shadow-xl backdrop:bg-black/30">
        <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }} onKeyDown={onKeyDown}
          role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={items[sel] ? `palette-${sel}` : undefined}
          aria-label="Command" placeholder="Jump to, or type a new task…"
          className="h-12 w-full border-b border-border bg-transparent px-4 text-[15px] outline-none" />
        <ul id="palette-list" role="listbox" className="max-h-80 overflow-y-auto p-1.5">
          {items.map((it, i) => (
            <li key={it.id} id={`palette-${i}`} role="option" aria-selected={i === sel}
              onMouseEnter={() => setSel(i)} onClick={() => it.run()}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm aria-selected:bg-muted">
              <span className="truncate">{it.label}</span>
              {it.hint && <span className="shrink-0 text-xs text-muted-foreground">{it.hint}</span>}
            </li>
          ))}
          {items.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">Nothing found.</li>}
        </ul>
      </dialog>
    </>
  );
}
