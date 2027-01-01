import type { Field, Filter, Row, Table } from "@shared/types.ts";
import { useMemo, useState } from "react";
import { addDays, dayOf, date as formatDate, money, number, timeOf, today, toNumber } from "../format.ts";
import { ScreenError } from "../runtime.ts";
import { can, resolveField, resolveTable, toFilters, visibleFields, type Where } from "../schema.ts";
import { useList, useReport } from "../store.ts";
import { assignSteps, toneOf } from "../theme.ts";
import { type Common, cx, dom, Icon, useNarrow } from "../ui/base.tsx";
import { Button, Loading, Problem } from "../ui/layout.tsx";
import { findTable, rowTitle, useCellText } from "./cells.tsx";
import { RecordDialog } from "./record-form.tsx";
import { weekday, weekStart } from "./week.ts";

interface WeekPlanProps extends Common {
  table: string;
  /** The date or datetime field that places a row on a day. */
  date?: string;
  /** A choice or link field: one line for each person, place or machine. Without it there is one line a day. */
  by?: string;
  /** What a block says. The row's title field by default. */
  title?: string;
  /** More fields written in each block. */
  fields?: string[];
  /** A choice field that colours the blocks. */
  color?: string;
  /** A number field such as hours. Shown in the block and added up for each line. */
  size?: string;
  where?: Where;
  add?: boolean;
  defaults?: Record<string, unknown>;
  formFields?: string[];
  onOpen?: (row: Row) => unknown;
}

interface Ready {
  table: Table;
  when: Field;
  by?: Field;
  label?: Field;
  more: Field[];
  tint?: Field;
  size?: Field;
  base: Filter[];
}

/** A week as coloured blocks: who does what on which day, or what happens each day. */
export function WeekPlan(props: WeekPlanProps) {
  let ready: Ready | null = null;
  let error: string | null = null;
  try {
    const table = resolveTable(props.table);
    const fields = visibleFields(table);
    const dates = fields.filter((f) => f.type === "date" || f.type === "datetime");
    const when = props.date ? resolveField(table, props.date) : dates[0];
    if (!when || (when.type !== "date" && when.type !== "datetime"))
      throw new ScreenError(
        `WeekPlan needs date="…" to name a date field of ${table.id}. Date fields: ${dates.map((f) => f.id).join(", ") || "none"}.`,
      );
    const by = props.by ? resolveField(table, props.by) : undefined;
    if (by && by.type !== "choice" && by.type !== "link")
      throw new ScreenError(
        `WeekPlan needs by="…" to name a choice or link field of ${table.id}, such as ${
          fields
            .filter((f) => f.type === "choice" || f.type === "link")
            .map((f) => f.id)
            .join(", ") || "none"
        }.`,
      );
    ready = {
      table,
      when,
      by,
      label: props.title ? resolveField(table, props.title) : undefined,
      more: (props.fields ?? []).map((id) => resolveField(table, id)),
      tint: props.color
        ? resolveField(table, props.color)
        : fields.find((f) => f.type === "choice" && f.id !== by?.id),
      size: props.size ? resolveField(table, props.size) : undefined,
      base: toFilters(table, props.where),
    };
  } catch (caught) {
    if (!(caught instanceof ScreenError)) throw caught;
    error = caught.message;
  }
  useReport(error);
  if (!ready) return <Problem error={error ?? ""} />;
  const { table: _, date, by, title, fields, color, size, where, ...others } = props;
  return <ReadyPlan key={ready.table.id} {...others} {...ready} />;
}

/** One line of the plan. */
interface Line {
  id: string | null;
  name: string;
}

function ReadyPlan({
  table,
  when,
  by,
  label,
  more,
  tint,
  size,
  base,
  add = true,
  defaults,
  formFields,
  onOpen,
  className,
  ...rest
}: Omit<WeekPlanProps, "table" | "date" | "by" | "title" | "fields" | "color" | "size" | "where"> & Ready) {
  const now = today();
  const [day, setDay] = useState(now);
  const [dialog, setDialog] = useState<{ id?: string; day?: string; line?: string | null } | null>(null);
  const narrow = useNarrow();
  const first = weekStart(day);
  const { rows, loading, error, reload } = useList(table, {
    where: [
      ...base,
      { field: when.id, op: ">=", value: first },
      { field: when.id, op: "<", value: addDays(first, 7) },
    ],
    order: [{ field: when.id, direction: "asc" }],
    limit: 1000,
  });
  const { text, title } = useCellText(table, rows);
  const target = by?.type === "link" ? (findTable(by.table) ?? null) : null;
  const people = useList(target, { limit: 40 });

  const nameOf = (row: Row) => (label && text(label, row)) || title(row);
  // Without a choice to colour by, the same words get the same colour, as long as there are few of them.
  const names = [...new Set(rows.map(nameOf))].sort().join("\n");
  const steps = useMemo(() => assignSteps(names.split("\n")), [names]);
  const toneFor = (row: Row) => {
    const value = tint ? text(tint, row) : "";
    return `tone-${value ? toneOf(value) : ((!tint && steps.get(nameOf(row))) ?? "a")}`;
  };

  const days = Array.from({ length: 7 }, (_, i) => addDays(first, i)).filter(
    (d) => ![0, 6].includes(weekday(d)) || d === now || rows.some((r) => dayOf(r[when.id]) === d),
  );
  const lineOf = (row: Row) => (by && row[by.id] ? String(row[by.id]) : null);
  const used = new Set(rows.map(lineOf));
  const lines: Line[] = !by
    ? []
    : by.type === "choice"
      ? (by.options ?? []).map((o) => ({ id: o, name: o }))
      : people.rows
          .filter((r) => people.total <= 20 || used.has(r.id))
          .map((r) => ({ id: r.id, name: target ? rowTitle(target, r) : r.id }));
  const known = new Set(lines.map((l) => l.id));
  if (by && rows.some((r) => !known.has(lineOf(r))))
    lines.push({ id: null, name: `No ${by.name.toLowerCase()}` });

  const mayAdd = add !== false && can(table, "add");
  const one = table.singular.toLowerCase();
  const amount = (value: unknown) =>
    size ? (size.type === "money" ? money(toNumber(value), { decimals: 0 }) : number(toNumber(value))) : "";
  const total = (some: Row[]) => some.reduce((t, r) => t + (toNumber(size && r[size.id]) ?? 0), 0);
  // "6.5 h" for a field called Hours, "12 covers" for one called Covers.
  const unit =
    !size || size.type === "money" ? "" : ` ${/^hours?$/i.test(size.name) ? "h" : size.name.toLowerCase()}`;
  const sumOf = (some: Row[]) =>
    size
      ? amount(total(some)) + unit
      : some.length
        ? `${some.length} ${(some.length === 1 ? table.singular : table.name).toLowerCase()}`
        : "";
  const long = (d: string) => formatDate(d, { weekday: "long", day: "numeric", month: "long" });
  const short = (d: string) => formatDate(d, { weekday: "short", day: "numeric" });

  const block = (row: Row, grow = false, who = "") => {
    const facts = [
      who,
      timeOf(row[when.id]),
      size && toNumber(row[size.id]) !== null ? amount(row[size.id]) + unit : "",
      ...more.map((f) => (f.type === "checkbox" ? (row[f.id] ? f.name : "") : text(f, row))),
    ].filter(Boolean);
    return (
      <button
        key={row.id}
        type="button"
        data-row={row.id}
        onClick={() => (onOpen ? onOpen(row) : setDialog({ id: row.id }))}
        className={cx(
          "is-solid flex min-h-11 min-w-0 flex-col justify-center rounded-sm px-2.5 py-1.5 text-left text-sm leading-snug transition-colors",
          toneFor(row),
        )}
        style={grow ? { flex: `${Math.max(toNumber(size && row[size.id]) ?? 1, 0.1)} 1 5.5rem` } : undefined}
      >
        <span className={cx("max-w-full font-semibold", grow ? "truncate" : "line-clamp-2")}>
          {nameOf(row)}
        </span>
        {facts.length > 0 && <span className="max-w-full truncate tabular-nums">{facts.join(", ")}</span>}
      </button>
    );
  };
  const plus = (d: string, line?: Line, quiet = true) =>
    mayAdd && (
      <button
        type="button"
        aria-label={`Add ${one} on ${long(d)}${line ? `, ${line.name}` : ""}`}
        onClick={() => setDialog({ day: d, line: line?.id })}
        className={cx(
          "flex min-h-8 min-w-8 items-center justify-center rounded-sm transition-colors hover:bg-raised max-sm:-mr-3 max-sm:size-11",
          quiet ? "flex-1 [&:not(:hover,:focus-visible)>svg]:pointer-fine:opacity-0" : "",
        )}
      >
        <Icon name="plus" size={14} className="text-muted" />
      </button>
    );
  const dayName = (d: string) => (
    <span
      className={cx(
        "inline-block rounded-full text-sm tabular-nums",
        d === now ? "-ml-2 bg-accent px-2 py-0.5 font-semibold text-accent-ink" : "text-muted",
      )}
    >
      {short(d)}
    </span>
  );

  let body = null;
  if (error && !rows.length) body = <Problem error={error} retry={reload} />;
  else if (loading || (target && people.loading)) body = <Loading rows={6} />;
  else if (!by || narrow)
    body = (
      <div className="flex flex-col gap-1.5">
        {days.map((d) => {
          const found = rows.filter((r) => dayOf(r[when.id]) === d);
          return (
            <section
              key={d}
              aria-label={long(d)}
              className="grid gap-x-2 max-sm:pb-2 sm:min-h-18 sm:grid-cols-[5.5rem_1fr]"
            >
              <header className="flex items-center justify-between gap-2 sm:flex-col sm:items-start sm:justify-center sm:gap-0">
                {dayName(d)}
                <span className="flex items-center gap-1 text-sm text-muted tabular-nums">
                  {sumOf(found)}
                  {narrow && plus(d, undefined, false)}
                </span>
              </header>
              <div className="flex min-w-0 gap-1.5 max-sm:flex-col">
                {found.map((row) =>
                  block(row, !narrow, by ? (lines.find((l) => l.id === lineOf(row))?.name ?? "") : ""),
                )}
                {!narrow && plus(d, undefined, !found.length)}
              </div>
            </section>
          );
        })}
      </div>
    );
  else
    body = (
      <div className="bleed overflow-x-auto pb-1">
        <table className="table-fixed border-separate border-spacing-1 -mx-1 w-[calc(100%+0.5rem)]! min-w-[44rem]">
          <thead>
            <tr>
              <th scope="col" className="w-30 p-0! px-1!">
                <span className="sr-only">{by.name}</span>
              </th>
              {days.map((d) => (
                <th key={d} scope="col" className="px-2.5! py-0.5!">
                  {dayName(d)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => {
              const own = rows.filter((r) => (known.has(lineOf(r)) ? lineOf(r) : null) === line.id);
              return (
                <tr key={line.id ?? "none"}>
                  <th scope="row" className="p-0! px-1! align-middle">
                    <span className="block truncate text-base font-semibold text-ink">{line.name}</span>
                    <span className="block truncate tabular-nums">{sumOf(own)}</span>
                  </th>
                  {days.map((d) => {
                    const found = own.filter((r) => dayOf(r[when.id]) === d);
                    return (
                      <td key={d} className="h-18 rounded-sm bg-surface p-0! align-top">
                        <div className="flex h-full min-h-18 flex-col gap-1 *:shrink-0 *:grow">
                          {found.length ? found.map((row) => block(row)) : plus(d, line)}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );

  return (
    <section {...dom(rest)} className={cx("flex min-w-0 flex-col gap-2", className)}>
      <header className="flex flex-wrap items-center gap-x-1 gap-y-2">
        <h2 aria-live="polite" className="mr-auto">
          {formatDate(first, { day: "numeric", month: "short" })} –{" "}
          {formatDate(addDays(first, 6), { day: "numeric", month: "short" })}
        </h2>
        <Button
          variant="ghost"
          icon="chevron-left"
          label="Previous week"
          onClick={() => setDay(addDays(day, -7))}
        />
        <Button variant="ghost" onClick={() => setDay(now)}>
          This week
        </Button>
        <Button
          variant="ghost"
          icon="chevron-right"
          label="Next week"
          onClick={() => setDay(addDays(day, 7))}
        />
        {mayAdd && !narrow && (
          <Button variant="primary" icon="plus" onClick={() => setDialog({ day })} className="ml-1">
            Add {one}
          </Button>
        )}
      </header>
      {body}
      {dialog && (
        <RecordDialog
          table={table.id}
          id={dialog.id}
          fields={formFields}
          defaults={{
            ...defaults,
            ...(by && dialog.line ? { [by.id]: dialog.line } : {}),
            ...(dialog.day
              ? { [when.id]: when.type === "datetime" ? `${dialog.day}T09:00` : dialog.day }
              : {}),
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}
