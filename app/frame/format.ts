import type { Field, Value } from "@shared/types.ts";
import { session } from "./runtime.ts";

type Input = Value | Date | undefined;

const DAY = 86_400_000;
const cache = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat>();

export const resetFormats = () => cache.clear();

function numberFormat(options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `n${JSON.stringify(options)}`;
  let format = cache.get(key) as Intl.NumberFormat | undefined;
  if (!format) {
    try {
      format = new Intl.NumberFormat(session().app.locale || "en", options);
    } catch {
      format = new Intl.NumberFormat("en", { ...options, currency: options.currency ? "USD" : undefined });
    }
    cache.set(key, format);
  }
  return format;
}

export function dateFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `d${JSON.stringify(options)}`;
  let format = cache.get(key) as Intl.DateTimeFormat | undefined;
  if (!format) {
    try {
      format = new Intl.DateTimeFormat(session().app.locale || "en", options);
    } catch {
      format = new Intl.DateTimeFormat("en", { ...options, timeZone: "UTC" });
    }
    cache.set(key, format);
  }
  return format;
}

export function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "" || typeof value === "object") return null;
  const parsed = typeof value === "number" ? value : Number(String(value).replace(/[\s,]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

interface NumberOptions {
  /** Fixed number of decimals. */
  decimals?: number;
  /** 12.9K instead of 12,900. */
  compact?: boolean;
}

/** 1234.5 → "£1,234.50" in the app's currency. */
export function money(value: Input, options: NumberOptions = {}): string {
  const amount = toNumber(value);
  if (amount === null) return "";
  const decimals = typeof options === "object" ? options?.decimals : undefined;
  const compact = typeof options === "object" && options?.compact === true;
  return numberFormat({
    style: "currency",
    currency: session().app.currency || "USD",
    currencyDisplay: "narrowSymbol",
    ...(compact && Math.abs(amount) >= 10_000
      ? { notation: "compact", maximumFractionDigits: 1 }
      : { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
  }).format(amount);
}

/** 1234.5 → "1,234.5". */
export function number(value: Input, options: NumberOptions = {}): string {
  const amount = toNumber(value);
  if (amount === null) return "";
  const decimals = typeof options === "object" ? options?.decimals : undefined;
  const compact = typeof options === "object" && options?.compact === true;
  return numberFormat(
    compact && Math.abs(amount) >= 10_000
      ? { notation: "compact", maximumFractionDigits: 1 }
      : { minimumFractionDigits: decimals, maximumFractionDigits: decimals ?? 2 },
  ).format(amount);
}

/* Days are plain "YYYY-MM-DD" text and never shift with a timezone. Times without a zone are wall-clock
   times at the business. Only stamps with a zone, such as created_at, are converted. */

interface Moment {
  /** Milliseconds as if the wall clock were UTC. */
  at: number;
  hasTime: boolean;
}

const zoned = /(Z|[+-]\d{2}:?\d{2})$/;

export function parse(value: Input): Moment | null {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  if (value instanceof Date || typeof value === "number") {
    const at = typeof value === "number" ? value : value.getTime();
    return Number.isNaN(at) ? null : { at: wallClock(at), hasTime: true };
  }
  const text = value.trim();
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
  if (!match) {
    const at = Date.parse(text);
    return Number.isNaN(at) ? null : { at: wallClock(at), hasTime: true };
  }
  if (match[4] && zoned.test(text)) return { at: wallClock(Date.parse(text)), hasTime: true };
  const [, y, m, d = "1", h = "0", min = "0"] = match;
  return { at: Date.UTC(Number(y), Number(m) - 1, Number(d), Number(h), Number(min)), hasTime: !!match[4] };
}

function wallClock(at: number): number {
  const timeZone = session().app.timezone || "UTC";
  const parts: Record<string, number> = {};
  for (const part of dateFormatIn(timeZone).formatToParts(at)) parts[part.type] = Number(part.value);
  return Date.UTC(
    parts.year as number,
    (parts.month as number) - 1,
    parts.day,
    (parts.hour as number) % 24,
    parts.minute,
  );
}

function dateFormatIn(timeZone: string) {
  const key = `z${timeZone}`;
  let format = cache.get(key) as Intl.DateTimeFormat | undefined;
  if (!format) {
    const options = {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    } as const;
    try {
      format = new Intl.DateTimeFormat("en-US", { ...options, timeZone });
    } catch {
      format = new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
    }
    cache.set(key, format);
  }
  return format;
}

const isoDay = (at: number) => new Date(at).toISOString().slice(0, 10);

/** Today at the business, as "YYYY-MM-DD". */
export const today = (): string => isoDay(wallClock(Date.now()));

/** Now at the business, as "YYYY-MM-DDTHH:mm". */
export const now = (): string => new Date(wallClock(Date.now())).toISOString().slice(0, 16);

/** "2027-01-31" + 1 → "2027-02-01". Takes and returns "YYYY-MM-DD". */
export function addDays(day: Input, days: number): string {
  const moment = parse(day) ?? parse(today());
  return isoDay((moment as Moment).at + Math.round(days) * DAY);
}

/** The "YYYY-MM-DD" part of any date or time. */
export function dayOf(value: Input): string {
  const moment = parse(value);
  return moment ? isoDay(moment.at) : "";
}

export function timeOf(value: Input): string {
  const moment = parse(value);
  return moment?.hasTime ? dateFormat({ timeStyle: "short", timeZone: "UTC" }).format(moment.at) : "";
}

/** "2027-03-31" → "31 Mar 2027". The year is left out when it is this year. */
export function date(value: Input, options?: Intl.DateTimeFormatOptions): string {
  const moment = parse(value);
  if (!moment) return "";
  const sameYear = isoDay(moment.at).slice(0, 4) === today().slice(0, 4);
  const shape: Intl.DateTimeFormatOptions =
    options && typeof options === "object" && Object.keys(options).length
      ? options
      : { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) };
  return dateFormat({ ...shape, timeZone: "UTC" }).format(moment.at);
}

/** "2027-03-31T14:30" → "31 Mar, 14:30". */
export function datetime(value: Input): string {
  const moment = parse(value);
  if (!moment) return "";
  return moment.hasTime ? `${date(value)}, ${timeOf(value)}` : date(value);
}

/** "today", "yesterday", "in 3 days", "2 months ago". */
export function relative(value: Input): string {
  const moment = parse(value);
  if (!moment) return "";
  const days = Math.round((Date.parse(isoDay(moment.at)) - Date.parse(today())) / DAY);
  const format = new Intl.RelativeTimeFormat(session().app.locale || "en", { numeric: "auto" });
  if (moment.hasTime && days === 0) {
    const minutes = Math.round((moment.at - wallClock(Date.now())) / 60_000);
    if (Math.abs(minutes) < 60) return format.format(minutes, "minute");
    return format.format(Math.round(minutes / 60), "hour");
  }
  const size = Math.abs(days);
  if (size < 14) return format.format(days, "day");
  if (size < 60) return format.format(Math.round(days / 7), "week");
  if (size < 730) return format.format(Math.round(days / 30.4), "month");
  return format.format(Math.round(days / 365), "year");
}

/** Any stored value as text a person can read, by the type of its field. Links need their title looked up. */
export function display(field: Pick<Field, "type">, value: Input): string {
  if (value === null || value === undefined || value === "") return "";
  switch (field.type) {
    case "money":
      return money(value);
    case "number":
      return number(value);
    case "date":
      return date(value);
    case "datetime":
      return datetime(value);
    case "checkbox":
      return value === true || value === 1 ? "Yes" : "No";
    default:
      return String(value);
  }
}

/** Short axis and tooltip text for months, days and plain labels coming out of SQL. */
export function label(value: unknown): string {
  if (value === null || value === undefined || value === "") return "None";
  const text = String(value);
  if (/^\d{4}-\d{2}$/.test(text)) return date(`${text}-01`, { month: "short" });
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return date(text, { day: "numeric", month: "short" });
  return text;
}
