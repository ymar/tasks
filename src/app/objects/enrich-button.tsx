'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { enrichAction, enrichDoneAction, toEnrichAction } from './actions';

/**
 * "Enrich all": fill empty covers, ISBNs, publishers, years and authors from Open Library and
 * Google Books, one object at a time so a big library never hits a request limit. Values that
 * are already set stay as they are. Safe to run again: it only visits objects that miss something.
 */
export function EnrichButton({ typeId, plural }: { typeId: string; plural: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const run = async () => {
    setBusy(true);
    setMsg('Looking for what’s missing…');
    try {
      const list = await toEnrichAction(typeId);
      if (!list.length) { setMsg(`All ${plural.toLowerCase()} already have their details.`); return; }
      let changed = 0;
      for (let i = 0; i < list.length; i++) {
        setMsg(`Enriching ${i + 1} of ${list.length}: ${list[i].title}`);
        const r = await enrichAction(list[i].id).catch(() => null);
        if (r?.filled.length) changed++;
      }
      await enrichDoneAction(typeId);
      setMsg(`Done. Added details to ${changed} of ${list.length}.${changed < list.length ? ' The rest weren’t found.' : ''}`);
      router.refresh();
    } catch {
      setMsg('Enriching stopped. Try again: it carries on where it left off.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-w-0 items-center gap-2">
      <button type="button" onClick={run} disabled={busy}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-input px-2.5 text-sm hover:bg-muted disabled:opacity-60">
        <Sparkles aria-hidden="true" className="h-3.5 w-3.5" /> {busy ? 'Enriching…' : 'Enrich all'}
      </button>
      {msg && <p role="status" data-enrich-status className="truncate text-xs text-muted-foreground">{msg}</p>}
    </div>
  );
}
