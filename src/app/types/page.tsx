import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { listTypes } from '@/lib/objects';
import { currentScope } from '@/lib/scope';
import { GOAL_COLORS, goalColor } from '@/lib/goals';
import { addType } from '../objects/actions';
import { NewObjectButton } from '../objects/new-object';

export const dynamic = 'force-dynamic';

const ERRORS: Record<string, string> = { name: 'A type needs a name.', taken: 'There is already a type with that name.' };
const select = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm';

export default async function TypesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const types = await listTypes(await currentScope());
  return (
    <>
      <div className="flex items-end justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Object types</h1>
        <NewObjectButton label="New object" className="flex h-8 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/80">
          <span aria-hidden="true">+</span> New <kbd className="hidden rounded border border-primary-foreground/30 px-1 text-[10px] sm:inline">Ctrl ⇧ N</kbd>
        </NewObjectButton>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Everything you keep track of besides tasks: people, meetings, projects, books. Each type has its own properties, and objects link to each other and to tasks.
        In a task or a note, type <code className="rounded bg-muted px-1">/person/Julie/</code> to create or link one on the spot.
      </p>

      <ul className="mt-6 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" aria-label="Object types">
        {types.map((t) => (
          <li key={t.id} className="flex items-center gap-3 px-3.5 py-2.5" data-type={t.id}>
            <span aria-hidden="true" className={`flex h-7 w-7 items-center justify-center rounded-md ${goalColor(t.color).soft} dark:bg-muted`}>{t.icon || '•'}</span>
            <Link href={`/types/${t.id}`} className="min-w-0 flex-1 truncate text-[15px] hover:underline">{t.plural}</Link>
            <span className="text-xs tabular-nums text-muted-foreground">{t.count}</span>
            <NewObjectButton typeId={t.id} label={`New ${t.name.toLowerCase()}`} className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground" />
          </li>
        ))}
      </ul>

      <section aria-labelledby="new-type-h" id="new-type" className="mt-10 scroll-mt-16">
        <h2 id="new-type-h" className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">New type</h2>
        {error && ERRORS[error] && <p role="alert" className="mb-2 text-sm text-destructive">{ERRORS[error]}</p>}
        <form action={addType} className="grid gap-3 sm:grid-cols-[5rem_1fr_1fr_8rem_auto] sm:items-end">
          <div className="space-y-1.5"><Label htmlFor="t-icon">Icon</Label><Input id="t-icon" name="icon" placeholder="🎬" maxLength={8} /></div>
          <div className="space-y-1.5"><Label htmlFor="t-name">Name</Label><Input id="t-name" name="name" required placeholder="Film" maxLength={60} /></div>
          <div className="space-y-1.5"><Label htmlFor="t-plural">Plural</Label><Input id="t-plural" name="plural" placeholder="Films" maxLength={60} /></div>
          <div className="space-y-1.5"><Label htmlFor="t-color">Colour</Label>
            <select id="t-color" name="color" className={select}>{GOAL_COLORS.map((c, i) => <option key={c.name} value={i}>{c.name}</option>)}</select>
          </div>
          <Button type="submit">Add type</Button>
        </form>
      </section>
    </>
  );
}
