import Link from 'next/link';
import { notFound } from 'next/navigation';
import { marked } from 'marked';
import { ExternalLink } from 'lucide-react';
import { avevaObjectId, getAvevaTopic } from '@/lib/aveva';
import { getObject } from '@/lib/objects';

export const dynamic = 'force-dynamic';

/** AVEVA's Markdown to HTML. Raw HTML in it is shown as text, and script links are dropped. */
function render(md: string): string {
  const escaped = md.replace(/&(?![a-z#0-9]+;)/gi, '&amp;').replace(/</g, '&lt;');
  const html = marked.parse(escaped, { async: false, gfm: true }) as string;
  return html
    .replace(/href="\s*(?:javascript|data|vbscript):[^"]*"/gi, 'href="#"')
    .replace(/<a href="https?:\/\//g, '<a target="_blank" rel="noreferrer" href="https://');
}

/** One AVEVA documentation topic, read from the aveva-docs library. */
export default async function AvevaTopicPage({ params }: { params: Promise<{ slug: string; page: string }> }) {
  const { slug, page } = await params;
  const topic = await getAvevaTopic(`${slug}/${page}`).catch(() => null);
  if (!topic) notFound();
  const pub = await getObject(avevaObjectId(slug));
  // The body starts with its own "# Title"; the page heading already shows it.
  const body = topic.body.replace(/^#\s+.*\n+/, '');
  const trail = topic.path.split(' > ').slice(1);
  return (
    <article>
      <nav className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground" aria-label="Breadcrumb">
        {pub ? <Link href={`/o/${pub.id}`} className="hover:text-foreground">📘 {pub.title}</Link> : <span>📘 {topic.publication_title}</span>}
        {trail.map((t, i) => <span key={i}>› {t}</span>)}
      </nav>
      <h1 className="mt-3 text-3xl font-bold tracking-tight">{topic.title}</h1>
      <p className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
        <a href={topic.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-foreground">
          <ExternalLink aria-hidden="true" className="h-3 w-3" />docs.aveva.com
        </a>
        {topic.updated_at && <span>Updated {topic.updated_at.slice(0, 10)}</span>}
      </p>
      <div data-topic-body className="prose-notes prose-aveva mt-6 text-[15px] leading-relaxed" dangerouslySetInnerHTML={{ __html: render(body) }} />
    </article>
  );
}
