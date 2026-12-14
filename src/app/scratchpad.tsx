'use client';

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import { Markdown } from '@tiptap/markdown';
import {
  Bold, Code, Heading1, Heading2, Heading3, Italic, Link as LinkIcon, List, ListChecks, ListOrdered, Minus, Pilcrow, Quote, SquareCode, Strikethrough,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { saveScratchpadAction, scratchToTasks } from './actions';
import { takeTaskLines } from '@/lib/scratchpad';

const SAVE_AFTER_MS = 700;

type Command = { id: string; label: string; hint: string; icon: ReactNode; keys?: string[]; run: (e: Editor) => void };
const chain = (e: Editor) => e.chain().focus();
const COMMANDS: Command[] = [
  { id: 'text', label: 'Text', hint: 'Plain paragraph', icon: <Pilcrow />, keys: ['p', 'paragraph'], run: (e) => chain(e).setParagraph().run() },
  { id: 'h1', label: 'Heading 1', hint: '# then space', icon: <Heading1 />, keys: ['title'], run: (e) => chain(e).setHeading({ level: 1 }).run() },
  { id: 'h2', label: 'Heading 2', hint: '## then space', icon: <Heading2 />, run: (e) => chain(e).setHeading({ level: 2 }).run() },
  { id: 'h3', label: 'Heading 3', hint: '### then space', icon: <Heading3 />, run: (e) => chain(e).setHeading({ level: 3 }).run() },
  { id: 'task', label: 'Task', hint: '[] then space · becomes an Icebox task', icon: <ListChecks />, keys: ['todo', 'checkbox', 'checklist'], run: (e) => chain(e).toggleTaskList().run() },
  { id: 'bullet', label: 'Bulleted list', hint: '- then space', icon: <List />, keys: ['ul'], run: (e) => chain(e).toggleBulletList().run() },
  { id: 'numbered', label: 'Numbered list', hint: '1. then space', icon: <ListOrdered />, keys: ['ol'], run: (e) => chain(e).toggleOrderedList().run() },
  { id: 'quote', label: 'Quote', hint: '> then space', icon: <Quote />, run: (e) => chain(e).toggleBlockquote().run() },
  { id: 'code', label: 'Code block', hint: '``` then space', icon: <SquareCode />, run: (e) => chain(e).toggleCodeBlock().run() },
  { id: 'divider', label: 'Divider', hint: '--- ', icon: <Minus />, keys: ['hr', 'line'], run: (e) => chain(e).setHorizontalRule().run() },
];
const matches = (q: string) => COMMANDS.filter((c) => !q || [c.label, c.id, ...(c.keys ?? [])].some((k) => k.toLowerCase().includes(q.toLowerCase())));

/** "/query" typed at the start of a block, with where it starts in the document. */
function slashQuery(e: Editor): { from: number; query: string } | null {
  const { $from, empty } = e.state.selection;
  if (!empty || $from.parent.type.name === 'codeBlock') return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼');
  const m = /^\/([\w-]*)$/.exec(before);
  return m ? { from: $from.pos - before.length, query: m[1] } : null;
}

/**
 * The Icebox canvas: a rich note (markdown underneath), saved as you type. Unchecked checklist
 * items (type "[] ") become Icebox tasks with the button or Ctrl/⌘+Enter; everything else stays.
 */
export function Scratchpad({ initial }: { initial: string }) {
  const [status, setStatus] = useState<'saved' | 'unsaved' | 'saving'>('saved');
  const [count, setCount] = useState(() => takeTaskLines(initial).tasks.length);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(initial);
  // Every server call goes through this chain, so saves and conversions land in the order they were made.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const queue = <T,>(fn: () => Promise<T>) => (queueRef.current = queueRef.current.then(fn, fn)) as Promise<T>;

  // Slash menu: open while "/query" is typed at the start of a block.
  const [slash, setSlash] = useState<{ from: number; query: string; x: number; y: number; top: number } | null>(null);
  const [active, setActive] = useState(0);
  const slashRef = useRef({ slash, active });
  useEffect(() => { slashRef.current = { slash, active }; });

  const save = (md: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setStatus('saving');
    void queue(() => saveScratchpadAction(md)).then(() => setStatus((s) => (s === 'saving' ? 'saved' : s)));
  };

  const pick = (e: Editor, c: Command) => {
    const s = slashRef.current.slash;
    if (s) e.chain().focus().deleteRange({ from: s.from, to: e.state.selection.from }).run();
    c.run(e);
    setSlash(null);
  };

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true, defaultProtocol: 'https' } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: ({ editor: e, node }) =>
          e.isEmpty ? 'Think out loud. Type / for blocks, [] for a task. Ctrl+Enter turns tasks into Icebox tasks.' : node.type.name === 'heading' ? 'Heading' : '',
      }),
      Markdown,
    ],
    content: initial,
    contentType: 'markdown',
    editorProps: {
      attributes: { class: 'scratch-canvas prose-notes', 'aria-label': 'Scratchpad', role: 'textbox', 'aria-multiline': 'true' },
      handleKeyDown: (_view, ev) => {
        const { slash: s, active: a } = slashRef.current;
        if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); convertRef.current(); return true; }
        if (!s) return false;
        const list = matches(s.query);
        if (ev.key === 'Escape') { setSlash(null); return true; }
        if (!list.length) return false;
        if (ev.key === 'ArrowDown') { setActive((a + 1) % list.length); return true; }
        if (ev.key === 'ArrowUp') { setActive((a - 1 + list.length) % list.length); return true; }
        if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); if (editorRef.current) pick(editorRef.current, list[Math.min(a, list.length - 1)]); return true; }
        return false;
      },
    },
    onUpdate: ({ editor: e }) => {
      const md = e.getMarkdown();
      latest.current = md;
      setCount(takeTaskLines(md).tasks.length);
      setStatus('unsaved');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => save(md), SAVE_AFTER_MS);
    },
    onSelectionUpdate: ({ editor: e }) => {
      const q = slashQuery(e);
      if (!q) return setSlash(null);
      const c = e.view.coordsAtPos(e.state.selection.from);
      setSlash((old) => { if (!old || old.query !== q.query) setActive(0); return { ...q, x: c.left, y: c.bottom, top: c.top }; });
    },
    onBlur: () => { if (timer.current) save(latest.current); },
  });
  const editorRef = useRef<Editor | null>(null);
  useEffect(() => { editorRef.current = editor; }, [editor]);

  // Don't lose the last keystrokes when leaving the page.
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); void saveScratchpadAction(latest.current); } }, []);

  const convert = () => {
    const e = editorRef.current;
    if (!e) return;
    const md = e.getMarkdown();
    if (!takeTaskLines(md).tasks.length) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setStatus('saving');
    start(async () => {
      const rest = await queue(() => scratchToTasks(md));
      // Keep anything typed while the tasks were being made.
      if (e.getMarkdown() === md) e.commands.setContent(rest, { contentType: 'markdown', emitUpdate: false });
      latest.current = e.getMarkdown();
      setCount(takeTaskLines(latest.current).tasks.length);
      setStatus('saved');
    });
  };
  const convertRef = useRef(convert);
  useEffect(() => { convertRef.current = convert; });

  const list = slash ? matches(slash.query) : [];
  return (
    <section className="flex min-h-[60svh] flex-col rounded-xl border border-border bg-card lg:min-h-0 lg:flex-1">
      {editor && <Toolbar editor={editor} />}
      <div className="min-h-0 flex-1 overflow-y-auto" onClick={(ev) => { if (ev.target === ev.currentTarget) editor?.chain().focus('end').run(); }}>
        <EditorContent editor={editor} className="h-full" />
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-border px-3 py-2">
        <span className="text-xs text-muted-foreground" role="status" data-scratch-status={editor ? status : 'loading'}>
          {!editor ? 'Loading…' : status === 'saved' ? 'Saved' : status === 'saving' ? 'Saving…' : 'Editing…'}
        </span>
        <Button type="button" size="sm" variant={count ? 'default' : 'outline'} disabled={!count || pending} onClick={convert}
          title="Turn every open checklist item into an Icebox task (Ctrl/⌘+Enter)">
          {count ? `Make ${count} task${count === 1 ? '' : 's'}` : 'No [] items yet'}
        </Button>
      </div>
      {editor && slash && list.length > 0 && (
        <div role="listbox" aria-label="Insert block" className="fixed z-50 max-h-72 w-64 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg"
          // Opens below the cursor, or above it when there's no room below.
          style={slash.y + 296 > window.innerHeight ? { left: slash.x, bottom: window.innerHeight - slash.top + 4 } : { left: slash.x, top: slash.y + 4 }}>
          {list.map((c, i) => (
            <button key={c.id} type="button" role="option" aria-selected={i === active} ref={i === active ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
              onMouseDown={(ev) => { ev.preventDefault(); pick(editor, c); }} onMouseEnter={() => setActive(i)}
              className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm aria-selected:bg-accent [&_svg]:size-4 [&_svg]:text-muted-foreground">
              {c.icon}
              <span className="flex min-w-0 flex-col">
                <span>{c.label}</span>
                <span className="truncate text-xs text-muted-foreground">{c.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h1: e.isActive('heading', { level: 1 }), h2: e.isActive('heading', { level: 2 }), h3: e.isActive('heading', { level: 3 }),
      bold: e.isActive('bold'), italic: e.isActive('italic'), strike: e.isActive('strike'), code: e.isActive('code'),
      bullet: e.isActive('bulletList'), numbered: e.isActive('orderedList'), task: e.isActive('taskList'), quote: e.isActive('blockquote'), link: e.isActive('link'),
    }),
  });
  const link = () => {
    if (s.link) return void chain(editor).unsetLink().run();
    const url = window.prompt('Link to');
    if (url) chain(editor).extendMarkRange('link').setLink({ href: url }).run();
  };
  const B = ({ on, label, icon, run }: { on?: boolean; label: string; icon: ReactNode; run: () => void }) => (
    <button type="button" aria-label={label} title={label} aria-pressed={on ?? false} onMouseDown={(ev) => ev.preventDefault()} onClick={run}
      className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground [&_svg]:size-4">
      {icon}
    </button>
  );
  const sep = <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />;
  return (
    <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 border-b border-border px-2 py-1.5">
      <B on={s.h1} label="Heading 1" icon={<Heading1 />} run={() => chain(editor).toggleHeading({ level: 1 }).run()} />
      <B on={s.h2} label="Heading 2" icon={<Heading2 />} run={() => chain(editor).toggleHeading({ level: 2 }).run()} />
      <B on={s.h3} label="Heading 3" icon={<Heading3 />} run={() => chain(editor).toggleHeading({ level: 3 }).run()} />
      {sep}
      <B on={s.bold} label="Bold (Ctrl+B)" icon={<Bold />} run={() => chain(editor).toggleBold().run()} />
      <B on={s.italic} label="Italic (Ctrl+I)" icon={<Italic />} run={() => chain(editor).toggleItalic().run()} />
      <B on={s.strike} label="Strikethrough" icon={<Strikethrough />} run={() => chain(editor).toggleStrike().run()} />
      <B on={s.code} label="Inline code" icon={<Code />} run={() => chain(editor).toggleCode().run()} />
      <B on={s.link} label={s.link ? 'Remove link' : 'Link'} icon={<LinkIcon />} run={link} />
      {sep}
      <B on={s.task} label="Task (becomes an Icebox task)" icon={<ListChecks />} run={() => chain(editor).toggleTaskList().run()} />
      <B on={s.bullet} label="Bulleted list" icon={<List />} run={() => chain(editor).toggleBulletList().run()} />
      <B on={s.numbered} label="Numbered list" icon={<ListOrdered />} run={() => chain(editor).toggleOrderedList().run()} />
      <B on={s.quote} label="Quote" icon={<Quote />} run={() => chain(editor).toggleBlockquote().run()} />
      <B label="Divider" icon={<Minus />} run={() => chain(editor).setHorizontalRule().run()} />
      <span className="ml-auto hidden pr-1 text-xs text-muted-foreground sm:inline">Type / for blocks</span>
    </div>
  );
}
