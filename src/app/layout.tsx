import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'Tasks', description: 'A calm task list.' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-page">Skip to content</a>
        <main id="main" className="mx-auto w-full max-w-2xl px-4 pb-24 pt-8 md:pt-14">{children}</main>
      </body>
    </html>
  );
}
