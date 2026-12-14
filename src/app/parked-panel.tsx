'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';

const KEY = 'icebox-panel';

/** The Icebox's parked tasks, beside the canvas on wide screens. Fold it away for more room; the choice sticks. */
export function ParkedPanel({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  useEffect(() => { if (localStorage.getItem(KEY) === 'closed') setOpen(false); }, []);
  const toggle = () => setOpen((o) => { localStorage.setItem(KEY, o ? 'closed' : 'open'); return !o; });
  const Icon = open ? PanelRightClose : PanelRightOpen;
  return (
    <aside aria-label="Parked tasks" data-open={open} className={`flex min-h-0 flex-col ${open ? 'lg:w-[22rem] lg:shrink-0' : 'lg:w-auto'}`}>
      <button type="button" onClick={toggle} aria-expanded={open}
        className="mb-2 flex items-center gap-2 self-start rounded-md px-1 py-0.5 text-xs font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground">
        <Icon className="size-4" aria-hidden="true" />
        <span className={open ? '' : 'lg:[writing-mode:vertical-rl]'}>Parked tasks{count ? ` · ${count}` : ''}</span>
      </button>
      {open && <div className="min-h-0 overflow-y-auto">{children}</div>}
    </aside>
  );
}
