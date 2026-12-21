import Link from 'next/link';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AvevaUnavailable, avevaTopics, searchAveva } from '@/lib/aveva';

const h2 = 'mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground';
const PAGE = 60;
/** "Application Server > Galaxy > Deploy" without the publication itself. */
const trail = (path: string) => path.split(' > ').slice(1).join(' › ');
export const topicHref = (id: string) => `/aveva/${id}`;

/**
 * The topics of one AVEVA publication on its object page: a search box over its text, and
 * otherwise the topics in table-of-contents order, a page at a time. Read from the aveva-docs library.
 */
export async function AvevaTopicsSection({ objectId, slug, q, from }: { objectId: string; slug: string; q: string; from: number }) {
  let body: React.ReactNode;
  try {
    if (q.trim()) {
      const hits = await searchAveva({ query: q, publication: slug, limit: 25 });
      body = hits.length === 0 ? (
        <p className="text-sm text-muted-foreground">No topics match “{q}”.</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" aria-label="Matching topics">
          {hits.map((h) => (
            <li key={h.id} className="px-3 py-2 text-sm" data-topic={h.title}>
              <Link href={topicHref(h.id)} className="font-medium hover:underline">{h.title}</Link>
              {trail(h.path) && <span className="ml-2 text-xs text-muted-foreground">{trail(h.path)}</span>}
              <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{h.snippet.replace(/\*\*/g, '')}</p>
            </li>
          ))}
        </ul>
      );
    } else {
      const { total, topics } = await avevaTopics(slug, PAGE, from);
      body = total === 0 ? (
        <p className="text-sm text-muted-foreground">No topics of this publication are in the library yet.</p>
      ) : (
        <>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" aria-label="Topics">
            {topics.map((t) => (
              <li key={t.id} className="flex items-baseline gap-2 px-3 py-1.5 text-sm" data-topic={t.title}>
                <Link href={topicHref(t.id)} className="min-w-0 truncate hover:underline">{t.title}</Link>
                {trail(t.path) && <span className="min-w-0 truncate text-xs text-muted-foreground">{trail(t.path)}</span>}
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
            <span>{from + 1}–{from + topics.length} of {total.toLocaleString('en')}</span>
            {from > 0 && <Link href={`/o/${objectId}?from=${Math.max(0, from - PAGE)}#aveva-topics`} className="hover:text-foreground">← Previous</Link>}
            {from + PAGE < total && <Link href={`/o/${objectId}?from=${from + PAGE}#aveva-topics`} className="hover:text-foreground">Next →</Link>}
          </div>
        </>
      );
    }
  } catch (e) {
    if (!(e instanceof AvevaUnavailable)) throw e;
    body = <p className="text-sm text-muted-foreground">{e.message}</p>;
  }
  return (
    <section aria-labelledby="aveva-topics-h" id="aveva-topics" className="mt-10">
      <h2 id="aveva-topics-h" className={h2}>Topics</h2>
      <form action={`/o/${objectId}`} method="get" className="mb-2 flex gap-2">
        <Input name="q" defaultValue={q} type="search" autoComplete="off" aria-label="Search this publication" placeholder="Search this publication… e.g. “redundant engine”" className="h-8 min-w-0 flex-1" />
        <Button type="submit" variant="outline" size="sm"><Search aria-hidden="true" className="h-3.5 w-3.5" />Search</Button>
        {q && <Link href={`/o/${objectId}#aveva-topics`} className="self-center text-xs text-muted-foreground hover:text-foreground">Clear</Link>}
      </form>
      {body}
    </section>
  );
}
