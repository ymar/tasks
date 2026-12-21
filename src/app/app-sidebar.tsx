'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Archive, CalendarDays, CalendarRange, Check, ClipboardCheck, Gauge, Inbox, LayoutGrid, Plus, Search, Settings, Shapes, Snowflake, Sun, Target } from 'lucide-react';
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarGroupAction, SidebarMenu, SidebarMenuAction, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem,
} from '@/components/ui/sidebar';
import { openNewObject } from './objects/new-object';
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
  { href: '/plan', label: 'Quarter', icon: Gauge },
  { href: '/review', label: 'Review', icon: ClipboardCheck },
  { href: '/archive', label: 'Archive', icon: Archive },
  { href: '/search', label: 'Search', icon: Search },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

type Counts = { today: number; inbox: number; icebox: number };
export type SidebarGoal = { id: string; name: string; color: number; top?: boolean };
export type SidebarType = { id: string; name: string; plural: string; icon: string; count: number };

export function AppSidebar({ counts, goals, types, workspaces, scope }: { counts: Counts; goals: SidebarGoal[]; types: SidebarType[]; workspaces: SidebarWorkspace[]; scope: string }) {
  return (
    <Sidebar>
      <SidebarHeader className="gap-2 px-4 py-3">
        <span className="text-base font-semibold tracking-tight">Tasks</span>
        <WorkspaceSwitcher workspaces={workspaces} current={scope} />
        <button type="button" onClick={() => openNewObject()} aria-keyshortcuts="Control+Shift+N Meta+Shift+N"
          className="flex h-8 items-center gap-2 rounded-lg border border-input px-2.5 text-sm hover:bg-muted">
          <Plus className="h-4 w-4" aria-hidden="true" /> New
          <kbd className="ml-auto rounded border border-border px-1 text-[10px] text-muted-foreground">Ctrl ⇧ N</kbd>
        </button>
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
        <SidebarGroup>
          <SidebarGroupLabel>Objects</SidebarGroupLabel>
          <SidebarGroupAction title="Object types" aria-label="Object types" render={<Link href="/types" />}><Shapes /></SidebarGroupAction>
          <SidebarGroupContent>
            <TypeItems types={types} />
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
        const active = path === href || (href === '/plan' && path.startsWith('/plan/'));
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

function TypeItems({ types }: { types: SidebarType[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Objects"><SidebarMenu>
      {types.map((t) => {
        const href = `/types/${t.id}`;
        const active = path === href;
        return (
          <SidebarMenuItem key={t.id}>
            <SidebarMenuButton isActive={active} render={<Link href={href} aria-current={active ? 'page' : undefined} />}>
              <span aria-hidden="true" className="w-4 text-center text-sm">{t.icon || '•'}</span>
              <span>{t.plural}</span>
            </SidebarMenuButton>
            <SidebarMenuAction showOnHover onClick={() => openNewObject(t.id)} aria-label={`New ${t.name.toLowerCase()}`} title={`New ${t.name.toLowerCase()}`}><Plus /></SidebarMenuAction>
          </SidebarMenuItem>
        );
      })}
      <SidebarMenuItem>
        <SidebarMenuButton isActive={path === '/types'} className="text-muted-foreground" render={<Link href="/types#new-type" />}>
          <Plus />
          <span>New type</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu></nav>
  );
}
