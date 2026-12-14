'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { FileText } from 'lucide-react';
import { appendMarkdown, importMarkdown } from './actions';

const isText = (f: File) => /\.(md|markdown|txt)$/i.test(f.name) || f.type.startsWith('text/');
const isEbook = (f: File) => /\.(epub|mobi|azw3?|prc)$/i.test(f.name);
// The server keeps at most 200,000 characters of notes. Sending a whole book (several MB) would
// pass the 1 MB limit on a request to the server and fail, so cut it here already.
const MAX = 200_000;
const cut = (t: string) => (t.length > MAX ? t.slice(0, MAX) : t);

/**
 * Drop markdown files (a book's highlights from Kindle, Readwise or Obsidian, or any notes) or
 * ebooks (.epub, .mobi: only their details are read, the book itself isn't kept) to
 * make a new object of a type, or to add it to one object's notes. Choosing a file or pasting
 * the text works too.
 */
export function MarkdownDrop({ typeId, objectId, label }: { typeId?: string; objectId?: string; label: string }) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [progress, setProgress] = useState('');
  const [pending, start] = useTransition();
  const skipped = useRef(0);
  const note = (s: string) => setMsg(skipped.current ? `${s} ${skipped.current} skipped (not readable).` : s);

  const run = (items: { name: string; text: string }[]) =>
    start(async () => {
      if (objectId) {
        for (const it of items) await appendMarkdown(objectId, it.name, it.text).catch(() => false);
        note(items.length === 1 ? 'Added to the notes.' : `${items.length} files added to the notes.`);
        router.refresh();
        return;
      }
      const ids: string[] = [];
      const dups: string[] = [];
      const failed: string[] = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (items.length > 1) setProgress(`Adding ${i + 1} of ${items.length}: ${it.name}`);
        // One file at a time; a file that fails (too big, a network hiccup) is reported, not fatal.
        const r = typeId ? await importMarkdown(typeId, it.name, it.text).catch(() => 'failed' as const) : null;
        if (r === 'failed') failed.push(it.name || 'pasted text');
        else if (r?.duplicate) dups.push(it.name || 'pasted text');
        else if (r) ids.push(r.id);
      }
      setProgress('');
      const list = (xs: string[]) => `${xs.slice(0, 5).join(', ')}${xs.length > 5 ? '…' : ''}`;
      if (ids.length === 1 && !dups.length && !failed.length && !skipped.current) router.push(`/o/${ids[0]}`);
      else {
        note(`${ids.length} added.${dups.length ? ` ${dups.length} already there, skipped: ${list(dups)}.` : ''}${failed.length ? ` ${failed.length} failed: ${list(failed)}.` : ''}`);
        router.refresh();
      }
    });

  const takeFiles = async (files: FileList | null) => {
    const all = Array.from(files ?? []);
    const list = all.filter((f) => isText(f) || isEbook(f));
    if (!list.length) { setMsg('Drop .md, .txt, .epub or .mobi files.'); return; }
    // Ebooks are read here in the browser: only their details (title, author, description…) go to the server.
    const ebook = list.some(isEbook) ? await import('@/lib/ebook') : null;
    const items: { name: string; text: string }[] = [];
    let failed = 0;
    for (const f of list) {
      try {
        items.push({ name: f.name, text: cut(isEbook(f) ? ebook!.ebookToMarkdown(ebook!.readEbook(f.name, new Uint8Array(await f.arrayBuffer())), f.name) : await f.text()) });
      } catch { failed++; }
    }
    skipped.current = failed + (all.length - list.length);
    if (items.length) run(items);
    else setMsg('Couldn’t read those files.');
  };

  return (
    <div
      data-dropzone
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); void takeFiles(e.dataTransfer.files); }}
      className={`rounded-xl border border-dashed px-4 py-3 text-sm transition-colors ${over ? 'border-primary bg-primary/5' : 'border-border'}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
        <FileText aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1">{pending ? progress || 'Adding…' : label}</span>
        <button type="button" onClick={() => file.current?.click()} className="underline-offset-2 hover:text-foreground hover:underline">Choose file</button>
        <button type="button" onClick={() => setPaste((p) => !p)} aria-expanded={paste} className="underline-offset-2 hover:text-foreground hover:underline">Paste markdown</button>
        <input ref={file} type="file" accept=".md,.markdown,.txt,.epub,.mobi,.azw,.azw3,.prc,text/markdown,text/plain,application/epub+zip" multiple={!objectId} hidden aria-label="Markdown file"
          onChange={(e) => { void takeFiles(e.target.files); e.target.value = ''; }} />
      </div>
      {paste && (
        <div className="mt-2 space-y-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} aria-label="Markdown to add" placeholder={'# Title\n- Author: Name\n\n> A highlight'}
            className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 font-mono text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
          <button type="button" disabled={!text.trim() || pending} onClick={() => { run([{ name: '', text: cut(text) }]); setText(''); setPaste(false); }}
            className="h-7 rounded-lg bg-primary px-2.5 text-xs font-medium text-primary-foreground disabled:opacity-50">Add</button>
        </div>
      )}
      {msg && !pending && <p role="status" className="mt-1 text-xs text-muted-foreground">{msg}</p>}
    </div>
  );
}
