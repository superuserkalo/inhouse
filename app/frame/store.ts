import type { DataRequest, DataResults, ListQuery, Row, Table, Value } from "@shared/types.ts";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toNumber } from "./format.ts";
import { DataError, report, request, ScreenError, send, session } from "./runtime.ts";
import {
  coerceValues,
  type RowsQuery,
  resolveField,
  resolveTable,
  toQuery,
  visibleFields,
} from "./schema.ts";
import { toast } from "./toast.ts";

type Read = Extract<DataRequest, { op: "list" | "get" | "sql" }>;

interface Snapshot<T = unknown> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
}

/** One question to the server and its latest answer, shared by every component that asks the same. */
class Entry {
  snapshot: Snapshot = { data: undefined, error: null, loading: true };
  private subscribers = new Set<() => void>();
  private run = 0;
  private loaded = false;

  constructor(
    readonly key: string,
    readonly request: Read,
  ) {}

  subscribe(notify: () => void) {
    entries.set(this.key, this);
    this.subscribers.add(notify);
    if (!this.loaded) void this.load();
    return () => {
      this.subscribers.delete(notify);
    };
  }

  get used() {
    return this.subscribers.size > 0;
  }

  touches(tables: string[] | null) {
    return !tables || this.request.op === "sql" || tables.includes(this.request.table);
  }

  set(next: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...next };
    for (const notify of this.subscribers) notify();
  }

  async load() {
    this.loaded = true;
    const run = ++this.run;
    try {
      const data = await request(this.request);
      if (run === this.run) this.set({ data, error: null, loading: false });
    } catch (error) {
      if (run !== this.run) return;
      const text = (error as Error).message;
      this.set({ error: text, loading: false });
      report(
        this.request.op === "sql"
          ? `useSql failed: ${text}\nSQL: ${this.request.sql}`
          : `Loading ${this.request.table} failed: ${text}`,
      );
    }
  }
}

const entries = new Map<string, Entry>();

export const resetStore = () => entries.clear();

/** Loads again whatever depends on these tables. What is on screen stays until the new rows are here. */
export function invalidate(tables: string[] | null) {
  for (const [key, entry] of entries) {
    if (!entry.touches(tables)) continue;
    if (entry.used) void entry.load();
    else entries.delete(key);
  }
}

function entryFor(body: Read): Entry {
  const key = JSON.stringify(body);
  let entry = entries.get(key);
  if (!entry) {
    entry = new Entry(key, body);
    entries.set(key, entry);
  }
  return entry;
}

export function useReads(requests: Read[]) {
  const key = JSON.stringify(requests);
  const group = useMemo(() => {
    const list = (JSON.parse(key) as Read[]).map(entryFor);
    let last: Snapshot[] = list.map((e) => e.snapshot);
    return {
      subscribe(notify: () => void) {
        const stops = list.map((e) => e.subscribe(notify));
        return () => {
          for (const stop of stops) stop();
        };
      },
      read() {
        if (list.some((e, i) => e.snapshot !== last[i])) last = list.map((e) => e.snapshot);
        return last;
      },
      reload() {
        for (const entry of list) void entry.load();
      },
    };
  }, [key]);
  return { snapshots: useSyncExternalStore(group.subscribe, group.read), reload: group.reload };
}

/** Reports mistakes in the screen's own code and hands the text on to be shown in place. */
function checked<T>(work: () => T): { value: T; error: null } | { value: null; error: string } {
  try {
    return { value: work(), error: null };
  } catch (error) {
    if (!(error instanceof ScreenError)) throw error;
    return { value: null, error: error.message };
  }
}

export function useReport(error: string | null) {
  useEffect(() => {
    if (error) report(error);
  }, [error]);
}

const noReload = () => {};

/** Keeps the last answer on screen while the next one loads, so typing in a search box does not flicker. */
function useLatest<T>(data: T | undefined, scope: string): T | undefined {
  const last = useRef<{ scope: string; data: T } | null>(null);
  if (data !== undefined) last.current = { scope, data };
  return data ?? (last.current?.scope === scope ? last.current.data : undefined);
}

export interface Rows {
  rows: Row[];
  /** How many rows match, also when `limit` returns fewer. */
  total: number;
  /** Only true while there is nothing to show yet. */
  loading: boolean;
  error: string | null;
  reload(): void;
}

const NO_ROWS: Row[] = [];

export function useList(table: Table | null, query: ListQuery | null): Rows {
  const wanted = table && query ? [{ op: "list", table: table.id, ...query } as const] : [];
  const { snapshots, reload } = useReads(wanted);
  const snapshot = snapshots[0] as Snapshot<DataResults["list"]> | undefined;
  const data = useLatest(snapshot?.data, table?.id ?? "");
  return {
    rows: data?.rows ?? NO_ROWS,
    total: data?.total ?? 0,
    loading: !!snapshot?.loading && !data,
    error: snapshot?.error ?? null,
    reload,
  };
}

/** `const { rows, loading } = useRows("jobs", { where: { status: "Open" }, order: "-due" })` */
export function useRows(tableId: string, query?: RowsQuery): Rows {
  const { value, error } = checked(() => {
    const table = resolveTable(tableId);
    return { table, query: toQuery(table, query) };
  });
  useReport(error);
  const result = useList(value?.table ?? null, value?.query ?? null);
  return error ? { ...result, error, reload: noReload } : result;
}

export function useRow(tableId: string, id: string | null | undefined) {
  const { value: table, error } = checked(() => resolveTable(tableId));
  useReport(error);
  const wanted = table && id ? [{ op: "get", table: table.id, id: String(id) } as const] : [];
  const { snapshots, reload } = useReads(wanted);
  const snapshot = snapshots[0] as Snapshot<Row | null> | undefined;
  return {
    row: snapshot?.data ?? null,
    loading: !!snapshot?.loading,
    error: error ?? snapshot?.error ?? null,
    reload,
  };
}

/** `useSql("select status, count(*) as total from jobs group by status")`. Read only, SQLite. */
export function useSql<T = Record<string, Value>>(sql: string, params: unknown = []) {
  const list = (Array.isArray(params) ? params : [params]).map((p) =>
    p === undefined
      ? null
      : p instanceof Date
        ? p.toISOString()
        : typeof p === "object" && p
          ? String((p as Row).id)
          : p,
  ) as Value[];
  const { snapshots, reload } = useReads(
    sql ? [{ op: "sql", sql: String(sql), ...(list.length ? { params: list } : {}) }] : [],
  );
  const snapshot = snapshots[0] as Snapshot<DataResults["sql"]> | undefined;
  const data = useLatest(snapshot?.data, String(sql));
  return {
    rows: (data?.rows ?? []) as T[],
    loading: !!snapshot?.loading && !data,
    error: snapshot?.error ?? null,
    reload,
  };
}

/** The definition of a table: its name and fields. */
export const useTable = (tableId: string): Table => {
  const { value: table, error } = checked(() => resolveTable(tableId));
  useReport(error);
  const name = String(tableId);
  return table
    ? { ...table, fields: visibleFields(table) }
    : { id: name, name, singular: name, fields: [], access: "everyone", public: "none" };
};

export const useMe = () => {
  const { name, role } = session().me;
  return { name, role, isAdmin: role === "owner" || role === "admin" };
};
export const useApp = () => session().app;
export const useParams = (): Record<string, string | undefined> => session().params ?? {};

/* -------------------------------------------------------------- Changes */

/** Tells the person what went wrong, then rejects without counting as a crash when nobody catches it. */
function write<T>(work: () => Promise<T>): Promise<T> {
  const result = (async () => {
    try {
      return await work();
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (error instanceof ScreenError) report(text);
      toast(error instanceof ScreenError ? "This could not be saved. The screen needs a fix." : text, {
        tone: "danger",
      });
      throw error instanceof DataError ? error : new DataError(text);
    }
  })();
  result.catch(() => {});
  return result;
}

const idOf = (row: unknown): string => {
  const id = row && typeof row === "object" ? (row as Row).id : row;
  if (!id) throw new ScreenError("A row id is missing. Call updateRow(table, row.id, values).");
  return String(id);
};

export const addRow = (tableId: string, values: Record<string, unknown>): Promise<Row> =>
  write(async () => {
    const table = resolveTable(tableId);
    const row = await request({ op: "add", table: table.id, values: coerceValues(table, values) });
    invalidate([table.id]);
    return row;
  });

/** Shows the change at once and takes it back if the server refuses. */
export const updateRow = (
  tableId: string,
  id: string | { id: string },
  values: Record<string, unknown>,
): Promise<Row> =>
  write(async () => {
    const table = resolveTable(tableId);
    const rowId = idOf(id);
    const clean = coerceValues(table, values);
    patch(table.id, rowId, clean);
    try {
      return await request({ op: "update", table: table.id, id: rowId, values: clean });
    } finally {
      invalidate([table.id]);
    }
  });

export const removeRow = (tableId: string, id: string | { id: string }): Promise<void> =>
  write(async () => {
    const table = resolveTable(tableId);
    await request({ op: "remove", table: table.id, id: idOf(id) });
    invalidate([table.id]);
  });

function patch(table: string, id: string, values: Record<string, Value>) {
  for (const { request: body, snapshot, set } of bound()) {
    if (body.op === "sql" || body.table !== table || !snapshot.data) continue;
    if (body.op === "get") {
      if (body.id === id) set({ data: { ...(snapshot.data as Row), ...values } });
      continue;
    }
    const data = snapshot.data as DataResults["list"];
    if (data.rows.some((r) => r.id === id))
      set({ data: { ...data, rows: data.rows.map((r) => (r.id === id ? { ...r, ...values } : r)) } });
  }
}

const bound = () =>
  [...entries.values()].map((e) => ({ request: e.request, snapshot: e.snapshot, set: e.set.bind(e) }));

/* ---------------------------------------------------------------- Links */

/**
 * Titles for every link in these fields, loaded once per linked table.
 * Returns a function that gives the text a person should see for any field of a row.
 */
export function useLinkTitles(table: Table | null, rows: Row[]) {
  const links = useMemo(() => {
    const targets = new Map<string, Table>();
    for (const field of table ? visibleFields(table) : []) {
      const target = field.type === "link" && session().tables.find((t) => t.id === field.table && !t.hidden);
      if (target) targets.set(target.id, target);
    }
    return [...targets.values()];
  }, [table]);

  const first = useReads(links.map((t) => ({ op: "list", table: t.id, limit: 1000 }) as const))
    .snapshots as Snapshot<DataResults["list"]>[];

  // Linked tables with more than a page of rows: fetch the ones these rows point at by id.
  const missing = links.flatMap((target, i): Read[] => {
    const data = first[i]?.data;
    if (!data || data.total <= data.rows.length) return [];
    const known = new Set(data.rows.map((r) => r.id));
    const fields = visibleFields(table as Table).filter((f) => f.type === "link" && f.table === target.id);
    const ids = new Set(
      rows.flatMap((r) => fields.map((f) => r[f.id])).filter((id) => id && !known.has(String(id))),
    );
    return ids.size
      ? [
          {
            op: "list",
            table: target.id,
            where: [{ field: "id", op: "in", value: [...ids].slice(0, 200) as Value[] }],
            limit: 200,
          },
        ]
      : [];
  });
  const rest = useReads(missing).snapshots as Snapshot<DataResults["list"]>[];

  const byId = useMemo(() => {
    const map = new Map<string, Row>();
    for (const snapshot of [...first, ...rest])
      for (const row of snapshot.data?.rows ?? []) map.set(row.id, row);
    return map;
  }, [first, rest]);

  const loading = first.some((s) => s.loading);
  const linked = useCallback((id: Value | undefined) => (id ? byId.get(String(id)) : undefined), [byId]);
  return { linked, loading };
}

/** A value that follows `value` after a short pause, for search boxes that ask the server. */
export function useDebounced<T>(value: T, ms = 200): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/* ----------------------------------------------------------- The app around */

export function navigate(screen: string, params: Record<string, unknown> = {}) {
  const wanted = String(screen).replace(/^[#/]+/, "");
  const screens = session().screens;
  const target =
    screens.find((s) => s.id === wanted) ??
    screens.find(
      (s) => s.name.toLowerCase() === wanted.toLowerCase() || s.id === wanted.replaceAll("_", "-"),
    );
  if (!target) {
    report(
      `navigate("${screen}"): there is no such screen. Screens: ${screens.map((s) => s.id).join(", ")}.`,
    );
    toast("That screen does not exist.", { tone: "danger" });
    return;
  }
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(params ?? {}))
    if (value !== undefined && value !== null) clean[key] = String(value);
  send({ type: "navigate", screen: target.id, params: clean });
}

/** Puts text in the chat box of the assistant. */
export const ask = (text: string) => send({ type: "ask", text: String(text) });

const csvCell = (value: unknown): string => {
  let text = isCell(value) ? String(value) : "";
  // A spreadsheet runs text starting with these as a formula. Plain numbers and phone numbers are safe.
  if (typeof value === "string" && /^[=@+\-\t\r]/.test(text) && !/^[+-][\d\s().,-]*$/.test(text))
    text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const isCell = (value: unknown) => value !== null && value !== undefined;

export function downloadCsv(rows: Record<string, unknown>[], name = "export") {
  const columns = [...new Set((rows ?? []).flatMap((row) => Object.keys(row)))];
  const lines = [columns, ...(rows ?? []).map((row) => columns.map((c) => row[c]))];
  const text = `\uFEFF${lines.map((line) => line.map(csvCell).join(",")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name.endsWith(".csv") ? name : `${name}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export { resolveField, toNumber };
