import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyArea } from "@/components/copy";
import { allDocs, type Doc, findDoc, renderMarkdown } from "@/lib/docs";
import { REPO } from "@/lib/site";

type Props = PageProps<"/docs/[slug]">;

export const dynamicParams = false;

export function generateStaticParams() {
  return allDocs().map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const found = findDoc(slug);
  if (!found) return {};
  const { title, description } = found.doc;
  return {
    title,
    description,
    alternates: { canonical: `/docs/${slug}`, types: { "text/markdown": `/docs/${slug}.md` } },
    openGraph: {
      type: "article",
      siteName: "Inhouse",
      title,
      description,
      images: {
        url: "/opengraph-image.jpg",
        width: 1200,
        height: 630,
        alt: "Software for one bike shop, made with Inhouse",
      },
    },
  };
}

export default async function DocPage({ params }: Props) {
  const { slug } = await params;
  const found = findDoc(slug);
  if (!found) notFound();
  const { doc, docs, previous, next } = found;
  return (
    <div className="docs">
      <nav className="docs-nav" aria-label="Docs">
        <Pages docs={docs} current={slug} />
      </nav>
      <details className="docs-menu">
        <summary>All docs</summary>
        <nav aria-label="Docs">
          <Pages docs={docs} current={slug} />
        </nav>
      </details>
      <main id="main">
        <article>
          <h1>{doc.title}</h1>
          {doc.description && <p className="lead">{doc.description}</p>}
          <CopyArea className="prose">
            <div dangerouslySetInnerHTML={{ __html: renderMarkdown(doc.body) }} />
          </CopyArea>
        </article>
        <p className="docs-source">
          <a href={`${REPO}/edit/main/docs/${slug}.md`}>Edit on GitHub</a>
          <a href={`/docs/${slug}.md`}>View as Markdown</a>
        </p>
        <nav className="docs-turn" aria-label="Previous and next page">
          {previous && (
            <Link href={`/docs/${previous.slug}`} rel="prev">
              <span>Previous</span>
              {previous.title}
            </Link>
          )}
          {next && (
            <Link href={`/docs/${next.slug}`} rel="next">
              <span>Next</span>
              {next.title}
            </Link>
          )}
        </nav>
      </main>
    </div>
  );
}

function Pages({ docs, current }: { docs: Doc[]; current: string }) {
  return (
    <ul>
      {docs.map(({ slug, title }) => (
        <li key={slug}>
          <Link href={`/docs/${slug}`} aria-current={slug === current ? "page" : undefined}>
            {title}
          </Link>
        </li>
      ))}
    </ul>
  );
}
