import { Problem } from "../errors.ts";

const MAX_BYTES = 1_500_000;
const MAX_TEXT = 12_000;

/** Reads a public web page as text, for the assistant to learn about a business. */
export async function readWebsite(address: string): Promise<string> {
  let url = publicUrl(address);
  let response: Response | undefined;
  for (let hop = 0; hop < 5; hop++) {
    response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(12_000),
      headers: { "user-agent": "Mozilla/5.0 (compatible; Inhouse)", accept: "text/html" },
    });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) break;
    url = publicUrl(new URL(location, url).href);
  }
  if (!response?.ok) throw new Problem(`${url.host} answered ${response?.status ?? "nothing"}.`);
  if (!/html|text/.test(response.headers.get("content-type") ?? ""))
    throw new Problem(`${url.host} is not a web page.`);

  const text: string[] = [];
  const facts: string[] = [];
  const links = new Map<string, string>();
  let silent = 0;
  let size = 0;
  const page = new HTMLRewriter()
    .on("script, style, noscript, svg, template, iframe", {
      element(element) {
        silent++;
        element.onEndTag(() => void silent--);
      },
    })
    .on("title", { text: (chunk) => void (chunk.text.trim() && facts.push(`Title: ${chunk.text.trim()}`)) })
    .on("meta", {
      element(element) {
        const name = element.getAttribute("name") ?? element.getAttribute("property") ?? "";
        const content = element.getAttribute("content");
        if (content && /^(description|theme-color|og:site_name|og:description)$/i.test(name))
          facts.push(`${name}: ${content}`);
      },
    })
    .on("html", {
      element: (element) => void facts.push(`Language: ${element.getAttribute("lang") ?? "unknown"}`),
    })
    .on("a[href]", {
      element(element) {
        try {
          const link = new URL(element.getAttribute("href") ?? "", url);
          if (link.host === url.host && links.size < 30) links.set(link.pathname, link.href);
        } catch {}
      },
    })
    .on("h1, h2, h3, p, li, td, th, button, br, div, section", { element: () => void text.push("\n") })
    .on("body *", {
      text(chunk) {
        if (!silent && chunk.text.trim()) text.push(chunk.text);
      },
    })
    .transform(response);

  const reader = (page.body as ReadableStream<Uint8Array>).getReader();
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
  }
  void reader.cancel().catch(() => {});

  const body = text
    .join("")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim()
    .slice(0, MAX_TEXT);
  return [
    `Address: ${url.href}`,
    ...new Set(facts),
    "",
    body || "The page has no readable text.",
    "",
    "Pages on this site:",
    ...links.values(),
  ].join("\n");
}

/** Only public addresses by name. Workers cannot reach private networks, this keeps local development the same. */
export function publicUrl(address: string): URL {
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(address) ? address : `https://${address}`);
  } catch {
    throw new Problem(`"${address}" is not a web address.`);
  }
  const named = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+$/i.test(url.hostname);
  if (
    !/^https?:$/.test(url.protocol) ||
    !named ||
    /\.(local|internal|localhost|test|lan|home|arpa)$/i.test(url.hostname) ||
    url.port ||
    url.username ||
    url.password
  )
    throw new Problem(`"${address}" is not a public web address.`);
  return url;
}
