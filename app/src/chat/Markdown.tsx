import type { ReactNode } from "react";

/**
 * The small part of Markdown that replies use, turned into elements directly.
 * Anything it does not know stays plain text, so a reply can never add markup of its own.
 */
export function Markdown({ text }: { text: string }) {
  return <div className="grid gap-2 [overflow-wrap:anywhere]">{blocks(text.split("\n"))}</div>;
}

const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const FENCE = /^\s*```/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;

function blocks(lines: string[]): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  while (at < lines.length) {
    const line = lines[at] as string;
    const key = at;
    const until = (test: (line: string) => boolean) => {
      const start = at;
      while (at < lines.length && !test(lines[at] as string)) at++;
      return lines.slice(start, at);
    };

    if (!line.trim() || RULE.test(line)) {
      at++;
    } else if (FENCE.test(line)) {
      at++;
      const code = until((l) => FENCE.test(l));
      at++;
      out.push(
        <pre key={key} className="overflow-x-auto rounded-m bg-surface p-2.5 text-sm dark:bg-raised">
          <code>{code.join("\n")}</code>
        </pre>,
      );
    } else if (HEADING.test(line)) {
      at++;
      const [, , title = ""] = HEADING.exec(line) ?? [];
      out.push(
        <h3 key={key} className="mt-1 font-semibold">
          {inline(title)}
        </h3>,
      );
    } else if (ITEM.test(line)) {
      out.push(<List key={key} lines={until((l) => !l.trim() || !(ITEM.test(l) || /^\s{2,}/.test(l)))} />);
    } else if (
      line.includes("|") &&
      TABLE_RULE.test(lines[at + 1] ?? "") &&
      (lines[at + 1] ?? "").includes("-")
    ) {
      const [head = "", , ...rows] = until((l) => !l.includes("|"));
      out.push(<TableBlock key={key} head={cells(head)} rows={rows.map(cells)} />);
    } else if (/^\s*>/.test(line)) {
      const quoted = until((l) => !/^\s*>/.test(l)).map((l) => l.replace(/^\s*>\s?/, ""));
      out.push(
        <blockquote key={key} className="grid gap-2 rounded-m bg-surface px-3 py-2 dark:bg-raised">
          {blocks(quoted)}
        </blockquote>,
      );
    } else {
      const text = until(
        (l) => !l.trim() || FENCE.test(l) || HEADING.test(l) || ITEM.test(l) || /^\s*>/.test(l),
      );
      out.push(
        <p key={key} className="whitespace-pre-line">
          {inline(text.join("\n"))}
        </p>,
      );
    }
  }
  return out;
}

function List({ lines }: { lines: string[] }) {
  const base = ITEM.exec(lines[0] ?? "")?.[1]?.length ?? 0;
  const items: { text: string; nested: string[] }[] = [];
  for (const line of lines) {
    const found = ITEM.exec(line);
    if (found && (found[1] as string).length <= base + 1)
      items.push({ text: found[3] as string, nested: [] });
    else items.at(-1)?.nested.push(line);
  }
  const Tag = /^\s*\d/.test(lines[0] ?? "") ? "ol" : "ul";
  return (
    <Tag className={Tag === "ol" ? "grid list-decimal gap-1 pl-4.5" : "grid list-disc gap-1 pl-4"}>
      {items.map((item, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: items only ever grow at the end
        <li key={index} className="pl-0.5 marker:text-muted">
          {inline(item.text)}
          {item.nested.length > 0 && <div className="mt-1.5 grid gap-1.5">{blocks(dedent(item.nested))}</div>}
        </li>
      ))}
    </Tag>
  );
}

function dedent(lines: string[]) {
  const depth = Math.min(...lines.map((line) => line.search(/\S|$/)));
  return lines.map((line) => line.slice(depth));
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

function TableBlock({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="-mx-1 overflow-x-auto rounded-m bg-surface p-1 dark:bg-raised">
      <table className="w-full text-left text-sm">
        <thead>
          <tr>
            {head.map((cell, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: columns have no identity
              <th key={index} className="px-2 py-1 font-semibold">
                {inline(cell)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity
            <tr key={index}>
              {head.map((_, column) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: columns have no identity
                <td key={column} className="px-2 py-1 align-top tabular-nums">
                  {inline(row[column] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const INLINE =
  /(?<code>`[^`]+`)|(?<bold>\*\*(?=\S)[^\n]+?\*\*|__(?=\S)[^\n]+?__)|(?<italic>(?<![\w*])\*(?=[^\s*])[^*\n]+\*|(?<![\w_])_(?=[^\s_])[^_\n]+_(?!\w))|\[(?<label>[^\]\n]+)\]\((?<href>[^)\s]+)\)|(?<bare>https?:\/\/[^\s<>()]+[^\s<>().,;:!?])/g;

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let from = 0;
  for (const found of text.matchAll(INLINE)) {
    const { code, bold, italic, label, href, bare } = found.groups as Record<string, string | undefined>;
    out.push(text.slice(from, found.index));
    from = found.index + found[0].length;
    const key = found.index;
    if (code) {
      out.push(
        <code key={key} className="rounded-[4px] bg-surface dark:bg-raised px-1 py-0.5 text-[0.9em]">
          {code.slice(1, -1)}
        </code>,
      );
    } else if (bold) {
      out.push(
        <strong key={key} className="font-semibold">
          {inline(bold.slice(2, -2))}
        </strong>,
      );
    } else if (italic) {
      out.push(<em key={key}>{inline(italic.slice(1, -1))}</em>);
    } else {
      const to = href ?? bare ?? "";
      const safe = /^(https?:|mailto:|tel:)/i.test(to);
      out.push(
        safe ? (
          <a key={key} href={to} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            {label ?? bare}
          </a>
        ) : (
          (label ?? to)
        ),
      );
    }
  }
  out.push(text.slice(from));
  return out;
}
