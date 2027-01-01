import { z } from "zod";
import type { AppInfo, Blueprint, Change, Field, FieldType, Table, Upload, Value } from "../shared/types.ts";
import { compileScreen } from "./compile.ts";
import { parseNumber } from "./data.ts";
import { Problem } from "./errors.ts";

export const FIELD_TYPES = [
  "text",
  "longtext",
  "number",
  "money",
  "date",
  "datetime",
  "checkbox",
  "choice",
  "link",
  "email",
  "phone",
  "url",
] as const satisfies readonly FieldType[];

const RESERVED = new Set(["id", "created_at", "updated_at"]);

const fieldId = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,48}$/, "Ids are lowercase letters, digits and _ and start with a letter.")
  .refine((id) => !RESERVED.has(id), "id, created_at and updated_at exist on every row already.");
const tableId = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,48}$/, "Ids are lowercase letters, digits and _ and start with a letter.")
  .refine((id) => !id.startsWith("sqlite_"), "This name is reserved.");

export const fieldSchema = z.object({
  id: fieldId,
  name: z.string().min(1).max(60),
  type: z.enum(FIELD_TYPES),
  options: z.array(z.string().min(1).max(60)).max(40).optional(),
  table: z.string().optional(),
  required: z.boolean().optional(),
  hidden: z.boolean().optional(),
});

export const tableSchema = z.object({
  id: tableId,
  name: z.string().min(1).max(60),
  singular: z.string().min(1).max(60),
  fields: z.array(fieldSchema).min(1).max(80),
  access: z.enum(["everyone", "admins"]).default("everyone"),
  public: z.enum(["none", "add", "read"]).default("none"),
  hidden: z.boolean().optional(),
});

export const appSchema = z.object({
  name: z.string().trim().min(1).max(60),
  about: z.string().max(400),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, "Use a hex colour like #0b6e3e."),
  currency: z.string().regex(/^[A-Z]{3}$/, "Use a currency code like EUR."),
  locale: z.string().refine((tag) => {
    try {
      return Intl.getCanonicalLocales(tag).length === 1;
    } catch {
      return false;
    }
  }, "Use a language code like en-GB."),
  timezone: z.string().refine((zone) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  }, "Use a timezone like Europe/Vienna."),
});

export const screenSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]{0,40}$/, "Screen ids are lowercase letters, digits and -."),
  name: z.string().min(1).max(40),
  icon: z.string().max(40).default("layout-grid"),
  access: z.enum(["everyone", "admins", "public"]).default("everyone"),
  source: z.string().min(1).max(120_000),
});

export const blueprintSchema = z.object({
  app: appSchema,
  tables: z.array(tableSchema).max(60),
  screens: z.array(screenSchema).max(60),
});

export const DEFAULT_COLOR = "#0b6e3e";

export const emptyBlueprint = (app: Partial<AppInfo> = {}): Blueprint => ({
  app: {
    name: "My business",
    about: "",
    color: DEFAULT_COLOR,
    currency: "EUR",
    locale: "en-GB",
    timezone: "UTC",
    ...app,
  },
  tables: [],
  screens: [],
});

/** Checks an imported file and compiles its screens again. Compiled code from outside is never trusted. */
export function readBlueprint(input: unknown): Blueprint {
  const parsed = blueprintSchema.safeParse(input);
  if (!parsed.success) throw new Problem(`This is not a valid app file. ${firstIssue(parsed.error)}`);
  const { app, tables, screens } = parsed.data;
  checkLinks(tables);
  return { app, tables, screens: screens.map((s) => ({ ...s, compiled: compileScreen(s.source) })) };
}

export const firstIssue = (error: z.ZodError): string => {
  const issue = error.issues[0];
  return issue ? `${issue.path.length ? `${issue.path.join(".")}: ` : ""}${issue.message}` : "";
};

/** Adds new tables and fields and updates existing ones. A field that is left out stays as it was. */
export function mergeTables(current: Table[], incoming: Table[]): Table[] {
  const tables = [...current];
  for (const next of incoming) {
    const index = tables.findIndex((t) => t.id === next.id);
    const previous = tables[index];
    if (!previous) {
      tables.push(next);
      continue;
    }
    const fields = [...previous.fields];
    for (const field of next.fields) {
      const at = fields.findIndex((f) => f.id === field.id);
      if (at === -1) fields.push(field);
      else fields[at] = { ...field, hidden: field.hidden ?? false };
    }
    tables[index] = { ...previous, ...next, hidden: false, fields };
  }
  checkLinks(tables);
  return tables;
}

/** An old version's tables, plus everything that was added since, hidden. */
export function withRemoved(old: Table[], current: Table[]): Table[] {
  const restored = old.map((table) => {
    const now = current.find((t) => t.id === table.id);
    const since = now?.fields.filter((f) => !table.fields.some((o) => o.id === f.id)) ?? [];
    return {
      ...table,
      fields: [...table.fields, ...since.map((f) => ({ ...f, hidden: true, required: false }))],
    };
  });
  const added = current.filter((t) => !old.some((o) => o.id === t.id));
  return [...restored, ...added.map((t) => ({ ...t, hidden: true }))];
}

function checkLinks(tables: Table[]): void {
  const ids = new Set(tables.map((t) => t.id));
  for (const table of tables) {
    for (const field of table.fields) {
      if (field.type === "link" && !ids.has(field.table ?? ""))
        throw new Problem(`${table.id}.${field.id} links to "${field.table}", which is not a table.`);
      if (field.type === "choice" && !field.options?.length)
        throw new Problem(`${table.id}.${field.id} is a choice and needs options.`);
    }
  }
}

/** What applying the draft would change, in words the owner can check. */
export function compare(live: Blueprint, draft: Blueprint): Change[] {
  const changes: Change[] = [];
  const shown = (fields: Field[]) => fields.filter((f) => !f.hidden);

  const labels: Record<keyof AppInfo, string> = {
    name: "Business name",
    about: "Description",
    color: "Colour",
    currency: "Currency",
    locale: "Language",
    timezone: "Timezone",
  };
  for (const key of Object.keys(labels) as (keyof AppInfo)[]) {
    if (live.app[key] !== draft.app[key])
      changes.push({ kind: "changed", what: "app", label: `${labels[key]}: ${draft.app[key]}` });
  }

  for (const table of draft.tables) {
    const before = live.tables.find((t) => t.id === table.id && !t.hidden);
    const warning =
      table.public !== "none" && !table.hidden && before?.public !== table.public
        ? table.public === "read"
          ? `Anyone with the link can read every row in ${table.name}.`
          : `Anyone with the link can add rows to ${table.name}.`
        : undefined;
    if (table.hidden) {
      if (before) changes.push({ kind: "removed", what: "table", label: table.name });
      continue;
    }
    if (!before) {
      changes.push({
        kind: "added",
        what: "table",
        label: `${table.name} (${shown(table.fields).length} fields)`,
        warning,
      });
      continue;
    }
    for (const field of table.fields) {
      const old = before.fields.find((f) => f.id === field.id && !f.hidden);
      const label = `${table.name}: ${field.name}`;
      if (!old && !field.hidden) changes.push({ kind: "added", what: "field", label });
      else if (old && field.hidden) changes.push({ kind: "removed", what: "field", label });
      else if (old && !same({ ...old, hidden: false }, { ...field, hidden: false }))
        changes.push({ kind: "changed", what: "field", label });
    }
    if (before.name !== table.name || before.access !== table.access || before.public !== table.public)
      changes.push({ kind: "changed", what: "table", label: table.name, warning });
  }

  for (const screen of draft.screens) {
    const before = live.screens.find((s) => s.id === screen.id);
    const warning =
      screen.access === "public" && before?.access !== "public"
        ? `Anyone with the link can open ${screen.name}.`
        : undefined;
    if (!before) changes.push({ kind: "added", what: "screen", label: screen.name, warning });
    else if (!same(before, screen))
      changes.push({ kind: "changed", what: "screen", label: screen.name, warning });
  }
  for (const screen of live.screens) {
    if (!draft.screens.some((s) => s.id === screen.id))
      changes.push({ kind: "removed", what: "screen", label: screen.name });
  }
  const order = (b: Blueprint, other: Blueprint) =>
    b.screens.map((s) => s.id).filter((id) => other.screens.some((s) => s.id === id));
  if (!same(order(live, draft), order(draft, live)))
    changes.push({ kind: "changed", what: "app", label: "Order of screens" });
  return changes;
}

const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sorted = (value: unknown): unknown =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value)
          .filter(([, v]) => v !== undefined)
          .sort(([a], [b]) => a.localeCompare(b)),
      )
    : value;

export const snake = (text: string, fallback: string) => {
  const id = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return /^[a-z]/.test(id) ? id : `${fallback}${id ? `_${id}` : ""}`;
};

/** Guesses a table from a spreadsheet: a type per column, from what its cells look like. */
export function tableFromUpload(
  upload: Upload,
  taken: string[],
): { table: Table; rows: Record<string, Value>[] } {
  const plain = upload.name.replace(/\.(csv|tsv|xlsx?)$/i, "").trim() || "Sheet";
  const name = plain.charAt(0).toUpperCase() + plain.slice(1);
  const unique = (id: string, used: Set<string>) => {
    let candidate = id;
    for (let n = 2; used.has(candidate); n++) candidate = `${id}_${n}`;
    used.add(candidate);
    return candidate;
  };
  const id = unique(snake(name, "sheet"), new Set(taken));
  const used = new Set(RESERVED);
  const columns = upload.columns
    .map((column, index) => ({ column: column.trim(), cells: upload.rows.map((r) => r[index] ?? null) }))
    .filter(({ column, cells }) => column || cells.some((c) => c !== null && c !== ""));
  const fields = columns.map(({ column, cells }, index): Field => {
    const label = column || `Column ${index + 1}`;
    return { id: unique(snake(label, "field"), used), name: label.slice(0, 60), ...guessType(label, cells) };
  });
  if (!fields.length) throw new Problem(`${upload.name} has no columns.`);
  const rows = upload.rows
    .map((_, r) =>
      Object.fromEntries(fields.map((field, c) => [field.id, tidy(field, columns[c]?.cells[r] ?? null)])),
    )
    .filter((row) => Object.values(row).some((v) => v !== null));
  const singular = /[^s]s$/i.test(name) ? name.slice(0, -1) : name;
  return {
    table: { id, name: name.slice(0, 60), singular, fields, access: "everyone", public: "none" },
    rows,
  };
}

const DATE = /^(\d{4}-\d{2}-\d{2})(T.*)?$|^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/;
const MONEY_NAME = /price|cost|amount|total|fee|paid|revenue|budget|salary|preis|betrag|kosten/i;

function guessType(name: string, cells: Value[]): Pick<Field, "type" | "options"> {
  const filled = cells.filter((c) => c !== null && c !== "");
  if (!filled.length) return { type: "text" };
  const texts = filled.map((c) => String(c).trim());
  const all = (test: (text: string) => boolean) => texts.every(test);
  if (filled.every((c) => typeof c === "boolean") || all((t) => /^(yes|no|true|false|x)$/i.test(t)))
    return { type: "checkbox" };
  if (all((t) => /^\S+@\S+\.\S+$/.test(t))) return { type: "email" };
  if (all((t) => /^https?:\/\//i.test(t))) return { type: "url" };
  if (all((t) => DATE.test(t))) return { type: "date" };
  if (/phone|tel|mobile/i.test(name) && all((t) => /^[+\d][\d\s()/.-]{5,}$/.test(t)))
    return { type: "phone" };
  // A leading zero or a very long number is a code, not a quantity.
  if (
    all(
      (t) =>
        /^[^\w]{0,3}-?[\d.,\s]+\s?[€$£%]?$/.test(t) &&
        !/^0\d/.test(t) &&
        t.length < 16 &&
        !Number.isNaN(parseNumber(t)),
    )
  )
    return { type: MONEY_NAME.test(name) || texts.some((t) => /[€$£]/.test(t)) ? "money" : "number" };
  const distinct = [...new Set(texts)];
  if (distinct.length <= 8 && texts.length >= distinct.length * 3 && distinct.every((t) => t.length <= 30))
    return { type: "choice", options: distinct };
  return { type: texts.some((t) => t.length > 120 || t.includes("\n")) ? "longtext" : "text" };
}

function tidy(field: Field, value: Value): Value {
  if (value === null || value === "") return null;
  const text = String(value).trim();
  if (field.type === "date") return toIsoDate(text);
  if (field.type === "number" || field.type === "money")
    return typeof value === "number" ? value : parseNumber(text);
  if (field.type === "checkbox") return value === true || /^(yes|true|x)$/i.test(text);
  return text || null;
}

/** Reads ISO dates and day-first dates, or month-first when the day position is above 12. */
function toIsoDate(text: string): string | null {
  if (/^\d{4}-/.test(text)) return text.slice(0, 10);
  const [a = 0, b = 0, c = 0] = text.split(/[./-]/).map(Number);
  const [day, month] = b > 12 ? [b, a] : [a, b];
  const year = c < 100 ? 2000 + c : c;
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 && !Number.isNaN(Date.parse(iso)) ? iso : null;
}

export function toCsv(table: Table, rows: Record<string, Value>[]): string {
  const fields = table.fields.filter((f) => !f.hidden);
  const cell = (value: Value | undefined) => {
    if (value === null || value === undefined) return "";
    // A spreadsheet runs text starting with these as a formula. Plain numbers and phone numbers are safe.
    const formula =
      typeof value === "string" && /^[=+\-@\t\r]/.test(value) && !/^[+-][\d\s().,-]*$/.test(value);
    const text = formula ? `'${value}` : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [
    ["id", ...fields.map((f) => f.name)].map(cell).join(","),
    ...rows.map((row) => [row.id, ...fields.map((f) => row[f.id])].map(cell).join(",")),
  ].join("\r\n");
}
