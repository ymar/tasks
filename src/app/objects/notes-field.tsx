'use client';

import { useMemo, useState } from 'react';
import { marked } from 'marked';
import { Textarea } from '@/components/ui/textarea';

/** Markdown to HTML for one's own notes. Raw HTML in the text is shown as text, and script links are dropped. */
function render(md: string): string {
  // Obsidian-style [[links]] read as their text.
  const plain = md.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1');
  const escaped = plain.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>(?!\s)/g, '&gt;');
  const html = marked.parse(escaped, { async: false, gfm: true, breaks: true }) as string;
  return html.replace(/href="\s*(?:javascript|data|vbscript):[^"]*"/gi, 'href="#"');
}

/**
 * An object's notes: formatted markdown to read, and a plain text box to write. The text box stays
 * in the form either way, so Save always sends it.
 */
export function NotesField({ initial, hint }: { initial: string; hint: React.ReactNode }) {
  const [text, setText] = useState(initial);
  const [editing, setEditing] = useState(!initial.trim());
  const html = useMemo(() => (editing ? '' : render(text)), [editing, text]);
  return (
    <div className="border-t border-border pt-3">
      <div className="mb-1 flex justify-end gap-1 text-xs" role="group" aria-label="Notes view">
        <button type="button" aria-pressed={!editing} onClick={() => setEditing(false)} disabled={!text.trim()}
          className="rounded-md px-2 py-0.5 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground disabled:opacity-40">Read</button>
        <button type="button" aria-pressed={editing} onClick={() => setEditing(true)}
          className="rounded-md px-2 py-0.5 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground">Edit</button>
      </div>
      {!editing && (
        <div data-notes-preview onDoubleClick={() => setEditing(true)} dangerouslySetInnerHTML={{ __html: html }}
          className="prose-notes min-h-24 text-[15px] leading-relaxed" />
      )}
      <Textarea id="o-notes" name="notes" value={text} onChange={(e) => setText(e.target.value)} hidden={!editing} aria-label="Notes" aria-describedby="o-notes-hint" placeholder="Write anything…"
        className="min-h-48 border-0 bg-transparent px-0 text-base shadow-none focus-visible:ring-0 md:text-base dark:bg-transparent" />
      {editing && <p id="o-notes-hint" className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
