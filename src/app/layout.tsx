import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Geist } from 'next/font/google';
import { cn } from '@/lib/utils';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Separator } from '@/components/ui/separator';
import { AppSidebar } from './app-sidebar';
import { counts, listGoals, listWorkspaces, today } from '@/lib/db';
import { planningYear } from '@/lib/period';
import { currentScope } from '@/lib/scope';
import { CommandPalette } from './command-palette';
import { ThemeToggle } from './theme-toggle';
import { currentTheme } from '@/lib/theme';

const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });

export const metadata: Metadata = { title: 'Tasks', description: 'A calm task list.' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

// The sidebar counts come from D1, so every route (including the built-in
// not-found page) must render per request. Without this, `next build` tries to
// prerender /_not-found and queries a database that doesn't exist at build time.
export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [scope, theme] = await Promise.all([currentScope(), currentTheme()]);
  const [n, goalRows, wsRows] = await Promise.all([counts(scope), listGoals(false, scope), listWorkspaces()]);
  // The sidebar lists this planning year's yearly goals; the palette can jump to any goal.
  const year = planningYear(await today());
  const goals = goalRows.map(({ id, name, color, level, period }) => ({ id, name, color, top: level === 'year' && period === year }));
  const workspaces = wsRows.map(({ id, name }) => ({ id, name }));
  return (
    <html lang="en" className={cn('font-sans', geist.variable, theme !== 'system' && theme)} suppressHydrationWarning>
      <body className="min-h-screen font-sans antialiased">
        <TooltipProvider>
          <SidebarProvider>
            <AppSidebar counts={n} goals={goals} workspaces={workspaces} scope={scope ?? 'all'} />
            <SidebarInset>
              <header className="flex h-12 items-center gap-2 border-b px-4">
                <SidebarTrigger aria-label="Toggle sidebar" />
                <Separator orientation="vertical" className="data-vertical:h-4 data-vertical:self-auto" />
                <span className="text-sm text-muted-foreground">Tasks</span>
                <CommandPalette goals={goals} workspaces={workspaces} />
                <ThemeToggle initial={theme} />
              </header>
              <main id="main" className="mx-auto w-full max-w-2xl px-4 pb-24 pt-8 md:pt-12 has-[[data-wide]]:max-w-6xl has-[[data-full]]:max-w-none has-[[data-full]]:pb-6 md:has-[[data-full]]:px-6 md:has-[[data-full]]:pt-6">{children}</main>
            </SidebarInset>
          </SidebarProvider>
        </TooltipProvider>
      </body>
    </html>
  );
}
