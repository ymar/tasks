'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { CalendarDays, CalendarRange, Check, Inbox, Sun } from 'lucide-react';
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem,
} from '@/components/ui/sidebar';

const ITEMS = [
  { view: 'today', label: 'Today', icon: Sun },
  { view: 'week', label: 'Week', icon: CalendarRange },
  { view: 'inbox', label: 'Inbox', icon: Inbox },
  { view: 'scheduled', label: 'Scheduled', icon: CalendarDays },
  { view: 'done', label: 'Done', icon: Check },
] as const;

type Counts = { today: number; inbox: number };

export function AppSidebar({ counts }: { counts: Counts }) {
  return (
    <Sidebar>
      <SidebarHeader className="px-4 py-3 text-base font-semibold tracking-tight">Tasks</SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Views</SidebarGroupLabel>
          <SidebarGroupContent>
            <Suspense fallback={null}><NavItems counts={counts} /></Suspense>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}

// The only part that reads the URL. It sits in its own Suspense boundary so the
// sidebar shell hydrates with the rest of the page (a late-hydrating shell sees
// the mobile flag already flipped and mismatches the server HTML).
function NavItems({ counts }: { counts: Counts }) {
  const path = usePathname();
  const view = useSearchParams().get('view') ?? 'today';
  return (
            <nav aria-label="Views"><SidebarMenu>
              {ITEMS.map(({ view: k, label, icon: Icon }) => {
                const active = path === '/' && view === k;
                const n = k === 'today' || k === 'inbox' ? counts[k] : 0;
                return (
                  <SidebarMenuItem key={k}>
                    <SidebarMenuButton isActive={active} render={<Link href={`/?view=${k}`} aria-current={active ? 'page' : undefined} />}>
                      <Icon />
                      <span>{label}</span>
                    </SidebarMenuButton>
                    {n > 0 && <SidebarMenuBadge>{n}</SidebarMenuBadge>}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu></nav>
  );
}
