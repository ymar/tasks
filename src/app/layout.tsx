import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Geist } from 'next/font/google';
import { Suspense } from 'react';
import { cn } from '@/lib/utils';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Separator } from '@/components/ui/separator';
import { AppSidebar } from './app-sidebar';
import { counts } from '@/lib/db';

const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });

export const metadata: Metadata = { title: 'Tasks', description: 'A calm task list.' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const n = await counts();
  return (
    <html lang="en" className={cn('font-sans', geist.variable)}>
      <body className="min-h-screen font-sans antialiased">
        <TooltipProvider>
          <SidebarProvider>
            <Suspense fallback={null}><AppSidebar counts={n} /></Suspense>
            <SidebarInset>
              <header className="flex h-12 items-center gap-2 border-b px-4">
                <SidebarTrigger aria-label="Toggle sidebar" />
                <Separator orientation="vertical" className="h-4" />
                <span className="text-sm text-muted-foreground">Tasks</span>
              </header>
              <main id="main" className="mx-auto w-full max-w-2xl px-4 pb-24 pt-8 md:pt-12">{children}</main>
            </SidebarInset>
          </SidebarProvider>
        </TooltipProvider>
      </body>
    </html>
  );
}
