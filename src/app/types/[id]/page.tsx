import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Settings2 } from 'lucide-react';
import { duplicateGroups, getType, listObjects, listProperties, outgoingMany } from '@/lib/objects';
import { mergeAction } from '../../objects/actions';
import { showValue } from '@/lib/object-logic';
import { currentScope } from '@/lib/scope';
import { goalColor } from '@/lib/goals';
import { NewObjectButton } from '../../objects/new-object';
import { MarkdownDrop } from '../../objects/markdown-drop';
import { EnrichButton } from '../../objects/enrich-button';
import { MergeAllButton } from '../../objects/merge-all-button';

export const dynamic = 'force-dynamic';


export default async function TypePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getType(id);
  if (!t) notFound();
  const scope = await currentScope();
  const [objects, props, links, dupes] = await Promise.all([listObjects(id, scope), listProperties(id), outgoingMany(id), duplicateGroups(id, scope)]);
  // A "Cover" URL shows as a thumbnail by the name, not as a column.
  const cover = props.find((p) => p.kind === 'url' && p.name.toLowerCase() === 'cover');
  const cols = props.filter((p) => p !== cover).slice(0, 6);

  return (
    <div data-wide>
      <Link href="/types" className="text-sm text-muted-foreground hover:text-foreground">← Object types</Link>
      <div className="mt-4 flex items-end justify-between gap-3">
        <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight md:text-4xl">
          <span aria-hidden="true" className={`flex h-10 w-10 items-center justify-center rounded-lg text-2xl ${goalColor(t.color).soft} dark:bg-muted`}>{t.icon || '•'}</span>
          {t.plural}
        </h1>
        <div className="flex items-center gap-2">
          <Link href={`/types/${t.id}/settings`} aria-label={`${t.name} settings`} title="Type settings: name, icon, properties"
            className="flex h-8 items-center gap-1.5 rounded-lg border border-input px-2.5 text-sm hover:bg-muted">
            <Settings2 aria-hidden="true" className="h-4 w-4" /> <span className="hidden sm:inline">Settings</span>
          </Link>
          <NewObjectButton typeId={t.id} label={`New ${t.name.toLowerCase()}`} className="flex h-8 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/80">
            <span aria-hidden="true">+</span> New {t.name.toLowerCase()}
          </NewObjectButton>
        </div>
      </div>

      <div className="mt-6"><MarkdownDrop typeId={t.id} label={t.id === 'book'
        ? 'Drop .epub, .mobi or markdown files to add books, many at once: title, author and description come from the file'
        : `Drop markdown files here to add ${t.plural.toLowerCase()}: title from the first heading, the rest as notes`} /></div>
      {cover && objects.length > 0 && <div className="mt-3"><EnrichButton typeId={t.id} plural={t.plural} /></div>}

      {objects.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
          No {t.plural.toLowerCase()} yet. Press <kbd className="rounded border border-border px-1 text-[11px]">Ctrl ⇧ N</kbd>, or type <code className="rounded bg-muted px-1">/{t.name.toLowerCase()}/Name/</code> in a task.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-xl border border-border bg-card">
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
                  <td className="max-w-72 truncate px-3.5 py-2">
                    <Link href={`/o/${o.id}`} className="flex items-center gap-2.5 font-medium hover:underline">
                      {cover && (o.props[cover.id]
                        ? <img src={String(o.props[cover.id])} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-10 w-7 shrink-0 rounded-sm bg-muted object-cover" />
                        : <span aria-hidden="true" className="h-10 w-7 shrink-0 rounded-sm bg-muted" />)}
                      <span className="truncate">{o.title}</span>
                    </Link>
                  </td>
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

      {dupes.length > 0 && (
        <section aria-labelledby="dupes-h" id="duplicates" className="mt-10 scroll-mt-16">
          <h2 id="dupes-h" className="mb-1 text-base font-semibold tracking-tight">Possible duplicates</h2>
          <p className="mb-3 text-sm text-muted-foreground">Same ISBN, or the same title and author. Merging keeps the first one and moves links, tasks, empty properties and notes over from the other.</p>
          <MergeAllButton typeId={t.id} count={dupes.reduce((n, g) => n + g.length - 1, 0)} />
          <ul className="space-y-2" aria-label="Possible duplicates">
            {dupes.map((g) => (
              <li key={g[0].id} className="rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm" data-dupe-group={g[0].title}>
                <Link href={`/o/${g[0].id}`} className="font-medium hover:underline">{g[0].title}</Link>
                <span className="text-muted-foreground"> · added {g[0].created_at.slice(0, 10)}</span>
                <ul className="mt-1.5 space-y-1">
                  {g.slice(1).map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center gap-2">
                      <Link href={`/o/${o.id}`} className="hover:underline">{o.title}</Link>
                      <span className="text-xs text-muted-foreground">added {o.created_at.slice(0, 10)}</span>
                      <form action={mergeAction} className="ml-auto">
                        <input type="hidden" name="keep" value={g[0].id} />
                        <input type="hidden" name="drop" value={o.id} />
                        <button type="submit" className="rounded-md border border-input px-2 py-0.5 text-xs hover:bg-muted">Merge into the first</button>
                      </form>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
