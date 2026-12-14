'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { FileText } from 'lucide-react';
import { appendMarkdown, importMarkdown } from './actions';

const isText = (f: File) => /\.(md|markdown|txt)$/i.test(f.name) || f.type.startsWith('text/');

/**
 * Drop a markdown file (a book's highlights from Kindle, Readwise or Obsidian, or any notes) to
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
  const [pending, start] = useTransition();

  const run = (items: { name: string; text: string }[]) =>
    start(async () => {
      if (objectId) {
        for (const it of items) await appendMarkdown(objectId, it.name, it.text);
        setMsg(items.length === 1 ? 'Added to the notes.' : `${items.length} files added to the notes.`);
        router.refresh();
        return;
      }
      const ids: string[] = [];
      for (const it of items) { const id = typeId ? await importMarkdown(typeId, it.name, it.text) : null; if (id) ids.push(id); }
      if (ids.length === 1) router.push(`/o/${ids[0]}`);
      else { setMsg(`${ids.length} added.`); router.refresh(); }
    });

  const takeFiles = async (files: FileList | null) => {
    const list = Array.from(files ?? []).filter(isText);
    if (!list.length) { setMsg('Drop a .md or .txt file.'); return; }
    run(await Promise.all(list.map(async (f) => ({ name: f.name, text: await f.text() }))));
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
        <span className="min-w-0 flex-1">{pending ? 'Adding…' : label}</span>
        <button type="button" onClick={() => file.current?.click()} className="underline-offset-2 hover:text-foreground hover:underline">Choose file</button>
        <button type="button" onClick={() => setPaste((p) => !p)} aria-expanded={paste} className="underline-offset-2 hover:text-foreground hover:underline">Paste markdown</button>
        <input ref={file} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" multiple={!objectId} hidden aria-label="Markdown file"
          onChange={(e) => { void takeFiles(e.target.files); e.target.value = ''; }} />
      </div>
      {paste && (
        <div className="mt-2 space-y-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} aria-label="Markdown to add" placeholder={'# Title\n- Author: Name\n\n> A highlight'}
            className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 font-mono text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
          <button type="button" disabled={!text.trim() || pending} onClick={() => { run([{ name: '', text }]); setText(''); setPaste(false); }}
            className="h-7 rounded-lg bg-primary px-2.5 text-xs font-medium text-primary-foreground disabled:opacity-50">Add</button>
        </div>
      )}
      {msg && !pending && <p role="status" className="mt-1 text-xs text-muted-foreground">{msg}</p>}
    </div>
  );
}
