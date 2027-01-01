import { allDocs, findDoc } from "@/lib/docs";

// Served at /docs/<slug>.md, see the rewrite in next.config.ts.
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return allDocs().map(({ slug }) => ({ slug }));
}

export async function GET(_request: Request, { params }: RouteContext<"/docs-raw/[slug]">) {
  const found = findDoc((await params).slug);
  if (!found) return new Response("Not found", { status: 404 });
  return new Response(`${found.doc.body}\n`, {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
}
