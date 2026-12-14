import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getType, listObjects, listProperties, listTypes } from '@/lib/objects';
import { KIND_NAMES, PROPERTY_KINDS } from '@/lib/object-logic';
import { GOAL_COLORS, goalColor } from '@/lib/goals';
import { addPropertyAction, deleteType, editPropertyAction, editType, movePropertyAction, removePropertyAction } from '../../../objects/actions';

export const dynamic = 'force-dynamic';

const ERRORS: Record<string, string> = {
  taken: 'There is already a type with that name.',
  notempty: 'Only an empty type can be deleted. Delete or move its objects first.',
  property: 'A property needs a name and a kind.',
};
const select = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm';
const h2 = 'mb-1 text-base font-semibold tracking-tight';
const sub = 'mb-3 text-sm text-muted-foreground';

/**
 * A type's settings, like Capacities' object type settings: what it's called and looks like,
 * and the properties every object of the type has. The type page itself only lists the objects.
 */
export default async function TypeSettingsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string; new?: string }> }) {
  const [{ id }, { error, saved, new: fresh }] = await Promise.all([params, searchParams]);
  const t = await getType(id);
  if (!t) notFound();
  const [objects, props, types] = await Promise.all([listObjects(id), listProperties(id), listTypes()]);

  return (
    <>
      <Link href={`/types/${t.id}`} className="text-sm text-muted-foreground hover:text-foreground">← {t.plural}</Link>
      <h1 className="mt-4 flex items-center gap-3 text-3xl font-bold tracking-tight">
        <span aria-hidden="true" className={`flex h-10 w-10 items-center justify-center rounded-lg text-2xl ${goalColor(t.color).soft} dark:bg-muted`}>{t.icon || '•'}</span>
        {t.name} settings
      </h1>
      <nav aria-label="Settings sections" className="mt-4 flex gap-1 border-b border-border text-sm">
        <a href="#general" className="-mb-px border-b-2 border-transparent px-3 py-2 hover:border-border">General</a>
        <a href="#properties" className="-mb-px border-b-2 border-transparent px-3 py-2 hover:border-border">Properties</a>
        <a href="#danger" className="-mb-px border-b-2 border-transparent px-3 py-2 hover:border-border">Delete</a>
      </nav>
      {error && ERRORS[error] && <p role="alert" className="mt-4 text-sm text-destructive">{ERRORS[error]}</p>}
      {saved && <p role="status" className="mt-4 text-sm text-muted-foreground">Saved.</p>}
      {fresh && <p className="mt-4 rounded-lg bg-muted px-3 py-2 text-sm">New type made. Give it the properties every {t.name.toLowerCase()} should have, then start adding them.</p>}

      <section aria-labelledby="general-h" id="general" className="mt-8 scroll-mt-16">
        <h2 id="general-h" className={h2}>General</h2>
        <p className={sub}>What the type is called and how it shows in the sidebar.</p>
        <form action={editType} className="grid gap-3 sm:grid-cols-[5rem_1fr_1fr_8rem_auto] sm:items-end">
          <input type="hidden" name="id" value={t.id} />
          <div className="space-y-1.5"><Label htmlFor="e-icon">Icon</Label><Input id="e-icon" name="icon" defaultValue={t.icon} maxLength={8} /></div>
          <div className="space-y-1.5"><Label htmlFor="e-name">Name</Label><Input id="e-name" name="name" defaultValue={t.name} required maxLength={60} /></div>
          <div className="space-y-1.5"><Label htmlFor="e-plural">Plural</Label><Input id="e-plural" name="plural" defaultValue={t.plural} maxLength={60} /></div>
          <div className="space-y-1.5"><Label htmlFor="e-color">Colour</Label>
            <select id="e-color" name="color" defaultValue={t.color} className={select}>{GOAL_COLORS.map((c, i) => <option key={c.name} value={i}>{c.name}</option>)}</select>
          </div>
          <Button type="submit" variant="outline">Save</Button>
        </form>
      </section>

      <section aria-labelledby="properties-h" id="properties" className="mt-10 scroll-mt-16">
        <h2 id="properties-h" className={h2}>Properties</h2>
        <p className={sub}>Every {t.name.toLowerCase()} has these fields, shown as rows under its title.</p>
        {props.length > 0 && (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card" aria-label="Property list">
            {props.map((p, i) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2" data-property={p.name}>
                <form action={editPropertyAction} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="type_id" value={t.id} />
                  <Input name="name" defaultValue={p.name} aria-label="Property name" maxLength={60} className="h-7 w-40" />
                  <span className="text-xs text-muted-foreground">{KIND_NAMES[p.kind]}</span>
                  {p.kind === 'select' && <Input name="options" defaultValue={p.options.split('\n').join(', ')} aria-label={`Choices for ${p.name}`} className="h-7 min-w-40 flex-1" />}
                  {p.kind === 'object' && (
                    <select name="target" defaultValue={p.options} aria-label={`${p.name} links to`} className="h-7 w-40 rounded-lg border border-input bg-transparent px-2 text-sm">
                      <option value="">Any type</option>
                      {types.map((x) => <option key={x.id} value={x.id}>{x.plural}</option>)}
                    </select>
                  )}
                  <Button type="submit" variant="ghost" size="sm" className="h-7 text-xs">Save</Button>
                </form>
                <form action={movePropertyAction} className="flex">
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="type_id" value={t.id} />
                  <Button type="submit" name="dir" value="up" variant="ghost" size="icon-sm" aria-label={`Move ${p.name} up`} disabled={i === 0}><ArrowUp /></Button>
                  <Button type="submit" name="dir" value="down" variant="ghost" size="icon-sm" aria-label={`Move ${p.name} down`} disabled={i === props.length - 1}><ArrowDown /></Button>
                </form>
                <form action={removePropertyAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="type_id" value={t.id} />
                  <Button type="submit" variant="ghost" size="icon-sm" aria-label={`Delete property ${p.name}`} className="text-muted-foreground hover:text-destructive"><X /></Button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form action={addPropertyAction} className="mt-3 grid gap-2 sm:grid-cols-[1fr_9rem_1fr_auto] sm:items-end">
          <input type="hidden" name="type_id" value={t.id} />
          <div className="space-y-1.5"><Label htmlFor="p-name">New property</Label><Input id="p-name" name="name" required placeholder="e.g. Birthday" maxLength={60} /></div>
          <div className="space-y-1.5"><Label htmlFor="p-kind">Kind</Label>
            <select id="p-kind" name="kind" className={select}>{PROPERTY_KINDS.map((k) => <option key={k} value={k}>{KIND_NAMES[k]}</option>)}</select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5"><Label htmlFor="p-options">Choices</Label><Input id="p-options" name="options" placeholder="A, B, C" aria-describedby="p-hint" /></div>
            <div className="space-y-1.5"><Label htmlFor="p-target">Links to</Label>
              <select id="p-target" name="target" className={select}><option value="">Any type</option>{types.map((x) => <option key={x.id} value={x.id}>{x.plural}</option>)}</select>
            </div>
          </div>
          <Button type="submit" variant="outline">Add property</Button>
          <p id="p-hint" className="text-xs text-muted-foreground sm:col-span-4">Choices count for a Choice property, Links to for an Object link. The rest ignore them.</p>
        </form>
      </section>

      <section aria-labelledby="danger-h" id="danger" className="mt-10 scroll-mt-16">
        <h2 id="danger-h" className={h2}>Delete type</h2>
        <p className={sub}>{objects.length > 0 ? `Only an empty type can go. This one still has ${objects.length} ${objects.length === 1 ? t.name.toLowerCase() : t.plural.toLowerCase()}.` : 'It has no objects, so nothing is lost.'}</p>
        <form action={deleteType}>
          <input type="hidden" name="id" value={t.id} />
          <Button type="submit" variant="destructive" disabled={objects.length > 0}>Delete type</Button>
        </form>
      </section>
    </>
  );
}
