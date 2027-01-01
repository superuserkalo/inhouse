import type { Field, Row, Table } from "@shared/types.ts";
import { type ReactNode, useCallback } from "react";
import { display, number } from "../format.ts";
import { session } from "../runtime.ts";
import { titleField, visibleFields } from "../schema.ts";
import { useLinkTitles } from "../store.ts";
import { Badge } from "../ui/layout.tsx";

/** What one row is called, without looking anything else up. */
export function rowTitle(table: Table, row: Row): string {
  for (const field of [titleField(table), ...visibleFields(table)]) {
    if (field.type === "link" || field.type === "checkbox") continue;
    const text = display(field, row[field.id]);
    if (text) return text;
  }
  return "Untitled";
}

export const findTable = (id: string | undefined) => session().tables.find((t) => t.id === id && !t.hidden);

/** The text a person sees for any field of these rows, with links shown by name. */
export function useCellText(table: Table | null, rows: Row[]) {
  const { linked, loading } = useLinkTitles(table, rows);
  const text = useCallback(
    (field: Field, row: Row): string => {
      if (field.type !== "link") return display(field, row[field.id]);
      const target = findTable(field.table);
      const other = linked(row[field.id]);
      if (other && target) return rowTitle(target, other);
      return row[field.id] && !loading ? "Not available" : "";
    },
    [linked, loading],
  );
  const title = useCallback(
    (row: Row): string => {
      if (!table) return "";
      const field = titleField(table);
      return text(field, row) || rowTitle(table, row);
    },
    [table, text],
  );
  return { text, title, loading };
}

/** One value the way its field type is best read. */
export function CellValue({ field, row, text }: { field: Field; row: Row; text: string }): ReactNode {
  if (!text) return null;
  switch (field.type) {
    case "choice":
      return <Badge>{text}</Badge>;
    case "email":
      return <a href={`mailto:${text}`}>{text}</a>;
    case "phone":
      return <a href={`tel:${text.replace(/[^\d+]/g, "")}`}>{text}</a>;
    case "url":
      return (
        <a href={/^https?:/i.test(text) ? text : `https://${text}`}>
          {text.replace(/^https?:\/\/(www\.)?|\/$/g, "")}
        </a>
      );
    case "checkbox":
      return row[field.id] ? "Yes" : "No";
    default:
      return text;
  }
}

/** "1 repair", "12 repairs". */
export const countOf = (n: number, table: Table) =>
  `${number(n)} ${(n === 1 ? table.singular : table.name).toLowerCase()}`;
