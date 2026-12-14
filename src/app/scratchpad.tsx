'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { saveScratchpadAction, scratchToTasks } from './actions';
import { takeTaskLines } from '@/lib/scratchpad';

const SAVE_AFTER_MS = 700;

/**
 * The Icebox scratchpad: one big note, saved as you type. Lines that start with "[]" become Icebox
 * tasks when you press the button or Ctrl/⌘+Enter; the rest stays a note.
 */
export function Scratchpad({ initial }: { initial: string }) {
  const [note, setNote] = useState(initial);
  const [status, setStatus] = useState<'saved' | 'unsaved' | 'saving'>('saved');
  const [pending, start] = useTransition();
  // Read-only until hydrated: typing into the server-rendered box would be lost.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Every server call goes through this chain, so saves and conversions land in the order they were made.
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const queue = <T,>(fn: () => Promise<T>) => (chain.current = chain.current.then(fn, fn)) as Promise<T>;

  const save = (text: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setStatus('saving');
    void queue(() => saveScratchpadAction(text)).then(() => setStatus((s) => (s === 'saving' ? 'saved' : s)));
  };
  const change = (text: string) => {
    setNote(text);
    setStatus('unsaved');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save(text), SAVE_AFTER_MS);
  };
  // Don't lose the last keystrokes when leaving the page.
  const noteRef = useRef(note);
  useEffect(() => { noteRef.current = note; });
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); void saveScratchpadAction(noteRef.current); } }, []);

  const count = takeTaskLines(note).tasks.length;
  const convert = () => {
    if (!count) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const text = note;
    setStatus('saving');
    start(async () => {
      const rest = await queue(() => scratchToTasks(text));
      // Keep anything typed while the tasks were being made.
      setNote((now) => (now === text ? rest : now));
      setStatus('saved');
    });
  };

  return (
    <section className="mt-5 rounded-xl border border-border bg-card">
      <textarea
        aria-label="Scratchpad"
        value={note}
        readOnly={!ready}
        onChange={(e) => change(e.target.value)}
        onBlur={() => { if (timer.current) save(note); }}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); convert(); } }}
        placeholder={'Think out loud. Ideas, maybes, someday stuff.\n\n[] Start a line with [] to make it a task\n[] Quick add works too: "Plan trip !! friday 1h" lands on Friday'}
        spellCheck
        className="block min-h-[45svh] w-full resize-y rounded-t-xl bg-transparent px-4 py-3 font-mono text-sm leading-6 outline-none placeholder:text-muted-foreground/70"
      />
      <div className="flex items-center justify-between gap-3 border-t border-border px-3 py-2">
        <span className="text-xs text-muted-foreground" role="status" data-scratch-status={status}>
          {status === 'saved' ? 'Saved' : status === 'saving' ? 'Saving…' : 'Editing…'}
        </span>
        <Button type="button" size="sm" variant={count ? 'default' : 'outline'} disabled={!count || pending} onClick={convert}
          title="Turn every line that starts with [] into an Icebox task (Ctrl/⌘+Enter)">
          {count ? `Make ${count} task${count === 1 ? '' : 's'}` : 'No [] lines yet'}
        </Button>
      </div>
    </section>
  );
}
