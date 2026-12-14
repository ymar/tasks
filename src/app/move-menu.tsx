'use client';

import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { move } from './actions';

const OPTIONS = [
  ['today', 'Today'],
  ['tomorrow', 'Tomorrow'],
  ['someday', 'Inbox (no date)'],
  ['icebox', 'Icebox (someday)'],
] as const;

const go = (id: string, to: string) => { const f = new FormData(); f.set('id', id); f.set('to', to); void move(f); };

/** `iced`: already in the Icebox. `repeats`: a repeating task needs a day, so it can't be parked. */
export function MoveMenu({ id, title, days, iced, repeats }: { id: string; title: string; days?: [string, string][]; iced?: boolean; repeats?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Move: ${title}`} />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {OPTIONS.filter(([to]) => to !== 'icebox' || !(iced || repeats)).map(([to, label]) => (
          <DropdownMenuItem key={to} onClick={() => go(id, to)}>
            {label}
          </DropdownMenuItem>
        ))}
        {days?.length ? <DropdownMenuSeparator /> : null}
        {days?.map(([to, label]) => (
          <DropdownMenuItem key={to} onClick={() => go(id, to)}>{label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
