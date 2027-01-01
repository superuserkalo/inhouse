import type { Field, Filter, ListQuery, Row, Table } from "@shared/types.ts";
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { money, toNumber } from "../format.ts";
import { ScreenError } from "../runtime.ts";
import {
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
import { updateRow, useList, useReport } from "../store.ts";
import { type Common, cx, dom } from "../ui/base.tsx";
import { Badge, Button, Loading, Problem, toneClass } from "../ui/layout.tsx";
import { Menu } from "../ui/overlay.tsx";
import { useCellText } from "./cells.tsx";
import { RecordDialog } from "./record-form.tsx";

interface BoardProps extends Common {
  table: string;
  /** The choice field whose options become the columns. */
  by?: string;
  /** Fields shown on each card under its title. */
  fields?: string[];
  where?: Where;
  order?: Order;
  /** A money field to add up at the top of each column. */
  sum?: string;
  add?: boolean;
  defaults?: Record<string, unknown>;
  formFields?: string[];
  onOpen?: (row: Row) => unknown;
  /** Draws the inside of a card yourself. */
  renderCard?: (row: Row) => ReactNode;
}

interface Ready {
  table: Table;
  by: Field;
  fields: Field[];
  sum: Field | undefined;
  where: Filter[];
  order: ListQuery["order"];
}

/** Cards in one column per choice. Move them by dragging, from their menu, or with Shift and an arrow key. */
export function Board(props: BoardProps) {
  let ready: Ready | null = null;
  let error: string | null = null;
  try {
    const table = resolveTable(props.table);
    const choices = visibleFields(table).filter((f) => f.type === "choice");
    const by = props.by ? resolveField(table, props.by) : choices[0];
    if (by?.type !== "choice")
      throw new ScreenError(
        `Board needs by="…" to name a choice field of ${table.id}. Choice fields: ${choices.map((f) => f.id).join(", ") || "none"}.`,
      );
    const title = titleField(table);
    const byType = (...types: string[]) =>
      visibleFields(table).find((f) => types.includes(f.type) && f.id !== title.id);
    ready = {
      table,
      by,
      fields:
        props.fields?.map((id) => resolveField(table, id)) ??
        [byType("link"), byType("date", "datetime"), byType("money")].filter((f): f is Field => !!f),
      sum: props.sum ? resolveField(table, props.sum) : undefined,
      where: toFilters(table, props.where),
      order: toOrder(table, props.order),
    };
  } catch (caught) {
    if (!(caught instanceof ScreenError)) throw caught;
    error = caught.message;
  }
  useReport(error);
  return ready ? (
    <ReadyBoard key={ready.table.id} {...{ ...props, ...ready }} />
  ) : (
    <Problem error={error ?? ""} />
  );
}

interface Drag {
  row: Row;
  over: string | null;
  x: number;
  y: number;
  width: number;
  offsetX: number;
  offsetY: number;
}

const NONE = "";
/** Cards drawn per column before "Show more". Finished work piles up. */
const FEW = 20;

function ReadyBoard({
  table,
  by,
  fields,
  sum,
  where,
  order,
  add = true,
  defaults,
  formFields,
  onOpen,
  renderCard,
  className,
  ...rest
}: Omit<BoardProps, "table" | "by" | "fields" | "where" | "order" | "sum"> & Ready) {
  const { rows, loading, error, reload } = useList(table, {
    ...(where.length ? { where } : {}),
    ...(order?.length ? { order } : {}),
    limit: 1000,
  });
  const { text, title } = useCellText(table, rows);
  const [dialog, setDialog] = useState<{ id?: string; status?: string } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [said, setSaid] = useState("");
  const [all, setAll] = useState<Set<string>>(new Set());
  const board = useRef<HTMLDivElement>(null);
  const focusNext = useRef<string | null>(null);
  const moved = useRef(false);
  const mayEdit = can(table, "edit");

  // A moved card is drawn in another column, so focus has to follow it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the rows change
  useEffect(() => {
    if (!focusNext.current) return;
    board.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(focusNext.current)}"]`)?.focus();
    focusNext.current = null;
  }, [rows]);

  if (loading) return <Loading rows={6} />;
  if (error && !rows.length) return <Problem error={error} retry={reload} />;

  const options = by.options ?? [];
  const columnOf = (row: Row) => (options.includes(String(row[by.id])) ? String(row[by.id]) : NONE);
  const columns = rows.some((r) => columnOf(r) === NONE) ? [NONE, ...options] : options;
  const nameOf = (column: string) => column || `No ${by.name.toLowerCase()}`;

  const move = (row: Row, to: string, keepFocus = false) => {
    if (to === columnOf(row)) return;
    if (keepFocus) focusNext.current = row.id;
    updateRow(table.id, row.id, { [by.id]: to || null })
      .then(() => setSaid(`${title(row)} moved to ${nameOf(to)}`))
      .catch(() => {});
  };
  const openCard = (row: Row) => (onOpen ? onOpen(row) : setDialog({ id: row.id }));

  const startDrag = (event: PointerEvent<HTMLElement>, row: Row) => {
    if (!mayEdit || event.button !== 0 || event.pointerType === "touch") return;
    if ((event.target as Element).closest("[aria-haspopup]")) return;
    const card = event.currentTarget;
    const box = card.getBoundingClientRect();
    const start = { x: event.clientX, y: event.clientY };
    moved.current = false;
    let last: Drag | null = null;
    const onMove = (e: globalThis.PointerEvent) => {
      if (!last && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return;
      moved.current = true;
      const over = (
        document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-column]") as HTMLElement | null
      )?.dataset.column;
      last = {
        row,
        over: over ?? null,
        x: e.clientX,
        y: e.clientY,
        width: box.width,
        offsetX: start.x - box.left,
        offsetY: start.y - box.top,
      };
      setDrag(last);
      const area = board.current?.getBoundingClientRect();
      if (area && e.clientX > area.right - 48) board.current?.scrollBy({ left: 14 });
      else if (area && e.clientX < area.left + 48) board.current?.scrollBy({ left: -14 });
    };
    const stop = (drop: boolean) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      setDrag(null);
      if (drop && last?.over !== null && last) move(row, last.over as string);
      // The click that ends a drag must not open the card.
      window.setTimeout(() => {
        moved.current = false;
      });
    };
    const onUp = () => stop(true);
    const onCancel = () => stop(false);
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && stop(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
  };

  const inside = (row: Row) => {
    if (renderCard) return renderCard(row);
    const shown = fields
      .filter((f) => f.id !== by.id)
      .map((f) => ({ field: f, value: f.type === "checkbox" ? (row[f.id] ? f.name : "") : text(f, row) }))
      .filter((d) => d.value);
    const amount = shown.find((d) => d.field.type === "money");
    const badges = shown.filter((d) => d.field.type === "choice");
    const facts = shown.filter((d) => d !== amount && !badges.includes(d));
    return (
      <>
        <span className="line-clamp-2 pr-6 font-semibold leading-snug">{title(row)}</span>
        {(facts.length > 0 || amount) && (
          <span className="mt-0.5 grid grid-cols-[1fr_auto] gap-x-3 text-sm">
            {facts.map((d, index) => (
              <span
                key={d.field.id}
                className={cx("truncate", !(amount && index === facts.length - 1) && "col-span-2")}
              >
                {d.value}
              </span>
            ))}
            {amount && (
              <span className={cx("font-semibold tabular-nums", !facts.length && "col-start-2")}>
                {amount.value}
              </span>
            )}
          </span>
        )}
        {badges.length > 0 && (
          <span className="mt-2 flex flex-wrap gap-1">
            {badges.map((d) => (
              <Badge key={d.field.id}>{d.value}</Badge>
            ))}
          </span>
        )}
      </>
    );
  };

  return (
    <div {...dom(rest)} className={cx("min-w-0", className)}>
      <div
        ref={board}
        className="bleed flex snap-x items-start gap-2 overflow-x-auto pt-0.5 pb-3 max-sm:snap-mandatory"
      >
        {columns.map((column) => {
          const cards = rows.filter((r) => columnOf(r) === column);
          const total = sum && cards.reduce((t, r) => t + (toNumber(r[sum.id]) ?? 0), 0);
          const target = drag?.over === column && columnOf(drag.row) !== column;
          return (
            <section
              key={column || "none"}
              data-column={column}
              aria-label={nameOf(column)}
              className={cx(
                "flex w-[17.5rem] shrink-0 snap-start flex-col gap-1.5 rounded-md transition-colors sm:min-w-44 sm:flex-1 sm:basis-44",
                column ? toneClass(undefined, column) : "tone-neutral",
                target && "bg-accent-soft",
              )}
            >
              <header className="is-solid flex min-h-14 items-end justify-between gap-2 rounded-sm px-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{nameOf(column)}</span>
                  {sum && <span className="block text-sm tabular-nums">{money(total, { decimals: 0 })}</span>}
                </span>
                <span className="font-display text-2xl font-bold tabular-nums">{cards.length}</span>
              </header>
              <ul className="flex flex-col gap-1.5">
                {cards.slice(0, all.has(column) ? undefined : FEW).map((row) => (
                  <li
                    key={row.id}
                    className={cx("relative", drag?.row.id === row.id && "opacity-40")}
                    onPointerDown={(e) => startDrag(e, row)}
                  >
                    <button
                      type="button"
                      data-card={row.id}
                      onClick={() => !moved.current && openCard(row)}
                      onKeyDown={(event) => {
                        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
                        if (!step || !event.shiftKey || !mayEdit) return;
                        event.preventDefault();
                        const to = columns[columns.indexOf(column) + step];
                        if (to !== undefined) move(row, to, true);
                      }}
                      aria-keyshortcuts={mayEdit ? "Shift+ArrowLeft Shift+ArrowRight" : undefined}
                      className="is-quiet block w-full rounded-sm px-3 py-2 text-left transition-colors"
                    >
                      {inside(row)}
                    </button>
                    {mayEdit && (
                      <div className="absolute top-0.5 right-0.5">
                        <Menu
                          iconOnly
                          size="sm"
                          variant="ghost"
                          align="end"
                          icon="arrow-left-right"
                          label={`Move ${title(row)}`}
                          className="opacity-70"
                          items={options.map((option) => ({
                            label: <Badge>{option}</Badge>,
                            checked: option === column,
                            onClick: () => move(row, option, true),
                          }))}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {cards.length > FEW && !all.has(column) && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setAll(new Set([...all, column]))}
                  className="text-muted!"
                >
                  Show {cards.length - FEW} more
                </Button>
              )}
              {add !== false && can(table, "add") && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon="plus"
                  label={`Add ${table.singular.toLowerCase()} to ${nameOf(column)}`}
                  onClick={() => setDialog({ status: column })}
                  className="justify-start! text-muted!"
                >
                  Add {table.singular.toLowerCase()}
                </Button>
              )}
            </section>
          );
        })}
      </div>
      <p className="sr-only" role="status">
        {said}
      </p>
      {drag && (
        <div
          aria-hidden="true"
          className="pointer-events-none is-quiet fixed z-10 rotate-1 rounded-sm px-3 py-2 shadow-float"
          style={{ left: drag.x - drag.offsetX, top: drag.y - drag.offsetY, width: drag.width }}
        >
          {inside(drag.row)}
        </div>
      )}
      {dialog && (
        <RecordDialog
          table={table.id}
          id={dialog.id}
          fields={formFields}
          defaults={{ ...defaults, ...(dialog.status ? { [by.id]: dialog.status } : {}) }}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
