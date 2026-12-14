'use client';

import { useEffect } from 'react';

/** Ctrl+S (⌘S on a Mac) submits the form instead of saving the web page. */
export function SaveShortcut({ form }: { form: string }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
        const f = document.getElementById(form) as HTMLFormElement | null;
        if (!f) return;
        e.preventDefault();
        f.requestSubmit();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [form]);
  return null;
}
