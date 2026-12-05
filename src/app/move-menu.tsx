'use client';

import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { move } from './actions';

const OPTIONS = [
  ['today', 'Today'],
  ['tomorrow', 'Tomorrow'],
  ['someday', 'Someday (no date)'],
] as const;

export function MoveMenu({ id, title }: { id: string; title: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Move: ${title}`} />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {OPTIONS.map(([to, label]) => (
          <DropdownMenuItem key={to} onClick={() => { const f = new FormData(); f.set('id', id); f.set('to', to); void move(f); }}>
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
