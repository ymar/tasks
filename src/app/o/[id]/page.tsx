import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { listGoals, listWorkspaces, tasksOfObject, today } from '@/lib/db';
import { allObjectRefs, backlinks, getObject, listProperties, listTypes, outgoing } from '@/lib/objects';
import { choices, isBookCover, isPicture, type PropertyKind } from '@/lib/object-logic';
import { AlignLeft, Box, Calendar, Globe, Hash, Layers, Link2, List, Settings2, SquareCheck, type LucideIcon } from 'lucide-react';
import { goalColor } from '@/lib/goals';
import { addTask } from '../../actions';
import { deleteObject, fetchCoverAction, saveObject } from '../../objects/actions';
import { ObjectPicker } from '../../objects/object-picker';
import { MarkdownDrop } from '../../objects/markdown-drop';
import { SaveShortcut } from '../../objects/save-shortcut';
import { NotesField } from '../../objects/notes-field';
import TaskRow from '../../task-row';
import { AVEVA_TYPE, avevaSlug } from '@/lib/aveva';
import { AvevaTopicsSection } from '../../aveva/topics-section';

export const dynamic = 'force-dynamic';

const rowLabel = 'flex h-7 min-w-0 items-center gap-1.5 text-sm text-muted-foreground';
const bareInput = 'h-7 rounded-md border-transparent bg-transparent px-2 text-sm shadow-none hover:bg-muted focus-visible:border-input md:text-sm dark:bg-transparent';
const bareSelect = 'h-7 w-full rounded-md border border-transparent bg-transparent px-1.5 text-sm hover:bg-muted focus-visible:border-input';
const KIND_ICON: Record<PropertyKind, LucideIcon> = { text: AlignLeft, number: Hash, date: Calendar, checkbox: SquareCheck, select: List, url: Globe, object: Box };
const h2 = 'mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground';

export default async function ObjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string; cover?: string; q?: string; from?: string }> }) {
  const [{ id }, { error, saved, cover: coverMsg, q, from }] = await Promise.all([params, searchParams]);
  const o = await getObject(id);
  if (!o) notFound();
  const [types, props, out, back, all, tasks, wsList, goals, t] = await Promise.all([
    listTypes(), listProperties(o.type_id), outgoing(id), backlinks(id), allObjectRefs(), tasksOfObject(id), listWorkspaces(), listGoals(true), today(),
  ]);
  const type = types.find((x) => x.id === o.type_id)!;
  const typeOf = new Map(types.map((x) => [x.id, x]));
  const clientTypes = types.map(({ id, name, plural, icon }) => ({ id, name, plural, icon }));
  const goalMap = new Map(goals.map((g) => [g.id, g]));
  // Backlinks say which property links here: "Weekly standup (Meeting · People)".
  const coverProp = props.find(isPicture);
  const canLookUp = !!coverProp && isBookCover(coverProp);
  const coverUrl = coverProp && o.props[coverProp.id] ? String(o.props[coverProp.id]) : '';
  const propName = new Map((await listProperties()).map((p) => [p.id, p.name]));

  return (
    <>
      <Link href={`/types/${type.id}`} className="text-sm text-muted-foreground hover:text-foreground">← {type.plural}</Link>
      <form id="object-form" action={saveObject} className="mt-4 space-y-4">
        <input type="hidden" name="id" value={o.id} />
        <div className="flex items-start gap-5">
          <div className="min-w-0 flex-1">
        <Link href={`/types/${type.id}`} className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium ${goalColor(type.color).soft} ${goalColor(type.color).text} dark:bg-muted dark:text-foreground`}>
          <span aria-hidden="true">{type.icon || '•'}</span><span data-testid="object-type">{type.name}</span>
        </Link>
        <Link href={`/types/${type.id}/settings#properties`} title={`Edit the properties of every ${type.name.toLowerCase()}`}
          className="ml-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <Settings2 aria-hidden="true" className="h-3.5 w-3.5" />Edit properties
        </Link>
        <Input name="title" required defaultValue={o.title} aria-label={`${type.name} name`} maxLength={300}
          className="mt-1 h-auto border-0 bg-transparent px-0 text-4xl font-bold tracking-tight shadow-none focus-visible:ring-0 md:text-4xl dark:bg-transparent" />
          </div>
          {coverProp && (
            <div className="flex shrink-0 flex-col items-center gap-1">
              {coverUrl
                ? <img src={coverUrl} alt={`${canLookUp ? 'Cover' : 'Picture'} of ${o.title}`} referrerPolicy="no-referrer" className={`rounded-md shadow-sm ${canLookUp ? 'h-36 w-24 bg-muted object-cover' : 'h-32 w-32 bg-white object-contain'}`} data-cover />
                : <span aria-hidden="true" className={`flex items-center justify-center rounded-md bg-muted text-3xl ${canLookUp ? 'h-36 w-24' : 'h-32 w-32'}`}>{type.icon}</span>}
              {canLookUp && <button type="submit" form="cover-form" className="text-xs text-muted-foreground hover:text-foreground">{coverUrl ? 'Find another' : 'Find cover'}</button>}
            </div>
          )}
        </div>
        {coverMsg && <p role="status" className="text-sm text-muted-foreground">{coverMsg === 'found' ? 'Cover found.' : 'No cover found on Open Library or Google Books.'}</p>}
        {error === 'title' && <p role="alert" className="text-sm text-destructive">It needs a name.</p>}

        {/* Properties as compact rows, like Capacities: a quiet label, then the value; fields only show a border on hover or focus. */}
        <div className="mt-3 grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-px text-sm sm:grid-cols-[10rem_minmax(0,1fr)]" data-testid="properties">
          {props.map((p) => {
            const v = o.props[p.id];
            const fid = `p-${p.id}`;
            const Icon = KIND_ICON[p.kind];
            const label = <><Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{p.name}</span></>;
            return (
              <div key={p.id} className="contents" data-prop={p.name}>
                {p.kind === 'object' ? <span className={rowLabel}>{label}</span> : <Label htmlFor={fid} className={`${rowLabel} font-normal`}>{label}</Label>}
                {p.kind === 'object' ? (
                  <ObjectPicker bare name={`r:${p.id}`} label={p.name} initial={out.get(p.id) ?? []} objects={all} types={clientTypes} target={p.options || undefined} exclude={o.id} />
                ) : p.kind === 'checkbox' ? (
                  <span className="flex h-7 items-center px-2"><input type="checkbox" id={fid} name={`p:${p.id}`} defaultChecked={!!v} className="h-4 w-4" /></span>
                ) : p.kind === 'select' ? (
                  <select id={fid} name={`p:${p.id}`} defaultValue={String(v ?? '')} className={bareSelect}>
                    <option value="">Empty</option>
                    {choices(p.options).map((c) => <option key={c}>{c}</option>)}
                  </select>
                ) : (
                  <Input id={fid} name={`p:${p.id}`} defaultValue={v === null || v === undefined ? '' : String(v)} className={bareInput}
                    type={p.kind === 'date' ? 'date' : p.kind === 'number' ? 'number' : 'text'} step={p.kind === 'number' ? 'any' : undefined}
                    inputMode={p.kind === 'url' ? 'url' : undefined} placeholder={p.kind === 'url' ? 'example.com' : 'Empty'} />
                )}
              </div>
            );
          })}
          <span className={rowLabel}><Link2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />Related</span>
          <ObjectPicker bare name="related" label="Related objects" initial={out.get('') ?? []} objects={all} types={clientTypes} exclude={o.id} />
          <Label htmlFor="o-ws" className={`${rowLabel} font-normal`}><Layers aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />Workspace</Label>
          <select id="o-ws" name="workspace_id" defaultValue={o.workspace_id} className={bareSelect}>
            {wsList.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </div>

        <NotesField key={o.updated_at} initial={o.notes} hint={<>Type <code className="rounded bg-muted px-1">/person/Julie/</code> to create or link an object; it shows up under Related.</>} />
        {/* Stays at the bottom of the screen while the form scrolls by: long notes put it far down. */}
        <div data-save-bar className="sticky bottom-0 z-10 -mx-2 flex items-center gap-3 border-t border-border bg-background/95 px-2 py-2.5 backdrop-blur">
          <Button type="submit">Save</Button>
          <kbd className="hidden rounded border border-border px-1 text-[11px] text-muted-foreground sm:inline">Ctrl S</kbd>
          {saved && <span role="status" className="text-sm text-muted-foreground">Saved.</span>}
        </div>
        <SaveShortcut form="object-form" />
      </form>
      {canLookUp && <form id="cover-form" action={fetchCoverAction}><input type="hidden" name="id" value={o.id} /></form>}

      <div className="mt-4"><MarkdownDrop objectId={o.id} label={`Drop a markdown file to add it to the notes of this ${type.name.toLowerCase()}`} /></div>

      {o.type_id === AVEVA_TYPE && avevaSlug(o.id) && (
        <AvevaTopicsSection objectId={o.id} slug={avevaSlug(o.id)!} q={q ?? ''} from={Math.max(0, parseInt(from ?? '0', 10) || 0)} />
      )}

      <section aria-labelledby="o-tasks-h" className="mt-10">
        <h2 id="o-tasks-h" className={h2}>Tasks</h2>
        {tasks.length > 0 && (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" aria-label={`Tasks for ${o.title}`}>
            {tasks.map((x) => <TaskRow key={x.id} task={x} today={t} goal={x.goal_id ? goalMap.get(x.goal_id) : undefined} />)}
          </ul>
        )}
        <form action={addTask} className="mt-2 flex gap-2">
          <input type="hidden" name="object_id" value={o.id} />
          <Input name="title" required autoComplete="off" aria-label={`New task for ${o.title}`} placeholder={`New task for ${o.title}… e.g. “Send agenda friday”`} className="h-8 min-w-0 flex-1" />
          <Button type="submit" variant="outline" size="sm">Add task</Button>
        </form>
      </section>

      <section aria-labelledby="o-back-h" className="mt-10">
        <h2 id="o-back-h" className={h2}>Linked from</h2>
        {back.objects.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing links here yet.</p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" aria-label="Linked from">
            {back.objects.map((b) => {
              const bt = typeOf.get(b.type_id);
              return (
                <li key={`${b.id}-${b.property_id}`} className="flex items-center gap-2 px-3 py-2 text-sm" data-backlink={b.title}>
                  <span aria-hidden="true" className="w-5 text-center">{bt?.icon}</span>
                  <Link href={`/o/${b.id}`} className="min-w-0 flex-1 truncate hover:underline">{b.title}</Link>
                  <span className="shrink-0 text-xs text-muted-foreground">{bt?.name}{b.property_id ? ` · ${propName.get(b.property_id) ?? ''}` : ' · Related'}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <form action={deleteObject} className="mt-8 border-t border-border pt-4">
        <input type="hidden" name="id" value={o.id} />
        <Button variant="ghost" type="submit" className="text-muted-foreground hover:text-destructive">Delete {type.name.toLowerCase()}</Button>
      </form>
    </>
  );
}
