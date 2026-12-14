import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getType, listObjects, listProperties, listTypes, outgoingMany } from '@/lib/objects';
import { KIND_NAMES, PROPERTY_KINDS, showValue } from '@/lib/object-logic';
import { currentScope } from '@/lib/scope';
import { GOAL_COLORS, goalColor } from '@/lib/goals';
import { addPropertyAction, deleteType, editPropertyAction, editType, movePropertyAction, removePropertyAction } from '../../objects/actions';
import { NewObjectButton } from '../../objects/new-object';

export const dynamic = 'force-dynamic';

const ERRORS: Record<string, string> = {
  taken: 'There is already a type with that name.',
  notempty: 'Only an empty type can be deleted. Delete or move its objects first.',
  property: 'A property needs a name and a kind.',
};
const select = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm';
const h2 = 'mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground';

export default async function TypePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const t = await getType(id);
  if (!t) notFound();
  const [objects, props, types, links] = await Promise.all([listObjects(id, await currentScope()), listProperties(id), listTypes(), outgoingMany(id)]);
  const cols = props.slice(0, 6);

  return (
    <div data-wide>
      <Link href="/types" className="text-sm text-muted-foreground hover:text-foreground">← Object types</Link>
      <div className="mt-4 flex items-end justify-between gap-3">
        <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight md:text-4xl">
          <span aria-hidden="true" className={`flex h-10 w-10 items-center justify-center rounded-lg text-2xl ${goalColor(t.color).soft} dark:bg-muted`}>{t.icon || '•'}</span>
          {t.plural}
        </h1>
        <NewObjectButton typeId={t.id} label={`New ${t.name.toLowerCase()}`} className="flex h-8 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/80">
          <span aria-hidden="true">+</span> New {t.name.toLowerCase()}
        </NewObjectButton>
      </div>
      {error && ERRORS[error] && <p role="alert" className="mt-3 text-sm text-destructive">{ERRORS[error]}</p>}

      {objects.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
          No {t.plural.toLowerCase()} yet. Press <kbd className="rounded border border-border px-1 text-[11px]">Ctrl ⇧ N</kbd>, or type <code className="rounded bg-muted px-1">/{t.name.toLowerCase()}/Name/</code> in a task.
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm" aria-label={t.plural}>
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th scope="col" className="px-3.5 py-2 font-medium">Name</th>
                {cols.map((p) => <th key={p.id} scope="col" className="px-3 py-2 font-medium">{p.name}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {objects.map((o) => (
                <tr key={o.id} data-object={o.id}>
                  <td className="max-w-72 truncate px-3.5 py-2"><Link href={`/o/${o.id}`} className="font-medium hover:underline">{o.title}</Link></td>
                  {cols.map((p) => (
                    <td key={p.id} className="max-w-56 truncate px-3 py-2 text-muted-foreground">
                      {p.kind === 'object'
                        ? (links.get(o.id)?.get(p.id) ?? []).map((x, i) => <span key={x.id}>{i > 0 && ', '}<Link href={`/o/${x.id}`} className="hover:underline">{x.title}</Link></span>)
                        : p.kind === 'url' && o.props[p.id]
                          ? <a href={String(o.props[p.id])} target="_blank" rel="noreferrer" className="hover:underline">{showValue(p.kind, o.props[p.id])}</a>
                          : showValue(p.kind, o.props[p.id])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section aria-labelledby="properties-h" id="properties" className="mt-10 max-w-2xl">
        <h2 id="properties-h" className={h2}>Properties of every {t.name.toLowerCase()}</h2>
        {props.length > 0 && (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card" aria-label="Properties">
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

      <section aria-labelledby="type-h" className="mt-10 max-w-2xl">
        <h2 id="type-h" className={h2}>Type</h2>
        <form action={editType} className="grid gap-3 sm:grid-cols-[5rem_1fr_1fr_8rem_auto] sm:items-end">
          <input type="hidden" name="id" value={t.id} />
          <div className="space-y-1.5"><Label htmlFor="e-icon">Icon</Label><Input id="e-icon" name="icon" defaultValue={t.icon} maxLength={8} /></div>
          <div className="space-y-1.5"><Label htmlFor="e-name">Name</Label><Input id="e-name" name="name" defaultValue={t.name} required maxLength={60} /></div>
          <div className="space-y-1.5"><Label htmlFor="e-plural">Plural</Label><Input id="e-plural" name="plural" defaultValue={t.plural} maxLength={60} /></div>
          <div className="space-y-1.5"><Label htmlFor="e-color">Colour</Label>
            <select id="e-color" name="color" defaultValue={t.color} className={select}>{GOAL_COLORS.map((c, i) => <option key={c.name} value={i}>{c.name}</option>)}</select>
          </div>
          <Button type="submit" variant="outline">Save type</Button>
        </form>
        <form action={deleteType} className="mt-4">
          <input type="hidden" name="id" value={t.id} />
          <Button type="submit" variant="ghost" className="text-muted-foreground hover:text-destructive" disabled={objects.length > 0}
            title={objects.length > 0 ? 'Only an empty type can be deleted' : undefined}>Delete type</Button>
        </form>
      </section>
    </div>
  );
}
