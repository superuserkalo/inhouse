import type { ListQuery, Row, Table, Value } from "@shared/types.ts";
import { type ReactNode, useMemo, useState } from "react";
import { money, number, toNumber } from "../format.ts";
import { ScreenError } from "../runtime.ts";
import { can, type Order, resolveField, resolveTable, toFilters, toOrder, type Where } from "../schema.ts";
import { useList, useReport } from "../store.ts";
import { type Common, cx, dom } from "../ui/base.tsx";
import { Empty, Loading, Problem } from "../ui/layout.tsx";
import { useCellText } from "./cells.tsx";
import { RecordDialog } from "./record-form.tsx";

type AnyRow = Record<string, unknown>;
type Read = string | number | ((row: never) => unknown);

interface LevelsProps extends Common {
  /** A table, or `rows` from useSql or useRows. */
  table?: string;
  rows?: AnyRow[];
  /** What each line is called. The title field of the table by default. */
  label?: Read;
  /** How much there is now. */
  value: Read;
  /** Below this it is too little, for example a reorder point. A field, a number or a function. */
  min?: Read;
  /** Above this it is too much, for example the hours someone has. The bar is full at this value. */
  max?: Read;
  /** Written after the numbers, for example "kg". */
  unit?: string;
  where?: Where;
  order?: Order;
  limit?: number;
  loading?: boolean;
  empty?: ReactNode;
  /** Runs instead of the edit dialog. */
  onOpen?: (row: never) => unknown;
  onClick?: (row: never) => unknown;
}

const NO_ROWS: AnyRow[] = [];

/** Thin bars for how full, how booked or how much is left, with the ones that need attention marked. */
export function Levels(props: LevelsProps) {
  let table: Table | null = null;
  let query: ListQuery | null = null;
  let error: string | null = null;
  const read: Record<string, Read | undefined> = {
    label: props.label,
    value: props.value,
    min: props.min,
    max: props.max,
  };
  let isMoney = false;
  try {
    if (props.table) {
      table = resolveTable(props.table);
      for (const [name, key] of Object.entries(read)) {
        if (typeof key !== "string") continue;
        const field = resolveField(table, key);
        read[name] = field.id;
        if (name === "value") isMoney = field.type === "money";
      }
      query = {
        where: toFilters(table, props.where),
        order: toOrder(table, props.order),
        limit: Math.min(Number(props.limit) || 50, 200),
      };
    } else if (!Array.isArray(props.rows))
      throw new ScreenError('Levels needs table="…" or rows={…}, and value="…" for the number to show.');
    if (read.value === undefined) throw new ScreenError('Levels needs value="…" for the number to show.');
  } catch (caught) {
    if (!(caught instanceof ScreenError)) throw caught;
    error = caught.message;
  }
  useReport(error);
  const list = useList(table, query);
  const rows = (table ? list.rows : props.rows) ?? NO_ROWS;
  const { text, title } = useCellText(table, table ? list.rows : []);
  const [open, setOpen] = useState<string | null>(null);
  const first = useMemo(
    () => Object.keys(rows[0] ?? {}).find((k) => typeof rows[0]?.[k] === "string"),
    [rows],
  );

  if (error) return <Problem error={error} />;
  if (props.loading || list.loading) return <Loading rows={4} />;
  if (list.error && !rows.length) return <Problem error={list.error} retry={list.reload} />;
  if (!rows.length)
    return typeof props.empty === "object" && props.empty ? (
      props.empty
    ) : (
      <Empty title={props.empty ?? "Nothing here yet"} />
    );

  const get = (row: AnyRow, key: Read | undefined) =>
    typeof key === "function" ? key(row as never) : typeof key === "string" ? row[key] : key;
  const amount = (row: AnyRow, key: Read | undefined) => toNumber(get(row, key) as Value);
  const lines = rows.map((row) => {
    const field = table && typeof read.label === "string" ? resolveField(table, read.label) : undefined;
    const name = field
      ? text(field, row as Row)
      : (get(row, read.label) ?? (table ? title(row as Row) : first && row[first]));
    const value = amount(row, read.value) ?? 0;
    const [min, max] = [amount(row, read.min), amount(row, read.max)];
    return { row, name: String(name ?? "Untitled"), value, min, max };
  });
  const highest = Math.max(...lines.map((l) => Math.max(l.value, (l.min ?? 0) * 1.5)), 0) || 1;
  const show = (n: number) => (isMoney ? money(n, { decimals: 0 }) : number(n));
  const unit = props.unit ? ` ${props.unit}` : "";
  const mayOpen = props.onOpen ?? props.onClick ?? (table && can(table, "edit"));
  const openRow = (row: AnyRow) =>
    props.onOpen || props.onClick ? (props.onOpen ?? props.onClick)?.(row as never) : setOpen(String(row.id));

  return (
    <>
      <ul
        {...dom(props)}
        className={cx("-mx-2 grid grid-cols-[fit-content(45%)_minmax(3.5rem,1fr)_auto]", props.className)}
      >
        {lines.map(({ row, name, value, min, max }, index) => {
          const low = min !== null && value < min;
          const over = max !== null && value > max;
          const inside = (
            <>
              <span className="truncate">{name}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-raised">
                <span
                  className={cx(
                    "block h-full rounded-full",
                    low ? "tone-amber bg-[var(--tone)]" : over ? "tone-red bg-[var(--tone)]" : "bg-mark",
                  )}
                  style={{ width: `${Math.min(Math.max(value / (max || highest), 0), 1) * 100}%` }}
                />
              </span>
              <span className="text-right tabular-nums">
                <span className={cx("font-semibold", low && "text-warn", over && "text-danger")}>
                  {show(value)}
                  {max === null && unit}
                </span>
                {max !== null && ` of ${show(max)}${unit}`}
                {low && <span className="text-warn">{`, under ${show(min)}`}</span>}
              </span>
            </>
          );
          const look =
            "col-span-full grid min-h-8 w-full grid-cols-subgrid items-center gap-x-3 rounded-sm px-2 text-left";
          const key = (row.id as string | undefined) ?? index;
          return (
            <li key={key} className="col-span-full grid grid-cols-subgrid">
              {mayOpen ? (
                <button
                  type="button"
                  onClick={() => openRow(row)}
                  className={cx(look, "transition-colors hover:bg-hover max-sm:min-h-11")}
                >
                  {inside}
                </button>
              ) : (
                <div className={look}>{inside}</div>
              )}
            </li>
          );
        })}
      </ul>
      {open && table && <RecordDialog table={table.id} id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
