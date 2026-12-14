import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { listGoals, listWorkspaces, tasksOfObject, today } from '@/lib/db';
import { allObjectRefs, backlinks, getObject, listProperties, listTypes, outgoing } from '@/lib/objects';
import { choices } from '@/lib/object-logic';
import { goalColor } from '@/lib/goals';
import { addTask } from '../../actions';
import { deleteObject, saveObject } from '../../objects/actions';
import { ObjectPicker } from '../../objects/object-picker';
import TaskRow from '../../task-row';

export const dynamic = 'force-dynamic';

const select = 'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm';
const h2 = 'mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground';

export default async function ObjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const [{ id }, { error, saved }] = await Promise.all([params, searchParams]);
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
  const propName = new Map((await listProperties()).map((p) => [p.id, p.name]));

  return (
    <>
      <Link href={`/types/${type.id}`} className="text-sm text-muted-foreground hover:text-foreground">← {type.plural}</Link>
      <form action={saveObject} className="mt-4 space-y-5">
        <input type="hidden" name="id" value={o.id} />
        <div className="flex items-center gap-3">
          <span aria-hidden="true" title={type.name} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-2xl ${goalColor(type.color).soft} dark:bg-muted`}>{type.icon || '•'}</span>
          <Input name="title" required defaultValue={o.title} aria-label={`${type.name} name`} maxLength={300}
            className="h-auto min-w-0 flex-1 border-0 bg-transparent px-0 text-3xl font-bold tracking-tight shadow-none focus-visible:ring-0 md:text-3xl dark:bg-transparent" />
        </div>
        <p className="-mt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground" data-testid="object-type">{type.name}</p>
        {error === 'title' && <p role="alert" className="text-sm text-destructive">It needs a name.</p>}
        {saved && <p role="status" className="text-sm text-muted-foreground">Saved.</p>}

        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-[9rem_1fr] sm:items-center">
          {props.map((p) => {
            const v = o.props[p.id];
            const fid = `p-${p.id}`;
            return (
              <div key={p.id} className="contents" data-prop={p.name}>
                {p.kind === 'object' ? <span className="text-sm font-medium text-muted-foreground">{p.name}</span> : <Label htmlFor={fid} className="text-muted-foreground">{p.name}</Label>}
                {p.kind === 'object' ? (
                  <ObjectPicker name={`r:${p.id}`} label={p.name} initial={out.get(p.id) ?? []} objects={all} types={clientTypes} target={p.options || undefined} exclude={o.id} />
                ) : p.kind === 'checkbox' ? (
                  <input type="checkbox" id={fid} name={`p:${p.id}`} defaultChecked={!!v} className="h-4 w-4 justify-self-start" />
                ) : p.kind === 'select' ? (
                  <select id={fid} name={`p:${p.id}`} defaultValue={String(v ?? '')} className={select}>
                    <option value="">—</option>
                    {choices(p.options).map((c) => <option key={c}>{c}</option>)}
                  </select>
                ) : (
                  <Input id={fid} name={`p:${p.id}`} defaultValue={v === null || v === undefined ? '' : String(v)}
                    type={p.kind === 'date' ? 'date' : p.kind === 'number' ? 'number' : 'text'} step={p.kind === 'number' ? 'any' : undefined}
                    inputMode={p.kind === 'url' ? 'url' : undefined} placeholder={p.kind === 'url' ? 'example.com' : undefined} />
                )}
              </div>
            );
          })}
          <span className="text-sm font-medium text-muted-foreground">Related</span>
          <div><ObjectPicker name="related" label="Related objects" initial={out.get('') ?? []} objects={all} types={clientTypes} exclude={o.id} /></div>
          <Label htmlFor="o-ws" className="text-muted-foreground">Workspace</Label>
          <select id="o-ws" name="workspace_id" defaultValue={o.workspace_id} className={select}>
            {wsList.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="o-notes">Notes</Label>
          <Textarea id="o-notes" name="notes" defaultValue={o.notes} rows={10} aria-describedby="o-notes-hint" />
          <p id="o-notes-hint" className="text-xs text-muted-foreground">Type <code className="rounded bg-muted px-1">/person/Julie/</code> to create or link an object; it shows up under Related.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="submit">Save</Button>
          <Button variant="outline" nativeButton={false} render={<Link href={`/types/${type.id}`} />}>Back</Button>
        </div>
      </form>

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
