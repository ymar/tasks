import { eventTime, type CalendarEvent, type DayCalendar } from '@/lib/calendar';
import { formatMinutes } from '@/lib/duration';
import type { Scope } from '@/lib/db';

/** The events a page shows: the chosen workspace's, or all of them. Busy time always counts every calendar. */
export const visibleEvents = (day: DayCalendar | undefined, scope: Scope) =>
  (day?.events ?? []).filter((e) => !scope || e.workspace_id === scope);

function EventLine({ e, tz, workspace }: { e: CalendarEvent; tz: string; workspace?: string }) {
  const free = e.busy === 'free' || e.busy === 'elsewhere';
  return (
    <li data-event className={`flex gap-2 text-xs leading-snug ${free ? 'text-muted-foreground/70' : 'text-muted-foreground'}`}>
      <span className="shrink-0 tabular-nums">{eventTime(e, tz)}</span>
      <span className={`min-w-0 break-words ${e.busy === 'tentative' ? 'italic' : ''}`}>
        {e.title}
        {workspace && <span className="text-muted-foreground/70"> · {workspace}</span>}
      </span>
    </li>
  );
}

/**
 * A day's meetings inside a board card, folded under one line ("3 meetings · 2h30") so a day full of
 * stand-ups doesn't push the tasks down. `open` unfolds it.
 */
export function DayEvents({ events, busy, tz, open, workspaces }: { events: CalendarEvent[]; busy: number; tz: string; open?: boolean; workspaces?: Map<string, string> }) {
  if (!events.length) return null;
  const n = events.length;
  return (
    <details open={open} className="group mb-1 rounded-md bg-muted/50 px-2 py-1 [&_summary::-webkit-details-marker]:hidden">
      <summary className="cursor-pointer list-none text-[11px] text-muted-foreground">
        <span aria-hidden="true" className="mr-1 inline-block transition-transform group-open:rotate-90">›</span>
        {n === 1 ? '1 event' : `${n} events`}{busy > 0 && ` · ${formatMinutes(busy)} busy`}
      </summary>
      <ul aria-label="Calendar" className="mt-1 flex flex-col gap-0.5 pb-0.5">
        {events.map((e, i) => <EventLine key={`${e.uid}-${e.start}-${i}`} e={e} tz={tz} workspace={workspaces?.get(e.workspace_id)} />)}
      </ul>
    </details>
  );
}

/** Today's agenda above the task list. */
export function Agenda({ events, busy, tz, workspaces }: { events: CalendarEvent[]; busy: number; tz: string; workspaces?: Map<string, string> }) {
  if (!events.length) return null;
  return (
    <section aria-label="Calendar" className="mt-5 rounded-xl border border-border bg-card px-3.5 py-2.5">
      <h2 className="mb-1.5 flex items-baseline justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Calendar{busy > 0 && <span className="normal-case tracking-normal tabular-nums">{formatMinutes(busy)} busy</span>}
      </h2>
      <ul className="flex flex-col gap-1 [&>li]:text-sm">
        {events.map((e, i) => <EventLine key={`${e.uid}-${e.start}-${i}`} e={e} tz={tz} workspace={workspaces?.get(e.workspace_id)} />)}
      </ul>
    </section>
  );
}

/** The capacity rule under a card's header: busy time first (amber), then planned tasks. */
export function CapacityBar({ busy, used, hours, over }: { busy: number; used: number; hours: number; over: boolean }) {
  const pct = (m: number) => `${Math.min(100, (m / hours) * 100)}%`;
  return (
    <div className="mb-1.5 flex h-px bg-border" aria-hidden="true">
      {busy > 0 && <div className="h-0.5 -translate-y-px rounded-l-full bg-amber-500/70" style={{ width: pct(busy) }} />}
      {used > 0 && <div className={`h-0.5 -translate-y-px rounded-r-full ${busy ? '' : 'rounded-l-full'} ${over ? 'bg-destructive' : 'bg-foreground/50'}`} style={{ width: pct(Math.max(0, Math.min(used, hours - busy))) || '0%' }} />}
    </div>
  );
}
