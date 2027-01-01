import type { Field, Filter, ListQuery, Row, Table, Value } from "@shared/types.ts";
import { type ReactNode, useDeferredValue, useEffect, useId, useMemo, useState } from "react";
import { number } from "../format.ts";
import { request, ScreenError } from "../runtime.ts";
import {
  applyQuery,
  can,
  type Order,
  resolveField,
  resolveTable,
  titleField,
  toFilters,
  toOrder,
  visibleFields,
  type Where,
} from "../schema.ts";
import { downloadCsv, updateRow, useDebounced, useList, useReport } from "../store.ts";
import { toast } from "../toast.ts";
import { type Common, cx, dom, Icon, useNarrow } from "../ui/base.tsx";
import { SearchInput } from "../ui/inputs.tsx";
import { Badge, Button, Empty, Loading, Problem, toneClass } from "../ui/layout.tsx";
import { Menu } from "../ui/overlay.tsx";
import { CellValue, countOf, useCellText } from "./cells.tsx";
import { RecordDialog } from "./record-form.tsx";

interface Column {
  /** A field of the table. Leave it out for a column of your own and give `label` and `render`. */
  field?: string;
  label?: ReactNode;
  render?: (row: Row) => ReactNode;
  align?: "left" | "right";
}

interface RecordTableProps extends Common {
  table: string;
  /** Columns, in order: field ids, or `{ field, label, render }`. */
  fields?: (string | Column)[];
  columns?: (string | Column)[];
  where?: Where;
  /** "due", or "-due" for newest first. */
  order?: Order;
  /** Choice fields to filter by. The first three by default, `false` for none. */
  filters?: string[] | false;
  search?: boolean;
  /** Show the add button. Text changes what it says. */
  add?: boolean | string;
  /** Allow changing rows here. */
  edit?: boolean;
  remove?: boolean;
  csv?: boolean;
  /** Starting values for new rows. */
  defaults?: Record<string, unknown>;
  /** Fields of the add and edit form. All by default. */
  formFields?: string[];
  /** Runs instead of the built-in edit dialog when a row is opened. */
  onOpen?: (row: Row) => unknown;
  onRowClick?: (row: Row) => unknown;
  /** Extra buttons at the end of each row. */
  actions?: (row: Row) => ReactNode;
  pageSize?: number;
  title?: ReactNode;
  empty?: ReactNode;
}

interface ReadyColumn {
  key: string;
  field?: Field;
  label: ReactNode;
  render?: (row: Row) => ReactNode;
  right: boolean;
}

/** Below this many rows everything is loaded, so search, filters and sorting answer at once. */
const ALL = 500;

export function RecordTable(props: RecordTableProps) {
  let ready: {
    table: Table;
    columns: ReadyColumn[];
    filters: Field[];
    where: Filter[];
    order: ListQuery["order"];
  };
  let error: string | null = null;
  try {
    const table = resolveTable(props.table);
    ready = {
      table,
      columns: columnsOf(table, props.fields ?? props.columns),
      filters:
        props.filters === false
          ? []
          : (Array.isArray(props.filters)
              ? props.filters.map((id) => resolveField(table, id))
              : visibleFields(table)
                  .filter((f) => f.type === "choice")
                  .slice(0, 3)
            ).filter((f) => f.type === "choice" || f.type === "checkbox"),
      where: toFilters(table, props.where),
      order: toOrder(table, props.order),
    };
  } catch (caught) {
    if (!(caught instanceof ScreenError)) throw caught;
    error = caught.message;
  }
  useReport(error);
  // biome-ignore lint/style/noNonNullAssertion: set whenever there is no error
  return error ? <Problem error={error} /> : <ReadyTable key={ready!.table.id} {...props} {...ready!} />;
}

function columnsOf(table: Table, given: RecordTableProps["fields"]): ReadyColumn[] {
  const right = (field: Field) => field.type === "number" || field.type === "money";
  const fromField = (field: Field): ReadyColumn => ({
    key: field.id,
    field,
    label: field.name,
    right: right(field),
  });
  if (!given?.length) {
    const title = titleField(table);
    const rest = visibleFields(table).filter((f) => f.id !== title.id && f.type !== "longtext");
    return [title, ...rest].slice(0, 7).map(fromField);
  }
  return given.map((entry, index) => {
    if (typeof entry === "string") return fromField(resolveField(table, entry));
    const { label, render, align, ...rest } = entry;
    const id = entry.field ?? (rest as { id?: string; key?: string }).id ?? (rest as { key?: string }).key;
    const field = id && (entry.field || !render) ? resolveField(table, id) : undefined;
    const base = field ? fromField(field) : { key: id ?? `column-${index}`, label: "", right: false };
    return { ...base, label: label ?? base.label, render, right: align ? align === "right" : base.right };
  });
}

function ReadyTable({
  table,
  columns,
  filters,
  where,
  order,
  search = true,
  add = true,
  edit = true,
  remove = true,
  csv = true,
  defaults,
  formFields,
  onOpen,
  onRowClick,
  actions,
  pageSize = 25,
  title,
  empty,
  className,
  ...rest
}: Omit<RecordTableProps, "table" | "filters" | "columns" | "where" | "order"> & {
  table: Table;
  columns: ReadyColumn[];
  filters: Field[];
  where: Filter[];
  order: ListQuery["order"];
}) {
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  const [sort, setSort] = useState<ListQuery["order"]>(order);
  const [page, setPage] = useState(0);
  const [dialog, setDialog] = useState<{ id?: string } | null>(null);
  const narrow = useNarrow();
  const heading = useId();

  const picked: Filter[] = filters.flatMap((field) => {
    const values = chosen[field.id] ?? [];
    return values.length
      ? [
          {
            field: field.id,
            op: "in" as const,
            value: field.type === "checkbox" ? values.map((v) => v === "Yes") : values,
          },
        ]
      : [];
  });

  const everything = useList(table, {
    ...(where.length ? { where } : {}),
    ...(order?.length ? { order } : {}),
    limit: ALL,
  });
  const isBig = everything.total > ALL;
  const term = useDebounced(typed);
  const size = Math.max(Number(pageSize) || 25, 1);
  const serverQuery: ListQuery = {
    where: [...where, ...picked],
    ...(term.trim() ? { search: term.trim() } : {}),
    ...(sort?.length ? { order: sort } : {}),
  };
  const fromServer = useList(isBig ? table : null, { ...serverQuery, limit: size, offset: page * size });

  const { text, title: titleOf } = useCellText(table, isBig ? fromServer.rows : everything.rows);
  const quick = useDeferredValue(typed);
  const pickedKey = JSON.stringify(picked);
  const matching = useMemo(
    () =>
      isBig
        ? fromServer.rows
        : applyQuery(
            table,
            everything.rows,
            { where: JSON.parse(pickedKey), search: quick, order: sort },
            text,
          ),
    [isBig, fromServer.rows, everything.rows, table, pickedKey, quick, sort, text],
  );
  const total = isBig ? fromServer.total : matching.length;
  const pages = Math.max(Math.ceil(total / size), 1);
  const current = Math.min(page, pages - 1);
  const rows = isBig ? matching : matching.slice(current * size, (current + 1) * size);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new question starts at the first page
  useEffect(() => setPage(0), [typed, pickedKey, sort]);

  const isFiltered = !!typed.trim() || picked.length > 0;
  const name = table.singular.toLowerCase();
  const mayAdd = add !== false && can(table, "add");
  const mayEdit = edit !== false && can(table, "edit");
  const open =
    onOpen ??
    onRowClick ??
    (mayEdit || can(table, "add") ? (row: Row) => setDialog({ id: row.id }) : undefined);
  const addButton = mayAdd && (
    <Button
      variant="primary"
      icon="plus"
      label={typeof add === "string" ? add : `Add ${name}`}
      onClick={() => setDialog({})}
    >
      {typeof add === "string" ? add : narrow ? "Add" : `Add ${name}`}
    </Button>
  );

  const exportCsv = async () => {
    let all = matching;
    if (isBig) {
      all = [];
      while (all.length < total) {
        const next = await request({
          op: "list",
          table: table.id,
          ...serverQuery,
          limit: 1000,
          offset: all.length,
        });
        if (!next.rows.length) break;
        all.push(...next.rows);
      }
    }
    const fields = visibleFields(table);
    downloadCsv(
      all.map((row) =>
        Object.fromEntries(
          fields.map((f) => [
            f.name,
            f.type === "link" || f.type === "checkbox" ? text(f, row) : (row[f.id] ?? ""),
          ]),
        ),
      ),
      table.id,
    );
    toast(`Downloaded ${countOf(all.length, table)}`);
  };

  const sortBy = (field: Field) => {
    const now = sort?.[0];
    const first = field.type === "date" || field.type === "datetime" ? "asc" : "asc";
    setSort([
      { field: field.id, direction: now?.field === field.id && now.direction === "asc" ? "desc" : first },
    ]);
  };
  const sortable = columns.filter((c): c is ReadyColumn & { field: Field } => !!c.field);

  let body: ReactNode;
  if (everything.loading) body = <Loading rows={6} />;
  else if (everything.error && !everything.rows.length)
    body = <Problem error={everything.error} retry={everything.reload} />;
  else if (!rows.length)
    body = isFiltered ? (
      <Empty
        icon="search"
        title={`No ${table.name.toLowerCase()} match`}
        action={
          <Button
            onClick={() => {
              setTyped("");
              setChosen({});
            }}
          >
            Clear search and filters
          </Button>
        }
      />
    ) : typeof empty === "object" && empty ? (
      empty
    ) : (
      <Empty
        title={empty ?? `No ${table.name.toLowerCase()} yet`}
        description={mayAdd ? `Add the first ${name} to get started.` : undefined}
      />
    );
  else {
    const shared = { table, columns, rows, text, titleOf, open, mayEdit, actions };
    body = narrow ? (
      <Cards {...shared} />
    ) : (
      <Grid {...shared} sort={sort} onSort={sortBy} heading={title ? heading : undefined} />
    );
  }

  return (
    <section
      {...dom(rest)}
      className={cx("flex min-w-0 flex-col gap-4 rounded-md bg-surface p-4 sm:p-6", className)}
    >
      {title && <h2 id={heading}>{title}</h2>}
      {(search !== false || filters.length > 0 || mayAdd || csv !== false) && (
        <div className="flex flex-wrap items-center gap-2">
          {search !== false && (
            <SearchInput
              value={typed}
              onChange={setTyped}
              placeholder={`Search ${table.name.toLowerCase()}`}
              className="max-sm:flex-1 sm:w-64"
            />
          )}
          {narrow && addButton && <div className="order-1">{addButton}</div>}
          <div className="order-2 flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full">
            {filters.map((field) => (
              <FilterMenu
                key={field.id}
                field={field}
                chosen={chosen[field.id] ?? []}
                onChange={(values) => setChosen((c) => ({ ...c, [field.id]: values }))}
              />
            ))}
            {narrow && sortable.length > 1 && (
              <Menu
                icon="arrow-up-down"
                label="Sort"
                items={sortable.map(({ field, label }) => ({
                  label,
                  checked: sort?.[0]?.field === field.id,
                  onClick: () => sortBy(field),
                }))}
              />
            )}
          </div>
          {!narrow && (
            <div className="order-3 ml-auto flex items-center gap-2">
              {csv !== false && rows.length > 0 && (
                <Button
                  variant="ghost"
                  icon="download"
                  label={`Download ${table.name.toLowerCase()} as CSV`}
                  title="Download as CSV"
                  onClick={exportCsv}
                />
              )}
              {addButton}
            </div>
          )}
        </div>
      )}
      <div className="min-w-0">{body}</div>
      {total > size && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-sm text-muted">
          <span className="tabular-nums" aria-live="polite">
            {number(current * size + 1)}–{number(Math.min((current + 1) * size, total))} of {number(total)}
          </span>
          <span className="flex gap-2">
            <Button
              icon="chevron-left"
              label="Previous page"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            />
            <Button
              icon="chevron-right"
              label="Next page"
              disabled={current >= pages - 1}
              onClick={() => setPage(current + 1)}
            />
          </span>
        </nav>
      )}
      {dialog && (
        <RecordDialog
          table={table.id}
          id={dialog.id}
          fields={formFields}
          defaults={{ ...fixed(where), ...defaults }}
          remove={remove}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}

/** A table showing only Anna's jobs also starts new jobs with Anna. */
const fixed = (where: Filter[]): Record<string, Value> =>
  Object.fromEntries(
    where.filter((f) => f.op === "=" && !Array.isArray(f.value)).map((f) => [f.field, f.value as Value]),
  );

function FilterMenu({
  field,
  chosen,
  onChange,
}: {
  field: Field;
  chosen: string[];
  onChange(values: string[]): void;
}) {
  const options = field.type === "checkbox" ? ["Yes", "No"] : (field.options ?? []);
  const shown = chosen.length > 1 ? `${chosen.length} chosen` : chosen[0];
  return (
    <Menu
      stayOpen
      name={`Filter by ${field.name.toLowerCase()}${shown ? `, now ${shown}` : ""}`}
      label={shown ? `${field.name}: ${shown}` : field.name}
      className={chosen.length ? "bg-accent-soft! text-accent-text" : ""}
      items={[
        { label: "All", checked: !chosen.length, onClick: () => onChange([]) },
        ...options.map((option) => ({
          label: option,
          checked: chosen.includes(option),
          onClick: () =>
            onChange(chosen.includes(option) ? chosen.filter((c) => c !== option) : [...chosen, option]),
        })),
      ]}
    />
  );
}

interface RowsProps {
  table: Table;
  columns: ReadyColumn[];
  rows: Row[];
  text(field: Field, row: Row): string;
  titleOf(row: Row): string;
  open?: (row: Row) => unknown;
  mayEdit: boolean;
  actions?: (row: Row) => ReactNode;
}

const save = (table: Table, row: Row, field: Field, value: Value) =>
  updateRow(table.id, row.id, { [field.id]: value }).catch(() => {});

function Cell({
  table,
  row,
  column,
  text,
  titleOf,
  mayEdit,
}: Omit<RowsProps, "columns" | "rows" | "open"> & { row: Row; column: ReadyColumn }) {
  const { field, render } = column;
  if (render) return render(row);
  if (!field) return null;
  const shown = text(field, row);
  if (field.type === "checkbox")
    return (
      <span className="hit inline-flex align-middle">
        <input
          type="checkbox"
          className="check relative z-10"
          checked={row[field.id] === true || row[field.id] === 1}
          disabled={!mayEdit}
          aria-label={`${field.name}: ${titleOf(row)}`}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => save(table, row, field, e.target.checked)}
        />
      </span>
    );
  if (field.type === "choice" && mayEdit)
    return (
      <Menu
        label={`${field.name}: ${shown || "none"}. Change`}
        trigger={{
          className: cx(
            "hit inline-flex max-w-full items-center gap-1 rounded-sm py-0.5 pr-1 pl-2 text-[0.8125rem] font-medium leading-5 transition-colors",
            shown ? `tone-fill ${toneClass(undefined, shown)}` : "text-muted hover:bg-hover",
          ),
          content: (
            <>
              <span className="truncate">{shown || "Choose"}</span>
              <Icon name="chevron-down" size={14} className="opacity-60" />
            </>
          ),
        }}
        items={[
          ...(field.options ?? []).map((option) => ({
            label: <Badge>{option}</Badge>,
            checked: option === row[field.id],
            onClick: () => save(table, row, field, option),
          })),
          !field.required &&
            !!shown && { label: "None", checked: false, onClick: () => save(table, row, field, null) },
        ]}
      />
    );
  return <CellValue field={field} row={row} text={shown} />;
}

function Grid({
  sort,
  onSort,
  heading,
  ...shared
}: RowsProps & { sort: ListQuery["order"]; onSort(field: Field): void; heading?: string }) {
  const { table, columns, rows, open, titleOf, actions } = shared;
  return (
    <div className="-mx-3 overflow-x-auto px-px py-1">
      <table aria-labelledby={heading} aria-label={heading ? undefined : table.name}>
        <thead>
          <tr>
            {columns.map(({ key, field, label, right }) => {
              const active = field && sort?.[0]?.field === field.id ? sort[0].direction : undefined;
              return (
                <th
                  key={key}
                  scope="col"
                  aria-sort={active ? (active === "asc" ? "ascending" : "descending") : undefined}
                  className={cx("whitespace-nowrap", right && "text-right!")}
                >
                  {field ? (
                    <button
                      type="button"
                      title={`Sort by ${field.name.toLowerCase()}`}
                      onClick={() => onSort(field)}
                      className={cx(
                        "group -mx-1.5 inline-flex items-center gap-1 rounded-sm px-1.5 py-1 hover:text-ink",
                        active && "text-ink",
                        right && "flex-row-reverse",
                      )}
                    >
                      {label}
                      <Icon
                        name={active === "desc" ? "arrow-down" : "arrow-up"}
                        size={14}
                        className={
                          active ? "" : "opacity-0 group-hover:opacity-50 group-focus-visible:opacity-50"
                        }
                      />
                    </button>
                  ) : (
                    label
                  )}
                </th>
              );
            })}
            {actions && (
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              data-row={row.id}
              onClick={(event) => {
                if (open && !(event.target as Element).closest("a, button, input, select, textarea, label"))
                  open(row);
              }}
              className={cx(
                "transition-colors [&>td:first-child]:rounded-l-sm [&>td:last-child]:rounded-r-sm",
                open && "cursor-pointer hover:bg-hover",
              )}
            >
              {columns.map((column, index) => {
                const content = <Cell {...shared} row={row} column={column} />;
                const isLong = column.field?.type === "longtext";
                return (
                  <td
                    key={column.key}
                    className={cx(
                      "h-13 max-w-72",
                      column.right && "text-right",
                      !column.render && "truncate",
                      index > 0 && (isLong ? "text-muted" : ""),
                    )}
                  >
                    {index === 0 &&
                    open &&
                    !column.render &&
                    !["checkbox", "choice"].includes(column.field?.type ?? "") ? (
                      <button
                        type="button"
                        onClick={() => open(row)}
                        className="max-w-full truncate rounded-sm text-left font-medium"
                      >
                        {content === null
                          ? titleOf(row)
                          : column.field && shared.text(column.field, row)
                            ? shared.text(column.field, row)
                            : titleOf(row)}
                      </button>
                    ) : (
                      content
                    )}
                  </td>
                );
              })}
              {actions && (
                <td className="w-px whitespace-nowrap text-right">
                  <span className="inline-flex gap-2">{actions(row)}</span>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The same rows on a phone: a title, the status and the two or three facts that matter. */
function Cards({ table, columns, rows, text, titleOf, open, mayEdit, actions }: RowsProps) {
  const fields = columns.filter((c): c is ReadyColumn & { field: Field } => !!c.field && !c.render);
  const own = columns.filter((c) => c.render);
  const title = fields[0]?.field;
  // A box in front of a row reads as "done", so only fields that mean that get one. Others are named in words.
  const check = fields.find(
    (c) => c.field.type === "checkbox" && /done|complete|finish|check|tick|bought|packed/i.test(c.field.name),
  )?.field;
  const badge = fields.find((c) => c.field.type === "choice" && c.field !== title)?.field;
  const facts = fields
    .map((c) => c.field)
    .filter((f) => f !== title && f !== check && f !== badge && f.type !== "longtext");
  const amount = facts.find((f) => f.type === "money");
  const others = facts.filter((f) => f !== amount).slice(0, 3);
  return (
    <ul className="-mx-2 flex flex-col gap-1">
      {rows.map((row) => {
        const line = others
          .map((f) =>
            f.type === "checkbox"
              ? row[f.id]
                ? f.name
                : ""
              : f.type === "number" && text(f, row)
                ? `${f.name} ${text(f, row)}`
                : text(f, row),
          )
          .filter(Boolean);
        const heading = (title && text(title, row)) || titleOf(row);
        const inside = (
          <>
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate font-medium">{heading}</span>
              {amount && <span className="shrink-0 tabular-nums">{text(amount, row)}</span>}
            </span>
            {(line.length > 0 || (badge && text(badge, row))) && (
              <span className="mt-1 flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-sm text-muted">{line.join(", ")}</span>
                {badge && text(badge, row) && <Badge className="shrink-0">{text(badge, row)}</Badge>}
              </span>
            )}
          </>
        );
        return (
          <li key={row.id} data-row={row.id} className="flex items-start gap-1">
            {check && (
              <span className="flex min-h-11 w-9 items-center justify-center self-center">
                <input
                  type="checkbox"
                  className="check hit"
                  checked={row[check.id] === true}
                  disabled={!mayEdit}
                  aria-label={`${check.name}: ${heading}`}
                  onChange={(e) => save(table, row, check, e.target.checked)}
                />
              </span>
            )}
            <div className="min-w-0 flex-1">
              {open ? (
                <button
                  type="button"
                  onClick={() => open(row)}
                  className="block w-full rounded-sm px-2 py-2.5 text-left active:bg-hover"
                >
                  {inside}
                </button>
              ) : (
                <div className="px-2 py-2.5">{inside}</div>
              )}
              {(own.length > 0 || actions) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 pb-2 text-sm">
                  {own.map((c) => (
                    <span key={c.key}>{c.render?.(row)}</span>
                  ))}
                  {actions?.(row)}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
