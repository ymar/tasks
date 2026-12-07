'use client';

import { useEffect, useRef, useState, useTransition, type DragEvent, type ReactNode } from 'react';
import { move } from '../actions';

const DRAG_TYPE = 'application/x-task-id';

/**
 * A card on the week board that takes dragged tasks. Every task row inside it can be picked up and
 * dropped on another card: a day plans it for that day, the weekend for Saturday, Notes takes the date
 * off. Clicking empty space in the card starts adding to it.
 */
export function DayCard({ to, label, className, children }: {
  /** Where a drop sends the task: a YYYY-MM-DD day, or "someday" for Notes. */
  to: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const [over, setOver] = useState(false);
  const [, start] = useTransition();

  // Rows come from the server; make each one draggable once it is on the page.
  useEffect(() => {
    ref.current?.querySelectorAll<HTMLElement>('li[data-task]').forEach((li) => { li.draggable = true; });
  });

  const accepts = (e: DragEvent) => e.dataTransfer.types.includes(DRAG_TYPE);

  return (
    <section
      ref={ref}
      aria-label={label}
      data-day={to}
      data-drop-over={over || undefined}
      className={`${className ?? ''} ${over ? 'border-primary/60 ring-2 ring-primary/15' : ''}`}
      onDragStart={(e) => {
        const li = (e.target as HTMLElement).closest<HTMLElement>('li[data-task]');
        if (!li) return;
        e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ id: li.dataset.task, from: to }));
        e.dataTransfer.effectAllowed = 'move';
        li.dataset.dragging = 'true';
      }}
      onDragEnd={(e) => {
        const li = (e.target as HTMLElement).closest<HTMLElement>('li[data-task]');
        if (li) delete li.dataset.dragging;
      }}
      onDragOver={(e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!over) setOver(true);
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
        setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        if (!accepts(e)) return;
        e.preventDefault();
        const { id, from } = JSON.parse(e.dataTransfer.getData(DRAG_TYPE)) as { id?: string; from?: string };
        if (!id || from === to) return;
        // The row stays dimmed where it was until the server's answer redraws the board.
        const li = document.querySelector<HTMLElement>(`li[data-task="${CSS.escape(id)}"]`);
        if (li) li.dataset.moving = 'true';
        const f = new FormData();
        f.set('id', id);
        f.set('to', to);
        start(() => move(f));
      }}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('a, button, input, select, textarea, li[data-task], [role="menu"]')) return;
        if (!window.getSelection()?.isCollapsed) return;
        e.currentTarget.querySelector<HTMLInputElement>('input[data-add]')?.focus();
      }}
    >
      {children}
    </section>
  );
}
