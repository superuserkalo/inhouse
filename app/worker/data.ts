import { DurableObject } from "cloudflare:workers";
import type {
  Actor,
  DataRequest,
  DataResults,
  Field,
  Filter,
  ListQuery,
  Row,
  Table,
  Value,
} from "../shared/types.ts";
import { canBuild, canSeeTable, checkData, visibleTable } from "./access.ts";
import type { Action } from "./actions.ts";
import { shortId } from "./crypto.ts";
import { attempt, message, type Outcome, Problem } from "./errors.ts";

type RowAction = Extract<Action, { do: `rows.${string}` }>;
type Raw = Record<string, SqlStorageValue>;
const MAX_ROWS = 1000;
const SEARCHABLE = new Set(["text", "longtext", "choice", "email", "phone", "url"]);
const quote = (id: string) => `"${id.replaceAll('"', '""')}"`;

/** The rows of one business, live or draft. Holds nothing else, so reports may run any read-only SQL. */
export class Data extends DurableObject<Env> {
  private sql = this.ctx.storage.sql;
  private tables: Table[] = this.ctx.storage.kv.get<Table[]>("tables") ?? [];

  /** Adds whatever tables and columns are missing. Never removes any. */
  sync(tables: Table[]): void {
    for (const table of tables) {
      this.sql.exec(
        `CREATE TABLE IF NOT EXISTS ${quote(table.id)} (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
      );
      const existing = new Set(
        this.sql
          .exec<{ name: string }>(`SELECT name FROM pragma_table_info(?)`, table.id)
          .toArray()
          .map((c) => c.name),
      );
      for (const field of table.fields) {
        if (!existing.has(field.id))
          this.sql.exec(`ALTER TABLE ${quote(table.id)} ADD COLUMN ${quote(field.id)} ${affinity(field)}`);
      }
    }
    this.tables = tables;
    this.ctx.storage.kv.put("tables", tables);
  }

  run<R extends DataRequest>(actor: Actor, request: R): Promise<Outcome<DataResults[R["op"]]>> {
    return attempt(() => {
      checkData(actor, this.tables, request);
      return this.handle(actor, request) as DataResults[R["op"]];
    });
  }

  private handle(actor: Actor, request: DataRequest): DataResults[DataRequest["op"]] {
    if (request.op === "sql") return { rows: this.select(actor, request.sql, request.params ?? []) };
    const table = visibleTable(actor, this.table(request.table));
    switch (request.op) {
      case "list":
        return this.list(table, request);
      case "get":
        return this.get(table, request.id);
      case "add":
        return this.add(table, request.values);
      case "update":
        return this.update(table, request.id, request.values);
      case "remove":
        return this.remove(table, request.id);
    }
  }

  /** Adds many rows at once, all or nothing. Rows may bring their own ids. */
  addMany(tableId: string, rows: Record<string, Value>[]): Promise<Outcome<number>> {
    return attempt(() => {
      const table = this.table(tableId);
      this.ctx.storage.transactionSync(() => {
        for (const row of rows) this.add(table, row);
      });
      return rows.length;
    });
  }

  /** Runs a change the assistant proposed. Without `commit` it only checks that the change is possible. */
  write(actor: Actor, action: RowAction, commit: boolean): Promise<Outcome<string[]>> {
    return attempt(() => {
      const table = visibleTable(actor, this.table(action.table));
      checkData(actor, this.tables, { op: "add", table: table.id, values: {} });
      let ids: string[] = [];
      const rollback = new Error("rollback");
      try {
        this.ctx.storage.transactionSync(() => {
          if (action.do === "rows.add") ids = action.rows.map((row) => this.add(table, row).id);
          else if (action.do === "rows.update")
            ids = action.rows.map(({ id, values }) => this.update(table, id, values).id);
          else
            ids = action.ids.map((id) => {
              if (!this.remove(table, id).removed)
                throw new Problem(`${table.name} has no row with the id "${id}".`);
              return id;
            });
          if (!commit) throw rollback;
        });
      } catch (error) {
        if (error !== rollback) throw error;
      }
      return ids;
    });
  }

  /** Lets the assistant reshape draft rows with SQL, for example to split one imported sheet into two tables. */
  reshape(sql: string): Promise<Outcome<number>> {
    return attempt(() => {
      if (/\b(create|alter|drop|attach|detach|pragma|vacuum|reindex)\b/i.test(sql))
        throw new Problem(
          "Only INSERT, UPDATE and DELETE work here. Use save_tables to change tables and fields.",
        );
      try {
        return this.sql.exec(sql).rowsWritten;
      } catch (error) {
        throw new Problem(`The query failed: ${message(error)}`);
      }
    });
  }

  /** Rows exactly as stored, newest first, for copying into another `Data`. */
  dump(tableId: string, limit: number, offset: number): Raw[] {
    return this.sql
      .exec(`SELECT * FROM ${quote(tableId)} ORDER BY created_at DESC, id LIMIT ? OFFSET ?`, limit, offset)
      .toArray();
  }

  load(tableId: string, rows: Raw[]): void {
    this.ctx.storage.transactionSync(() => {
      for (const row of rows) {
        const columns = Object.keys(row);
        this.sql.exec(
          `INSERT OR REPLACE INTO ${quote(tableId)} (${columns.map(quote).join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
          ...Object.values(row),
        );
      }
    });
  }

  counts(): Record<string, number> {
    return Object.fromEntries(
      this.tables.map((t) => [
        t.id,
        this.sql.exec<{ n: number }>(`SELECT count(*) AS n FROM ${quote(t.id)}`).one().n,
      ]),
    );
  }

  clear(): void {
    for (const table of this.tables) this.sql.exec(`DROP TABLE IF EXISTS ${quote(table.id)}`);
    this.tables = [];
    this.ctx.storage.kv.delete("tables");
  }

  async destroy(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  private table(id: string): Table {
    const table = this.tables.find((t) => t.id === id);
    if (table) return table;
    const known = this.tables.filter((t) => !t.hidden).map((t) => t.id);
    throw new Problem(`There is no table "${id}". Tables: ${known.join(", ") || "none yet"}.`, 404);
  }

  private column(table: Table, id: string): string {
    if (id === "id" || id === "created_at" || id === "updated_at") return quote(id);
    if (table.fields.some((f) => f.id === id)) return quote(id);
    throw new Problem(
      `${table.name} has no field "${id}". Fields: ${table.fields.map((f) => f.id).join(", ")}.`,
    );
  }

  private list(table: Table, query: ListQuery): DataResults["list"] {
    const conditions: string[] = [];
    const params: SqlStorageValue[] = [];
    for (const filter of query.where ?? []) {
      const field = table.fields.find((f) => f.id === filter.field);
      const [condition, values] = filterSql(this.column(table, filter.field), filter, field);
      conditions.push(condition);
      params.push(...values);
    }
    const search = query.search?.trim();
    if (search) {
      const columns = table.fields.filter((f) => SEARCHABLE.has(f.type) && !f.hidden);
      if (columns.length) {
        conditions.push(`(${columns.map((f) => `${quote(f.id)} LIKE ? ESCAPE '\\'`).join(" OR ")})`);
        params.push(...columns.map(() => like(search)));
      }
    }
    const where = conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";
    const order = (query.order ?? []).map(
      (o) => `${this.column(table, o.field)} ${o.direction === "desc" ? "DESC" : "ASC"} NULLS LAST`,
    );
    const limit = Math.min(Math.max(Math.trunc(query.limit ?? 200), 1), MAX_ROWS);
    const offset = Math.max(Math.trunc(query.offset ?? 0), 0);
    const from = `FROM ${quote(table.id)}${where}`;
    return {
      total: this.sql.exec<{ n: number }>(`SELECT count(*) AS n ${from}`, ...params).one().n,
      rows: this.sql
        .exec(
          `SELECT * ${from} ORDER BY ${[...order, "created_at DESC", "id"].join(", ")} LIMIT ? OFFSET ?`,
          ...params,
          limit,
          offset,
        )
        .toArray()
        .map((raw) => toRow(table, raw)),
    };
  }

  private get(table: Table, id: string): Row | null {
    const raw = this.sql.exec(`SELECT * FROM ${quote(table.id)} WHERE id = ?`, id).toArray()[0];
    return raw ? toRow(table, raw) : null;
  }

  private add(table: Table, input: Record<string, Value>): Row {
    const { id, created_at, updated_at, ...values } = input;
    const clean = this.clean(table, values);
    for (const field of table.fields) {
      if (field.required && !field.hidden && (clean[field.id] ?? null) === null)
        throw new Problem(`${field.name} is required.`);
    }
    const now = new Date().toISOString();
    const row: Raw = {
      id: typeof id === "string" && id ? id : shortId(),
      created_at: typeof created_at === "string" ? created_at : now,
      updated_at: now,
      ...clean,
    };
    const columns = Object.keys(row);
    try {
      this.sql.exec(
        `INSERT INTO ${quote(table.id)} (${columns.map(quote).join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
        ...Object.values(row),
      );
    } catch (error) {
      if (message(error).includes("UNIQUE"))
        throw new Problem(`A row with the id "${row.id}" already exists in ${table.name}.`, 409);
      throw error;
    }
    return this.get(table, row.id as string) as Row;
  }

  private update(table: Table, id: string, input: Record<string, Value>): Row {
    const { id: _id, created_at: _created, updated_at: _updated, ...values } = input;
    const clean = this.clean(table, values);
    for (const field of table.fields) {
      if (field.required && !field.hidden && field.id in clean && clean[field.id] === null)
        throw new Problem(`${field.name} is required.`);
    }
    const row: Raw = { ...clean, updated_at: new Date().toISOString() };
    this.sql.exec(
      `UPDATE ${quote(table.id)} SET ${Object.keys(row)
        .map((c) => `${quote(c)} = ?`)
        .join(", ")} WHERE id = ?`,
      ...Object.values(row),
      id,
    );
    const updated = this.get(table, id);
    if (!updated) throw new Problem(`This ${table.singular.toLowerCase()} no longer exists.`, 404);
    return updated;
  }

  private remove(table: Table, id: string): DataResults["remove"] {
    return { removed: this.sql.exec(`DELETE FROM ${quote(table.id)} WHERE id = ?`, id).rowsWritten > 0 };
  }

  private clean(table: Table, values: Record<string, Value>): Raw {
    const clean: Raw = {};
    for (const [id, value] of Object.entries(values)) {
      const field = table.fields.find((f) => f.id === id);
      if (!field) this.column(table, id);
      else clean[id] = toStored(field, value);
    }
    return clean;
  }

  /** Runs a query and always rolls back, so nothing a query does can change data. */
  private select(actor: Actor, sql: string, params: Value[]): Record<string, Value>[] {
    const rows: Record<string, Value>[] = [];
    const rollback = new Error("rollback");
    try {
      this.ctx.storage.transactionSync(() => {
        this.hideFrom(actor);
        const cursor = this.sql.exec(sql, ...params.map((p) => (typeof p === "boolean" ? Number(p) : p)));
        for (const row of cursor) {
          rows.push(row as Record<string, Value>);
          if (rows.length >= MAX_ROWS) break;
        }
        if (cursor.rowsWritten > 0) throw new Problem("Reports can only read data.", 403);
        throw rollback;
      });
    } catch (error) {
      if (error === rollback) return rows;
      if (error instanceof Problem) throw error;
      const reason = message(error).toLowerCase();
      const closed = this.tables.find(
        (t) => !canSeeTable(actor, t) && reason.includes(`no such table: ${t.id}`),
      );
      if (closed) throw new Problem(`You do not have access to ${closed.name}.`, 403);
      throw new Problem(`The query failed: ${message(error)}`);
    }
    return rows;
  }

  /**
   * Takes away everything this person may not see, for the rest of the transaction. Every table gets a random name that
   * a query cannot know. Open tables come back as a view with exactly the fields this person may see. What exists is
   * read from the database itself, so a table or field the app no longer knows about stays closed too.
   */
  private hideFrom(actor: Actor): void {
    if (canBuild(actor)) return;
    const existing = this.sql
      .exec<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT GLOB '_cf_*' AND name NOT GLOB 'sqlite_*'",
      )
      .toArray();
    for (const { name } of existing) {
      const secret = quote(`hidden_${shortId(20)}`);
      this.sql.exec(`ALTER TABLE ${quote(name)} RENAME TO ${secret}`);
      const table = this.tables.find((t) => t.id === name);
      if (!table || !canSeeTable(actor, table)) continue;
      const visible = visibleTable(actor, table).fields.map((f) => f.id);
      const columns = ["id", "created_at", "updated_at", ...visible].map(quote).join(", ");
      this.sql.exec(`CREATE VIEW ${quote(name)} AS SELECT ${columns} FROM ${secret}`);
    }
  }
}

const affinity = (field: Field) =>
  field.type === "number" || field.type === "money" ? "REAL" : field.type === "checkbox" ? "INTEGER" : "TEXT";

const like = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

function filterSql(column: string, filter: Filter, field?: Field): [string, SqlStorageValue[]] {
  const one = (value: Value | undefined): SqlStorageValue => {
    if (typeof value === "boolean") return Number(value);
    if (field && (field.type === "number" || field.type === "money") && value !== null && value !== "")
      return Number(value);
    return value ?? null;
  };
  const { op, value } = filter;
  switch (op) {
    case "empty":
      return [`(${column} IS NULL OR ${column} = '')`, []];
    case "not_empty":
      return [`(${column} IS NOT NULL AND ${column} <> '')`, []];
    case "contains":
      return [`${column} LIKE ? ESCAPE '\\'`, [like(String(value ?? ""))]];
    case "in": {
      const values = (Array.isArray(value) ? value : [value ?? null]).map(one);
      return values.length ? [`${column} IN (${values.map(() => "?").join(", ")})`, values] : ["0", []];
    }
    case "=":
      return [`${column} IS ?`, [one(value as Value)]];
    case "!=":
      return [`${column} IS NOT ?`, [one(value as Value)]];
    case ">":
    case ">=":
    case "<":
    case "<=":
      return [`${column} ${op} ?`, [one(value as Value)]];
    default:
      throw new Problem(
        `"${op}" is not a filter. Use =, !=, >, >=, <, <=, contains, in, empty or not_empty.`,
      );
  }
}

function toRow(table: Table, raw: Raw): Row {
  const row: Row = { id: raw.id, created_at: raw.created_at, updated_at: raw.updated_at } as Row;
  for (const { id, type } of table.fields)
    row[id] = type === "checkbox" ? Boolean(raw[id]) : ((raw[id] ?? null) as Value);
  return row;
}

/** Turns what a form or a spreadsheet sends into what is stored, or says what is wrong with it. */
export function toStored(field: Field, value: Value | undefined): SqlStorageValue {
  if (field.type === "checkbox")
    return Number(value === true || value === 1 || /^(true|yes|1|x)$/i.test(String(value)));
  if (value === null || value === undefined || value === "") return null;
  switch (field.type) {
    case "number":
    case "money": {
      const number = typeof value === "number" ? value : parseNumber(String(value));
      if (!Number.isFinite(number)) throw new Problem(`${field.name} must be a number.`);
      return number;
    }
    case "date": {
      const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
      if (!match || Number.isNaN(Date.parse(match[0])))
        throw new Problem(`${field.name} must be a date like 2027-03-31.`);
      return match[0];
    }
    case "datetime": {
      if (Number.isNaN(Date.parse(String(value))))
        throw new Problem(`${field.name} must be a date and time like 2027-03-31T14:30.`);
      return String(value);
    }
    case "choice": {
      const option = field.options?.find((o) => o.toLowerCase() === String(value).trim().toLowerCase());
      if (field.options?.length && !option)
        throw new Problem(`${field.name} must be one of: ${field.options.join(", ")}.`);
      return option ?? String(value);
    }
    default:
      return String(value);
  }
}

/** Reads "1,234.50", "1.234,50", "€ 12" and "12 %". */
export function parseNumber(text: string): number {
  let digits = text.replace(/[^\d.,-]/g, "");
  if (!/\d/.test(digits)) return Number.NaN;
  const comma = digits.lastIndexOf(",");
  const dot = digits.lastIndexOf(".");
  if (comma > dot) {
    const decimals = digits.length - comma - 1;
    const isThousands = dot === -1 && decimals === 3;
    digits = isThousands
      ? digits.replaceAll(",", "")
      : digits
          .replaceAll(".", "")
          .replace(/,(?=[^,]*$)/, ".")
          .replaceAll(",", "");
  } else digits = digits.replaceAll(",", "");
  return Number(digits);
}
