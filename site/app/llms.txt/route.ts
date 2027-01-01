import { allDocs } from "@/lib/docs";
import { DESCRIPTION, REPO, SITE_URL } from "@/lib/site";

export const dynamic = "force-static";

export function GET() {
  const pages = allDocs().map(
    ({ slug, title, description }) => `- [${title}](${SITE_URL}/docs/${slug}.md): ${description}`,
  );
  const text = [
    "# Inhouse",
    `> ${DESCRIPTION}`,
    "## Docs",
    pages.join("\n"),
    "## Source",
    `- [GitHub repository](${REPO}): the code, under the MIT licence`,
  ].join("\n\n");
  return new Response(`${text}\n`, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
