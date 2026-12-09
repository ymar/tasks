'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Archive, CalendarDays, CalendarRange, Check, ClipboardCheck, Inbox, LayoutGrid, Search, Snowflake, Sun, Target } from 'lucide-react';
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem,
} from '@/components/ui/sidebar';
import { goalColor } from '@/lib/goals';
import { WorkspaceSwitcher, type SidebarWorkspace } from './workspace-switcher';

const ITEMS = [
  { view: 'today', label: 'Today', icon: Sun },
  { view: 'week', label: 'Next 7 days', icon: CalendarRange },
  { view: 'inbox', label: 'Inbox', icon: Inbox },
  { view: 'icebox', label: 'Icebox', icon: Snowflake },
  { view: 'scheduled', label: 'Scheduled', icon: CalendarDays },
  { view: 'done', label: 'Done', icon: Check },
] as const;

const PLAN = [
  { href: '/week', label: 'Week', icon: LayoutGrid },
  { href: '/goals', label: 'Goals', icon: Target },
  { href: '/review', label: 'Review', icon: ClipboardCheck },
  { href: '/archive', label: 'Archive', icon: Archive },
  { href: '/search', label: 'Search', icon: Search },
] as const;

type Counts = { today: number; inbox: number; icebox: number };
export type SidebarGoal = { id: string; name: string; color: number; top?: boolean };

export function AppSidebar({ counts, goals, workspaces, scope }: { counts: Counts; goals: SidebarGoal[]; workspaces: SidebarWorkspace[]; scope: string }) {
  return (
    <Sidebar>
      <SidebarHeader className="gap-2 px-4 py-3">
        <span className="text-base font-semibold tracking-tight">Tasks</span>
        <WorkspaceSwitcher workspaces={workspaces} current={scope} />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Views</SidebarGroupLabel>
          <SidebarGroupContent>
            <Suspense fallback={null}><NavItems counts={counts} /></Suspense>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Plan</SidebarGroupLabel>
          <SidebarGroupContent>
            <PlanItems />
          </SidebarGroupContent>
        </SidebarGroup>
        {goals.some((g) => g.top) && (
          <SidebarGroup>
            <SidebarGroupLabel>Goals</SidebarGroupLabel>
            <SidebarGroupContent>
              <GoalItems goals={goals.filter((g) => g.top)} />
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>
    </Sidebar>
  );
}

// The only part that reads the URL query. It sits in its own Suspense boundary so the
// sidebar shell hydrates with the rest of the page (a late-hydrating shell sees
// the mobile flag already flipped and mismatches the server HTML).
function NavItems({ counts }: { counts: Counts }) {
  const path = usePathname();
  const view = useSearchParams().get('view') ?? 'today';
  return (
            <nav aria-label="Views"><SidebarMenu>
              {ITEMS.map(({ view: k, label, icon: Icon }) => {
                const active = path === '/' && view === k;
                const n = k === 'today' || k === 'inbox' || k === 'icebox' ? counts[k] : 0;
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

function PlanItems() {
  const path = usePathname();
  return (
    <nav aria-label="Plan"><SidebarMenu>
      {PLAN.map(({ href, label, icon: Icon }) => {
        const active = path === href;
        return (
          <SidebarMenuItem key={href}>
            <SidebarMenuButton isActive={active} render={<Link href={href} aria-current={active ? 'page' : undefined} />}>
              <Icon />
              <span>{label}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu></nav>
  );
}

function GoalItems({ goals }: { goals: SidebarGoal[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Goals"><SidebarMenu>
      {goals.map((g) => {
        const href = `/goals/${g.id}`;
        const active = path === href;
        return (
          <SidebarMenuItem key={g.id}>
            <SidebarMenuButton isActive={active} render={<Link href={href} aria-current={active ? 'page' : undefined} />}>
              <span className={`ml-0.5 h-2 w-2 shrink-0 rounded-full ${goalColor(g.color).dot}`} aria-hidden="true" />
              <span>{g.name}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu></nav>
  );
}
