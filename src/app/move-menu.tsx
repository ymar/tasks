'use client';

import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { move } from './actions';

const OPTIONS = [
  ['today', 'Today'],
  ['tomorrow', 'Tomorrow'],
  ['someday', 'Someday (no date)'],
] as const;

const go = (id: string, to: string) => { const f = new FormData(); f.set('id', id); f.set('to', to); void move(f); };

export function MoveMenu({ id, title, days }: { id: string; title: string; days?: [string, string][] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Move: ${title}`} />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {OPTIONS.map(([to, label]) => (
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
