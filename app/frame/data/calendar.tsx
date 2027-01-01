import type { Field, Filter, Row, Table } from "@shared/types.ts";
import { type ReactNode, useMemo, useState } from "react";
import { addDays, dayOf, date as formatDate, timeOf, today } from "../format.ts";
import { ScreenError, session } from "../runtime.ts";
import { can, resolveField, resolveTable, toFilters, visibleFields, type Where } from "../schema.ts";
import { useList, useReport } from "../store.ts";
import { toneOf } from "../theme.ts";
import { type Common, cx, dom, useNarrow } from "../ui/base.tsx";
import { Badge, Button, Problem } from "../ui/layout.tsx";
import { useCellText } from "./cells.tsx";
import { RecordDialog } from "./record-form.tsx";

interface CalendarProps extends Common {
  table: string;
  /** The date or datetime field that places a row on a day. */
  date?: string;
  /** What an entry says. The row's title field by default. */
  title?: string;
  /** A choice field that colours the entries. */
  color?: string;
  where?: Where;
  view?: "month" | "week";
  add?: boolean;
  defaults?: Record<string, unknown>;
  formFields?: string[];
  onOpen?: (row: Row) => unknown;
}

interface Ready {
  table: Table;
  when: Field;
  label?: Field;
  tint?: Field;
  base: Filter[];
}

/** Rows on a month or week calendar. On a phone, a small month above the chosen day. */
export function CalendarView(props: CalendarProps) {
  let ready: Ready | null = null;
  let error: string | null = null;
  try {
    const table = resolveTable(props.table);
    const dates = visibleFields(table).filter((f) => f.type === "date" || f.type === "datetime");
    const when = props.date ? resolveField(table, props.date) : dates[0];
    if (!when || (when.type !== "date" && when.type !== "datetime"))
      throw new ScreenError(
        `CalendarView needs date="…" to name a date field of ${table.id}. Date fields: ${dates.map((f) => f.id).join(", ") || "none"}.`,
      );
    ready = {
      table,
      when,
      label: props.title ? resolveField(table, props.title) : undefined,
      tint: props.color
        ? resolveField(table, props.color)
        : visibleFields(table).find((f) => f.type === "choice"),
      base: toFilters(table, props.where),
    };
  } catch (caught) {
    if (!(caught instanceof ScreenError)) throw caught;
    error = caught.message;
  }
  useReport(error);
  return ready ? (
    <ReadyCalendar key={ready.table.id} {...props} {...ready} />
  ) : (
    <Problem error={error ?? ""} />
  );
}

const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** 0 for Sunday, as the locale has it. */
function firstWeekday(): number {
  try {
    const locale = new Intl.Locale(session().app.locale || "en") as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    return ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1) % 7;
  } catch {
    return 1;
  }
}

function ReadyCalendar({
  table,
  when,
  label,
  tint,
  base,
  view: startView,
  add = true,
  defaults,
  formFields,
  onOpen,
  className,
  ...rest
}: Omit<CalendarProps, "table" | "date" | "title" | "color" | "where"> & Ready) {
  const now = today();
  const [view, setView] = useState<"month" | "week">(startView === "week" ? "week" : "month");
  const [day, setDay] = useState(now);
  const [dialog, setDialog] = useState<{ id?: string; day?: string } | null>(null);
  const narrow = useNarrow();

  const weekStart = (d: string) => addDays(d, -((weekday(d) - firstWeekday() + 7) % 7));
  const monthStart = `${day.slice(0, 7)}-01`;
  const first = weekStart(view === "month" ? monthStart : day);
  const nextMonth = `${addDays(monthStart, 32).slice(0, 7)}-01`;
  const weeks = view === "week" ? 1 : Math.ceil((Date.parse(nextMonth) - Date.parse(first)) / 604_800_000);
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i));

  const { rows, error, reload } = useList(table, {
    where: [
      ...base,
      { field: when.id, op: ">=", value: first },
      { field: when.id, op: "<", value: addDays(first, weeks * 7) },
    ],
    order: [{ field: when.id, direction: "asc" }],
    limit: 1000,
  });
  const { text, title } = useCellText(table, rows);
  const byDay = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const row of rows) {
      const key = dayOf(row[when.id]);
      map.set(key, [...(map.get(key) ?? []), row]);
    }
    return map;
  }, [rows, when.id]);

  const go = (step: number) => {
    if (view === "week") return setDay(addDays(day, step * 7));
    const target = step > 0 ? nextMonth : `${addDays(monthStart, -1).slice(0, 7)}-01`;
    setDay(target.slice(0, 7) === now.slice(0, 7) ? now : target);
  };
  const open = (row: Row) => (onOpen ? onOpen(row) : setDialog({ id: row.id }));
  const mayAdd = add !== false && can(table, "add");
  const startAdd = (d: string) => setDialog({ day: d });
  const name = table.singular.toLowerCase();
  const nameOf = (row: Row) => (label && text(label, row)) || title(row);

  const heading =
    view === "month"
      ? formatDate(monthStart, { month: "long", year: "numeric" })
      : `${formatDate(first, { day: "numeric", month: "short" })} – ${formatDate(addDays(first, 6), { day: "numeric", month: "short", year: "numeric" })}`;

  const entry = (row: Row, size: "chip" | "line") => {
    const time = timeOf(row[when.id]);
    const status = tint ? text(tint, row) : "";
    if (size === "chip")
      return (
        <button
          key={row.id}
          type="button"
          data-row={row.id}
          onClick={() => open(row)}
          title={[time, nameOf(row), status].filter(Boolean).join(", ")}
          className={cx(
            "tone-fill block w-full rounded-sm px-2 py-1 text-left text-[0.8125rem] leading-snug",
            view === "month" ? "truncate" : "break-words py-1.5",
            status ? `tone-${toneOf(status)}` : "tone-neutral",
          )}
        >
          {time && <span className={view === "month" ? "mr-1.5" : "block"}>{time}</span>}
          <span className="font-medium">{nameOf(row)}</span>
        </button>
      );
    return (
      <button
        key={row.id}
        type="button"
        data-row={row.id}
        onClick={() => open(row)}
        className="flex min-h-11 w-full items-center gap-3 rounded-sm px-2 py-2 text-left transition-colors hover:bg-hover"
      >
        {when.type === "datetime" && (
          <span className="w-12 shrink-0 text-sm text-muted tabular-nums">{time}</span>
        )}
        <span className="min-w-0 flex-1 truncate font-medium">{nameOf(row)}</span>
        {status && <Badge>{status}</Badge>}
      </button>
    );
  };

  const dayNumber = (d: string, outside: boolean) => (
    <span
      className={cx(
        "inline-flex size-7 items-center justify-center rounded-full text-sm tabular-nums",
        d === now ? "bg-accent font-semibold text-accent-ink" : outside ? "text-muted" : "font-medium",
      )}
    >
      {Number(d.slice(8))}
    </span>
  );
  const long = (d: string) => formatDate(d, { weekday: "long", day: "numeric", month: "long" });

  let body: ReactNode;
  if (error && !rows.length) body = <Problem error={error} retry={reload} />;
  else if (narrow && view === "week")
    body = (
      <div className="-mx-2 flex flex-col gap-4">
        {days.map((d) => (
          <DayList
            key={d}
            title={long(d)}
            isToday={d === now}
            onAdd={mayAdd ? () => startAdd(d) : undefined}
            addLabel={`Add ${name} on ${long(d)}`}
          >
            {(byDay.get(d) ?? []).map((row) => entry(row, "line"))}
          </DayList>
        ))}
      </div>
    );
  else if (narrow)
    body = (
      <div className="-mx-2 flex flex-col gap-5">
        <div className="grid grid-cols-7 gap-y-1">
          <Weekdays days={days} short />
          {days.map((d) => {
            const found = byDay.get(d) ?? [];
            return (
              <button
                key={d}
                type="button"
                aria-pressed={d === day}
                aria-label={`${long(d)}, ${found.length} ${found.length === 1 ? name : table.name.toLowerCase()}`}
                onClick={() => setDay(d)}
                className={cx(
                  "flex h-12 flex-col items-center justify-center gap-0.5 rounded-sm",
                  d === day && "bg-raised",
                )}
              >
                {dayNumber(d, d.slice(0, 7) !== day.slice(0, 7))}
                <span className="flex h-1.5 gap-0.5">
                  {found.slice(0, 3).map((row) => (
                    <span
                      key={row.id}
                      className={cx(
                        "size-1.5 rounded-full bg-[var(--tone)]",
                        tint ? `tone-${toneOf(text(tint, row) || "none")}` : "tone-blue",
                      )}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <DayList
          title={long(day)}
          isToday={day === now}
          onAdd={mayAdd ? () => startAdd(day) : undefined}
          addLabel={`Add ${name} on ${long(day)}`}
        >
          {(byDay.get(day) ?? []).map((row) => entry(row, "line"))}
        </DayList>
      </div>
    );
  else
    body = (
      <div className="grid grid-cols-7 gap-1">
        <Weekdays days={days} />
        {days.map((d) => {
          const found = byDay.get(d) ?? [];
          const outside = view === "month" && d.slice(0, 7) !== day.slice(0, 7);
          const room = view === "week" ? found.length : found.length > 3 ? 2 : 3;
          return (
            // biome-ignore lint/a11y/useKeyWithClickEvents: the day number is a button that does the same
            // biome-ignore lint/a11y/noStaticElementInteractions: a larger target for the mouse only
            <div
              key={d}
              data-day={d}
              onClick={(event) => mayAdd && event.target === event.currentTarget && startAdd(d)}
              className={cx(
                "flex min-w-0 flex-col gap-1 rounded-sm p-1.5",
                view === "week" ? "min-h-80" : "min-h-28",
                outside ? "bg-transparent" : "bg-[var(--well)]",
                mayAdd && "cursor-pointer",
              )}
            >
              {mayAdd ? (
                <button
                  type="button"
                  aria-label={`Add ${name} on ${long(d)}`}
                  onClick={() => startAdd(d)}
                  className="self-start rounded-full hover:bg-hover"
                >
                  {dayNumber(d, outside)}
                </button>
              ) : (
                <span className="self-start">{dayNumber(d, outside)}</span>
              )}
              {found.slice(0, room).map((row) => entry(row, "chip"))}
              {found.length > room && (
                <button
                  type="button"
                  onClick={() => {
                    setDay(d);
                    setView("week");
                  }}
                  className="rounded-sm px-2 py-0.5 text-left text-[0.8125rem] text-muted hover:text-ink"
                >
                  {found.length - room} more
                </button>
              )}
            </div>
          );
        })}
      </div>
    );

  return (
    <section
      {...dom(rest)}
      className={cx("flex min-w-0 flex-col gap-5 rounded-md bg-surface p-4 sm:p-6", className)}
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-3">
        <h2 aria-live="polite" className="mr-auto min-w-40">
          {heading}
        </h2>
        <div className="flex items-center gap-1 max-sm:-ml-3">
          <Button variant="ghost" icon="chevron-left" label={`Previous ${view}`} onClick={() => go(-1)} />
          <Button variant="ghost" onClick={() => setDay(now)}>
            Today
          </Button>
          <Button variant="ghost" icon="chevron-right" label={`Next ${view}`} onClick={() => go(1)} />
        </div>
        <fieldset aria-label="View" className="flex gap-1 rounded-sm bg-raised p-1 max-sm:ml-auto">
          {(["month", "week"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cx(
                "hit min-h-8 rounded-sm px-3 text-sm font-medium",
                view === v ? "bg-[var(--pop)]" : "text-muted hover:text-ink",
              )}
            >
              {v === "month" ? "Month" : "Week"}
            </button>
          ))}
        </fieldset>
        {mayAdd && !narrow && (
          <Button variant="primary" icon="plus" onClick={() => startAdd(day)}>
            Add {name}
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

function Weekdays({ days, short }: { days: string[]; short?: boolean }) {
  return days.slice(0, 7).map((d) => (
    <div key={d} aria-hidden="true" className={cx("pb-1 text-sm text-muted", short ? "text-center" : "px-2")}>
      {formatDate(d, { weekday: short ? "narrow" : "short" })}
    </div>
  ));
}

function DayList({
  title,
  isToday,
  onAdd,
  addLabel,
  children,
}: {
  title: string;
  isToday: boolean;
  onAdd?: () => void;
  addLabel: string;
  children: ReactNode[];
}) {
  return (
    <section aria-label={title}>
      <header className="flex min-h-11 items-center justify-between gap-2 pl-2">
        <h3 className={cx("text-[0.9375rem]", isToday && "text-accent-text")}>{title}</h3>
        {onAdd && <Button variant="ghost" icon="plus" label={addLabel} onClick={onAdd} />}
      </header>
      {children.length ? children : <p className="px-2 text-sm text-muted">Nothing planned</p>}
    </section>
  );
}
