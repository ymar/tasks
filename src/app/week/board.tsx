import { Input } from '@/components/ui/input';
import { addTask } from '../actions';

/** Shared pieces of the day-card boards (This week, Next 7 days). */

export const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

/** The date at the right of a card's header: small month over a big day number, as on a desk calendar. */
export function CardDate({ from, to, month: showMonth = true }: { from: string; to: string; month?: boolean }) {
  const month = fmt(from, { month: 'short' }) + (from.slice(0, 7) === to.slice(0, 7) ? '' : `–${fmt(to, { month: 'short' })}`);
  const day = fmt(from, { day: 'numeric' }) + (from === to ? '' : `–${fmt(to, { day: 'numeric' })}`);
  return (
    <span className="flex shrink-0 items-baseline gap-1.5">
      {showMonth && <span className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{month}</span>}
      <span className="text-[28px] font-semibold leading-[0.9] tabular-nums">{day}</span>
    </span>
  );
}

export const CARD = 'flex flex-col rounded-2xl border bg-card px-4 pb-2.5 pt-3.5 shadow-xs transition-[border-color,box-shadow] hover:border-foreground/20 hover:shadow-sm';

/** Board rows: tighter than a list page, no dividers, long titles wrap, details underneath, dim while dragged or moved. */
export const LIST = 'flex-1 [&>li]:-mx-2 [&>li]:gap-2.5 [&>li]:rounded-lg [&>li]:px-2 [&>li]:py-1.5 [&>li]:hover:bg-muted/60 [&>li[data-dragging]]:opacity-40 [&>li[data-moving]]:opacity-40 [&>li[draggable=true]]:cursor-grab [&>li]:relative [&>li]:flex-wrap [&>li]:items-start [&>li]:gap-y-0.5 [&>li>form]:pt-px [&>li>a]:basis-[calc(100%-1.875rem)] [&>li>a]:whitespace-normal [&>li>a]:break-words [&>li>a]:hyphens-auto [&>li>a]:leading-snug [&>li>span]:ml-[1.875rem] [&>li>span:empty]:hidden [&>li>button]:absolute [&>li>button]:right-1 [&>li>button]:top-1 [&>li>button]:bg-card [&>li>button]:shadow-xs pointer-fine:[&>li>button]:opacity-0 pointer-fine:[&>li:hover>button]:opacity-100 pointer-fine:[&>li:focus-within>button]:opacity-100 pointer-fine:[&>li>button[aria-expanded=true]]:opacity-100';

/** The "+ Add" line at the bottom of a card. */
export function AddField({ label, date }: { label: string; date?: string }) {
  return (
    <form action={addTask} className="mt-1">
      {date && <input type="hidden" name="date" value={date} />}
      <Input name="title" required autoComplete="off" data-add aria-label={`Add to ${label}`} placeholder="+ Add"
        className="h-8 border-0 bg-transparent px-0 text-[15px] shadow-none placeholder:text-muted-foreground/70 focus-visible:ring-0 dark:bg-transparent" />
    </form>
  );
}
