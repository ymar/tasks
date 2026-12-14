'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { mergeSomeAction } from './actions';

/** Merge every possible duplicate into the first of its group, a few at a time. */
export function MergeAllButton({ typeId, count }: { typeId: string; count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const run = async () => {
    setBusy(true);
    let done = 0;
    try {
      for (let i = 0; i < 200; i++) {
        const r = await mergeSomeAction(typeId);
        done += r.merged;
        setMsg(`Merged ${done}${r.left ? `, ${r.left} to go…` : '.'}`);
        if (!r.left || !r.merged) break;
      }
    } catch {
      setMsg(`Merged ${done}. Stopped: try again to carry on.`);
    } finally {
      setBusy(false);
      router.refresh();
    }
  };
  return (
    <div className="mb-3 flex items-center gap-2">
      <button type="button" onClick={run} disabled={busy} className="h-7 rounded-lg border border-input px-2.5 text-xs font-medium hover:bg-muted disabled:opacity-60">
        {busy ? 'Merging…' : `Merge all ${count}`}
      </button>
      {msg && <p role="status" data-merge-status className="text-xs text-muted-foreground">{msg}</p>}
    </div>
  );
}
