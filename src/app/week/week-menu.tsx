'use client';

import { useRouter } from 'next/navigation';
import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

/** The week's ⋯ menu: the links the header no longer spells out as buttons. */
export function WeekMenu({ monday, lastMonday, waiting }: { monday: string; lastMonday: string; waiting: boolean }) {
  const router = useRouter();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Week options" title={waiting ? 'Last week is waiting to be reviewed' : undefined} className="relative" />}>
        <MoreHorizontal />
        {waiting && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onClick={() => router.push(`/review?start=${lastMonday}`)}>
          Review last week{waiting && <span className="ml-auto text-xs text-amber-600">Waiting</span>}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push(`/review?start=${monday}`)}>Review this week</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push('/archive')}>Past weeks</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
