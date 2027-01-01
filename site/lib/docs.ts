import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { Marked } from "marked";
import { REPO } from "./site";

const RAW = "https://raw.githubusercontent.com/superuserkalo/inhouse/main/docs/";
const FOLDER = path.join(process.cwd(), "..", "docs");

export interface Doc {
  slug: string;
  title: string;
  description: string;
  order: number;
  /** The Markdown without its frontmatter. */
  body: string;
}

/** Every Markdown file in the repository's docs folder, in reading order. */
export function allDocs(): Doc[] {
  return readdirSync(FOLDER)
    .filter((file) => file.endsWith(".md"))
    .map((file) => {
      const { data, content } = matter(readFileSync(path.join(FOLDER, file), "utf8"));
      const slug = file.slice(0, -3);
      return {
        slug,
        title: String(data.title ?? content.match(/^# (.+)$/m)?.[1] ?? slug),
        description: String(data.description ?? ""),
        order: Number(data.order ?? 1000),
        body: content.trim(),
      };
    })
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
}

export function findDoc(slug: string) {
  const docs = allDocs();
  const index = docs.findIndex((doc) => doc.slug === slug);
  if (index === -1) return null;
  return { doc: docs[index] as Doc, previous: docs[index - 1], next: docs[index + 1], docs };
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** `deploy.md#keys` points at another page here; `../app/x.ts` points at the file on GitHub. */
function resolveLink(href: string) {
  if (/^([a-z]+:|#|\/)/i.test(href)) return href;
  const page = href.match(/^(?:\.\/)?([^/]+)\.md(#.*)?$/);
  if (page) return `/docs/${page[1]}${page[2] ?? ""}`;
  return new URL(href, `${REPO}/blob/main/docs/`).href;
}

export function renderMarkdown(body: string) {
  const used = new Map<string, number>();
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth, text }) {
        const inner = this.parser.parseInline(tokens);
        if (depth === 1) return `<h1>${inner}</h1>\n`;
        const base =
          text
            .toLowerCase()
            .replace(/[^\p{L}\p{N}\s-]/gu, "")
            .trim()
            .replace(/\s+/g, "-") || "section";
        const count = used.get(base) ?? 0;
        used.set(base, count + 1);
        const id = count ? `${base}-${count}` : base;
        return `<h${depth} id="${id}"><a class="anchor" href="#${id}">${inner}</a></h${depth}>\n`;
      },
      code({ text, lang }) {
        const label = lang ? ` data-lang="${escapeHtml(lang)}"` : "";
        return `<div class="code"${label}><pre tabindex="0"><code>${escapeHtml(text)}</code></pre><button type="button" class="copy" data-copy>Copy</button></div>\n`;
      },
      table(token) {
        const cell = (tag: string, tokens: (typeof token.header)[number]["tokens"], align: string | null) =>
          `<${tag}${align ? ` style="text-align:${align}"` : ""}>${this.parser.parseInline(tokens)}</${tag}>`;
        const head = token.header.map((c) => cell("th", c.tokens, c.align)).join("");
        const rows = token.rows
          .map((row) => `<tr>${row.map((c) => cell("td", c.tokens, c.align)).join("")}</tr>`)
          .join("");
        return `<div class="table" tabindex="0"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>\n`;
      },
      link({ href, title, tokens }) {
        const hint = title ? ` title="${escapeHtml(title)}"` : "";
        return `<a href="${escapeHtml(resolveLink(href))}"${hint}>${this.parser.parseInline(tokens)}</a>`;
      },
      image({ href, title, text }) {
        const src = new URL(href, RAW).href;
        return `<img src="${escapeHtml(src)}" alt="${escapeHtml(text)}"${title ? ` title="${escapeHtml(title)}"` : ""} loading="lazy">`;
      },
    },
  });
  // The page prints the title itself, from the frontmatter.
  return marked.parse(body.replace(/^# .+\n/, ""), { async: false });
}
