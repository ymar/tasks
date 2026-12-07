'use client';

import { useRef } from 'react';
import { saveIntention } from '../actions';

/** One line under the week title: what this week is for. Saved on Enter or when you click away. */
export function Intention({ monday, text }: { monday: string; text: string }) {
  const saved = useRef(text);
  return (
    <form action={saveIntention} className="mt-1.5">
      <input type="hidden" name="start" value={monday} />
      <input
        name="intention"
        defaultValue={text}
        maxLength={300}
        autoComplete="off"
        aria-label="Intention for this week"
        placeholder="Set an intention for the week…"
        className="w-full max-w-xl border-0 bg-transparent p-0 text-base italic text-muted-foreground outline-none placeholder:text-muted-foreground/60 focus:text-foreground"
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.currentTarget.value = saved.current; e.currentTarget.blur(); }
          if (e.key === 'Enter') saved.current = e.currentTarget.value;
        }}
        onBlur={(e) => {
          if (e.currentTarget.value === saved.current) return;
          saved.current = e.currentTarget.value;
          e.currentTarget.form?.requestSubmit();
        }}
      />
    </form>
  );
}
