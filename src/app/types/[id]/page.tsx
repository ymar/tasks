import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Settings2 } from 'lucide-react';
import { duplicateGroups, getType, getTypeView, listObjects, listProperties, outgoingMany, type Obj, type ObjectProperty } from '@/lib/objects';
import { mergeAction } from '../../objects/actions';
import { choices, isBookCover, isPicture, showValue } from '@/lib/object-logic';
import { applyView, paramsFromQuery, parseView, viewInParams } from '@/lib/object-view';
import { currentScope } from '@/lib/scope';
import { AVEVA_TYPE, ensureAvevaObjects } from '@/lib/aveva';
import { goalColor } from '@/lib/goals';
import { NewObjectButton } from '../../objects/new-object';
import { MarkdownDrop } from '../../objects/markdown-drop';
import { EnrichButton } from '../../objects/enrich-button';
import { MergeAllButton } from '../../objects/merge-all-button';
import { ViewToolbar } from '../../objects/view-toolbar';
import { ObjectMenu, SelectAllBox, SelectBox, Selection } from '../../objects/object-actions';

export const dynamic = 'force-dynamic';


type SP = Record<string, string | string[] | undefined>;

/** "Jaco van Staden" → "JS": first and last word, letters only. */
const initials = (name: string) => {
  const w = name.split(/\s+/).map((x) => x.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);
  return ((w[0]?.[0] ?? '') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
};

export default async function TypePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const { id } = await params;
  const sp = await searchParams;
  const t = await getType(id);
  if (!t) notFound();
  // AVEVA publications come from the docs library: add any that are new before listing.
  if (id === AVEVA_TYPE) await ensureAvevaObjects();
  const scope = await currentScope();
  const [objects, props, links, dupes] = await Promise.all([listObjects(id, scope), listProperties(id), outgoingMany(id), duplicateGroups(id, scope)]);
  // A "Cover" or "Image" URL shows as a thumbnail by the name, not as a column. Covers are book-shaped,
  // images (product photos) square and shown whole.
  const cover = props.find(isPicture);
  const bookish = !!cover && isBookCover(cover);
  const cols = props.filter((p) => p !== cover).slice(0, 6);
  // Sort, filters and layout: from the URL, else as this type was last left.
  const view = parseView(viewInParams(sp) ? sp : paramsFromQuery(await getTypeView(id)));
  const shown = applyView(objects, view, props, links);
  const toolbarProps = props.filter((p) => p !== cover).map((p) => ({
    id: p.id, name: p.name, kind: p.kind,
    choices: p.kind === 'select' ? choices(p.options) : [],
    targets: p.kind === 'object'
      ? [...new Map(objects.flatMap((o) => links.get(o.id)?.get(p.id) ?? []).map((x) => [x.id, { id: x.id, title: x.title }])).values()].sort((a, b) => a.title.localeCompare(b.title))
      : [],
  }));
  const cell = (o: Obj, p: ObjectProperty) =>
    p.kind === 'object'
      ? (links.get(o.id)?.get(p.id) ?? []).map((x, i) => <span key={x.id}>{i > 0 && ', '}<Link href={`/o/${x.id}`} className="hover:underline">{x.title}</Link></span>)
      : p.kind === 'url' && o.props[p.id]
        ? <a href={String(o.props[p.id])} target="_blank" rel="noreferrer" className="hover:underline">{showValue(p.kind, o.props[p.id])}</a>
        : showValue(p.kind, o.props[p.id]);
  const thumb = (o: Obj, cls: string) => cover && (o.props[cover.id]
    ? <img src={String(o.props[cover.id])} alt="" loading="lazy" referrerPolicy="no-referrer" className={`${cls} shrink-0 ${bookish ? 'bg-muted object-cover' : 'bg-white object-contain'}`} />
    : <span aria-hidden="true" className={`${cls} flex shrink-0 items-center justify-center bg-muted text-muted-foreground`}>{cls.includes('aspect') ? t.icon : ''}</span>);
  // The first two filled properties, for list rows and gallery cards.
  const summary = (o: Obj) => cols.filter((p) => p.kind !== 'object' ? o.props[p.id] !== undefined && o.props[p.id] !== null && o.props[p.id] !== '' : (links.get(o.id)?.get(p.id) ?? []).length).slice(0, 2);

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
      {bookish && objects.length > 0 && <div className="mt-3"><EnrichButton typeId={t.id} plural={t.plural} /></div>}

      {objects.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
          No {t.plural.toLowerCase()} yet. Press <kbd className="rounded border border-border px-1 text-[11px]">Ctrl ⇧ N</kbd>, or type <code className="rounded bg-muted px-1">/{t.name.toLowerCase()}/Name/</code> in a task.
        </p>
      ) : (
        <>
          <div className="mt-4"><ViewToolbar typeId={t.id} view={view} props={toolbarProps} shown={shown.length} total={objects.length} /></div>
          <Selection ids={shown.map((o) => o.id)} plural={t.plural}>
          {shown.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-border px-6 py-8 text-center text-sm text-muted-foreground">No {t.plural.toLowerCase()} match.</p>
          ) : view.layout === 'gallery' ? (
            <ul aria-label={t.plural} data-layout="gallery" className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {shown.map((o) => (
                <li key={o.id} data-object={o.id} className="group relative overflow-hidden rounded-xl border border-border bg-card">
                  {/* Checkbox and menu sit on the picture or avatar band, never on the name; on a big screen they show on hover. */}
                  <SelectBox id={o.id} title={o.title} reveal className="absolute top-2 left-2 z-[1]" />
                  <ObjectMenu id={o.id} title={o.title} className="absolute top-1.5 right-1.5 z-[1] rounded-md bg-background/80 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100" />
                  <Link href={`/o/${o.id}`} className="block hover:bg-muted/40">
                    {cover ? thumb(o, `${bookish ? 'aspect-[2/3]' : 'aspect-square'} w-full text-3xl`) : (
                      <div aria-hidden="true" data-avatar className={`flex h-24 items-center justify-center ${goalColor(t.color).soft} dark:bg-muted/60`}>
                        <span className={`flex h-14 w-14 items-center justify-center rounded-full bg-background/70 text-lg font-semibold tracking-wide ${goalColor(t.color).text} dark:text-foreground`}>
                          {initials(o.title) || t.icon}
                        </span>
                      </div>
                    )}
                    <div className="space-y-0.5 p-2.5">
                      <p className="line-clamp-2 text-sm font-medium">{o.title}</p>
                      {summary(o).map((p) => <p key={p.id} className="truncate text-xs text-muted-foreground">{p.kind === 'object' ? (links.get(o.id)?.get(p.id) ?? []).map((x) => x.title).join(', ') : showValue(p.kind, o.props[p.id])}</p>)}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : view.layout === 'list' ? (
            <ul aria-label={t.plural} data-layout="list" className="mt-3 divide-y divide-border rounded-xl border border-border bg-card">
              {shown.map((o) => (
                <li key={o.id} data-object={o.id} className="flex items-center gap-3 px-3.5 py-2 text-sm">
                  <SelectBox id={o.id} title={o.title} />
                  {thumb(o, bookish ? 'h-8 w-6 rounded-sm' : 'h-8 w-8 rounded-sm')}
                  <Link href={`/o/${o.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{o.title}</Link>
                  <span className="hidden max-w-[50%] truncate text-xs text-muted-foreground sm:block">
                    {summary(o).map((p, i) => <span key={p.id}>{i > 0 && ' · '}{cell(o, p)}</span>)}
                  </span>
                  <ObjectMenu id={o.id} title={o.title} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full text-sm" aria-label={t.plural} data-layout="table">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th scope="col" className="w-8 py-2 pl-3.5"><SelectAllBox /></th>
                    <th scope="col" className="px-2 py-2 font-medium">Name</th>
                    {cols.map((p) => <th key={p.id} scope="col" className="px-3 py-2 font-medium">{p.name}</th>)}
                    <th scope="col" className="w-10"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {shown.map((o) => (
                    <tr key={o.id} data-object={o.id}>
                      <td className="py-2 pl-3.5"><SelectBox id={o.id} title={o.title} /></td>
                      <td className="max-w-72 truncate px-2 py-2">
                        <Link href={`/o/${o.id}`} className="flex items-center gap-2.5 font-medium hover:underline">
                          {thumb(o, bookish ? 'h-10 w-7 rounded-sm' : 'h-10 w-10 rounded-sm')}
                          <span className="truncate">{o.title}</span>
                        </Link>
                      </td>
                      {cols.map((p) => <td key={p.id} className="max-w-56 truncate px-3 py-2 text-muted-foreground">{cell(o, p)}</td>)}
                      <td className="py-1 pr-2 text-right"><ObjectMenu id={o.id} title={o.title} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </Selection>
        </>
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
