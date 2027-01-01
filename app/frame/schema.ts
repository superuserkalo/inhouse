import type { Field, Filter, FilterOp, ListQuery, Row, Table, Value } from "@shared/types.ts";
import { dayOf, display, toNumber } from "./format.ts";
import { ScreenError, session } from "./runtime.ts";

const OPS = new Set<FilterOp>(["=", "!=", ">", ">=", "<", "<=", "contains", "in", "empty", "not_empty"]);
const SYSTEM: Field[] = [
  { id: "id", name: "ID", type: "text" },
  { id: "created_at", name: "Added", type: "datetime" },
  { id: "updated_at", name: "Changed", type: "datetime" },
];
const SEARCHABLE = new Set(["text", "longtext", "choice", "email", "phone", "url"]);

const squash = (text: unknown) =>
  String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

export const visibleFields = (table: Table) => table.fields.filter((f) => !f.hidden);

const list = (items: { id: string }[]) => items.map((i) => i.id).join(", ") || "none";

/** Finds a table by id, and forgives its name, its singular and different spelling. */
export function resolveTable(id: unknown): Table {
  const tables = session().tables.filter((t) => !t.hidden);
  const wanted = squash(id);
  const found =
    tables.find((t) => t.id === id) ??
    tables.find((t) => [t.id, t.name, t.singular].some((name) => squash(name) === wanted));
  if (found) return found;
  throw new ScreenError(
    id
      ? `There is no table "${String(id)}". Tables: ${list(tables)}.`
      : `A table id is missing. Tables: ${list(tables)}.`,
  );
}

export function resolveField(table: Table, id: unknown): Field {
  const fields = [...visibleFields(table), ...SYSTEM];
  const wanted = squash(id);
  const found =
    fields.find((f) => f.id === id) ??
    fields.find((f) => squash(f.id) === wanted || squash(f.name) === wanted) ??
    // "customer_id" for a link called "customer".
    fields.find((f) => f.type === "link" && `${squash(f.id)}id` === wanted);
  if (found) return found;
  throw new ScreenError(
    `${table.name} (${table.id}) has no field "${String(id)}". Fields: ${list(visibleFields(table))}.`,
  );
}

const isSystem = (id: string) => SYSTEM.some((f) => f.id === id);

/** The field that names a row: a text field called name or title, else the first text, else the first field. */
export function titleField(table: Table): Field {
  const fields = visibleFields(table);
  return (
    fields.find((f) => f.type === "text" && /(^|_)(name|title|subject|label)$/.test(f.id)) ??
    fields.find((f) => f.type === "text") ??
    fields.find((f) => f.type === "link") ??
    fields[0] ??
    (SYSTEM[0] as Field)
  );
}

export const isEmpty = (value: unknown): value is null | undefined | "" =>
  value === null || value === undefined || value === "";

/** Turns whatever a screen passes for a field into the value that is stored. */
export function coerce(field: Field, value: unknown): Value {
  if (field.type === "checkbox")
    return value === true || value === 1 || /^(true|yes|1|on)$/i.test(String(value));
  if (isEmpty(value) || (typeof value === "string" && value.trim() === "")) return null;
  if (value instanceof Date) return field.type === "date" ? dayOf(value) : value.toISOString();
  if (typeof value === "object") {
    if ("id" in value) return String(value.id);
    throw new ScreenError(
      `The value for "${field.id}" must be text, a number, true, false or null, not an object.`,
    );
  }
  switch (field.type) {
    case "number":
    case "money":
      return toNumber(value) ?? String(value);
    case "date":
      return dayOf(value as string) || String(value);
    case "choice":
      return field.options?.find((o) => squash(o) === squash(value)) ?? String(value);
    default:
      return String(value);
  }
}

export function coerceValues(table: Table, values: Record<string, unknown>): Record<string, Value> {
  const clean: Record<string, Value> = {};
  for (const [key, value] of Object.entries(values ?? {})) {
    if (value === undefined || isSystem(key)) continue;
    const field = resolveField(table, key);
    clean[field.id] = coerce(field, value);
  }
  return clean;
}

type Condition = Value | Value[] | { [op: string]: unknown } | undefined;
export type Where = Filter[] | Record<string, Condition>;
export type Order =
  string | { field: string; direction?: string } | (string | { field: string; direction?: string })[];

export interface RowsQuery {
  /** `{ status: "Open", due: { "<": today() } }` or a list of filters. `undefined` values are skipped. */
  where?: Where;
  search?: string;
  /** "due", or "-due" for newest first. */
  order?: Order;
  limit?: number;
  offset?: number;
}

const OP_NAMES: Record<string, FilterOp> = {
  "==": "=",
  "===": "=",
  eq: "=",
  "!==": "!=",
  "<>": "!=",
  neq: "!=",
  ne: "!=",
  not: "!=",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  like: "contains",
  includes: "contains",
};

function filter(table: Table, name: string, op: string, value: unknown): Filter {
  const field = resolveField(table, name);
  const known = OPS.has(op as FilterOp) ? (op as FilterOp) : OP_NAMES[op.toLowerCase()];
  if (!known) throw new ScreenError(`"${op}" is not a filter. Use ${[...OPS].join(", ")}.`);
  if (known === "empty" || known === "not_empty") {
    const flip = value === false;
    return { field: field.id, op: flip ? (known === "empty" ? "not_empty" : "empty") : known };
  }
  if (known === "in" || Array.isArray(value)) {
    const values = (Array.isArray(value) ? value : [value]).map((v) => coerce(field, v));
    return { field: field.id, op: "in", value: values };
  }
  if (known === "contains") return { field: field.id, op: known, value: String(value ?? "") };
  const clean = coerce(field, value);
  if (clean === null) return { field: field.id, op: known === "!=" ? "not_empty" : "empty" };
  return { field: field.id, op: known, value: clean };
}

export function toFilters(table: Table, where: Where | undefined): Filter[] {
  if (!where) return [];
  if (Array.isArray(where))
    return where
      .filter(Boolean)
      .map((f) =>
        Array.isArray(f)
          ? filter(table, f[0], String(f[1]), f[2])
          : filter(table, f.field, f.op ?? "=", f.value),
      );
  return Object.entries(where).flatMap(([name, condition]) => {
    if (condition === undefined) return [];
    if (condition && typeof condition === "object" && !Array.isArray(condition)) {
      if ("op" in condition) return [filter(table, name, String(condition.op), condition.value)];
      return Object.entries(condition)
        .filter(([, value]) => value !== undefined)
        .map(([op, value]) => filter(table, name, op, value));
    }
    return [filter(table, name, "=", condition)];
  });
}

export function toOrder(table: Table, order: Order | undefined): ListQuery["order"] {
  if (!order) return [];
  return (Array.isArray(order) ? order : [order]).filter(Boolean).map((entry) => {
    const name = typeof entry === "string" ? entry : entry.field;
    const [, minus, field = "", word] = /^(-?)\s*(\S+)(?:\s+(asc|desc))?$/i.exec(name) ?? [null, "", name];
    const direction = typeof entry === "string" ? word : entry.direction;
    return {
      field: resolveField(table, field).id,
      direction: minus || direction?.toLowerCase() === "desc" ? "desc" : "asc",
    };
  });
}

export function toQuery(table: Table, query: RowsQuery = {}): ListQuery {
  const where = toFilters(table, query.where);
  const order = toOrder(table, query.order);
  return {
    ...(where.length ? { where } : {}),
    ...(query.search?.trim() ? { search: query.search.trim() } : {}),
    ...(order?.length ? { order } : {}),
    limit: Math.min(Math.max(Math.trunc(toNumber(query.limit) ?? 1000), 1), 1000),
    ...(query.offset ? { offset: query.offset } : {}),
  };
}

const comparable = (field: Field | undefined, value: Value | undefined): string | number | null => {
  if (isEmpty(value)) return null;
  if (typeof value === "boolean") return Number(value);
  if (field?.type === "number" || field?.type === "money" || field?.type === "checkbox")
    return toNumber(value);
  return String(value);
};

const compare = (a: string | number | null, b: string | number | null): number => {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
};

function matches(table: Table, row: Row, { field: id, op, value }: Filter): boolean {
  const field = table.fields.find((f) => f.id === id);
  const own = comparable(field, row[id]);
  if (op === "empty") return own === null;
  if (op === "not_empty") return own !== null;
  if (op === "in") return (Array.isArray(value) ? value : [value]).some((v) => comparable(field, v) === own);
  const other = comparable(field, value as Value);
  if (op === "=") return own === other;
  if (op === "!=") return own !== other;
  if (own === null || other === null) return false;
  if (op === "contains") return String(own).toLowerCase().includes(String(other).toLowerCase());
  // Plain comparison, as SQLite does it, so a day sorts before any time on that day.
  const order =
    typeof own === "number" && typeof other === "number"
      ? own - other
      : own < other
        ? -1
        : own > other
          ? 1
          : 0;
  return op === ">" ? order > 0 : op === ">=" ? order >= 0 : op === "<" ? order < 0 : order <= 0;
}

/** Filters, searches and sorts rows that are already here. `text` gives what a person sees, links included. */
export function applyQuery(
  table: Table,
  rows: Row[],
  query: ListQuery,
  text: (field: Field, row: Row) => string = (field, row) => display(field, row[field.id]),
): Row[] {
  const fields = visibleFields(table).filter((f) => SEARCHABLE.has(f.type) || f.type === "link");
  const words = (query.search ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const found = rows.filter((row) => {
    if (!(query.where ?? []).every((f) => matches(table, row, f))) return false;
    if (!words.length) return true;
    const haystack = fields
      .map((f) => text(f, row))
      .join(" ")
      .toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
  if (!query.order?.length) return found;
  const order = query.order.map(({ field: id, direction }) => {
    const field = table.fields.find((f) => f.id === id);
    const key = (row: Row) => {
      if (field?.type === "link") return text(field, row) || null;
      if (field?.type === "choice" && field.options?.length) {
        const index = field.options.indexOf(String(row[id]));
        return index < 0 ? null : index;
      }
      return comparable(field, row[id]);
    };
    return { key, sign: direction === "desc" ? -1 : 1 };
  });
  return [...found].sort((a, b) => {
    for (const { key, sign } of order) {
      const [x, y] = [key(a), key(b)];
      if (x === y) continue;
      if (x === null) return 1;
      if (y === null) return -1;
      const result = compare(x, y);
      if (result) return result * sign;
    }
    return 0;
  });
}

/** What the person looking at the screen may do with a table. The server checks this again. */
export function can(table: Table, action: "add" | "edit"): boolean {
  if (session().me.role !== "public") return true;
  return action === "add" && table.public !== "none";
}
