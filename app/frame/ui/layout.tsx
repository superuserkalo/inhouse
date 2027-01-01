import { Children, type ReactNode, useId } from "react";
import { navigate } from "../store.ts";
import { type Tone, toneOf } from "../theme.ts";
import { type Common, cx, dom, Icon, iconNode, openUrl, Spinner, useBusy } from "./base.tsx";

const GAPS: Record<string, string> = {
  none: "gap-0",
  xs: "gap-1",
  sm: "gap-2",
  md: "gap-4",
  lg: "gap-6",
  xl: "gap-10",
};
const SCALE = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12];
const gapClass = (gap: unknown, fallback: string) => {
  if (gap === undefined || gap === null) return GAPS[fallback];
  if (GAPS[String(gap)]) return GAPS[String(gap)];
  const wanted = Number(gap);
  return Number.isFinite(wanted)
    ? `gap-${SCALE.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a))}`
    : GAPS[fallback];
};

type Gap = "none" | "xs" | "sm" | "md" | "lg" | "xl" | number;

interface PageProps extends Common {
  title?: ReactNode;
  description?: ReactNode;
  /** Buttons at the top right. */
  actions?: ReactNode;
  /** "narrow" suits forms and single records. */
  width?: "full" | "narrow";
  children?: ReactNode;
}

export function Page({ title, description, actions, width, className, children, ...rest }: PageProps) {
  return (
    <main
      {...dom(rest)}
      className={cx(
        "mx-auto w-full px-4 pt-6 pb-16 sm:px-8 sm:pt-8",
        width === "narrow" ? "max-w-[44rem]" : "max-w-[84rem]",
        className,
      )}
    >
      {(title || actions) && (
        <header className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-4 sm:mb-8">
          <div className="min-w-0 max-w-[44rem]">
            {title && <h1>{title}</h1>}
            {description && <p className="mt-1.5 text-muted">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div data-page="" className="flex flex-col gap-6">
        {children}
      </div>
    </main>
  );
}

interface StackProps extends Common {
  gap?: Gap;
  /** Lays children out side by side and wraps them when there is no room. */
  row?: boolean;
  direction?: string;
  align?: "start" | "center" | "end" | "baseline" | "stretch";
  justify?: "start" | "center" | "end" | "between";
  children?: ReactNode;
}

const ALIGN = {
  start: "items-start",
  center: "items-center",
  end: "items-end",
  baseline: "items-baseline",
  stretch: "items-stretch",
};
const JUSTIFY = {
  start: "justify-start",
  center: "justify-center",
  end: "justify-end",
  between: "justify-between",
};

export function Stack({ gap, row, direction, align, justify, className, children, ...rest }: StackProps) {
  const across = row || direction === "row" || direction === "horizontal";
  return (
    <div
      {...dom(rest)}
      className={cx(
        "flex min-w-0",
        across ? "flex-wrap" : "flex-col",
        gapClass(gap, across ? "sm" : "md"),
        ALIGN[align ?? (across ? "center" : "stretch")],
        justify && JUSTIFY[justify],
        className,
      )}
    >
      {children}
    </div>
  );
}

export const Row = (props: StackProps) => <Stack {...props} row />;

const COLUMNS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 md:grid-cols-2",
  3: "grid-cols-1 md:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
  5: "grid-cols-2 lg:grid-cols-5",
  6: "grid-cols-2 lg:grid-cols-6",
};

interface GridProps extends Common {
  /** Columns on a wide screen. Phones get one, or two when there are four or more. */
  columns?: number;
  cols?: number;
  gap?: Gap;
  children?: ReactNode;
}

export function Grid({ columns, cols, gap, className, children, ...rest }: GridProps) {
  const wanted = Number(columns ?? cols ?? Math.min(Children.toArray(children).length, 4)) || 2;
  return (
    <div
      {...dom(rest)}
      className={cx(
        "grid min-w-0",
        COLUMNS[Math.min(Math.max(Math.round(wanted), 1), 6)],
        gapClass(gap, "md"),
        className,
      )}
    >
      {children}
    </div>
  );
}

interface SectionProps extends Common {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}

function Heading({ title, description, actions }: SectionProps) {
  if (!title && !description && !actions) return null;
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {title && <h2>{title}</h2>}
        {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** A titled part of a page without a surface of its own. */
export function Section({ title, description, actions, className, children, ...rest }: SectionProps) {
  return (
    <section {...dom(rest)} className={cx("flex min-w-0 flex-col gap-4", className)}>
      <Heading title={title} description={description} actions={actions} />
      {children}
    </section>
  );
}

interface CardProps extends SectionProps {
  onClick?: () => unknown;
}

/** A surface with room inside. With `onClick` the whole card is a button. */
export function Card({ title, description, actions, onClick, className, children, ...rest }: CardProps) {
  const look = cx("flex min-w-0 flex-col gap-4 rounded-md bg-surface p-5 sm:p-6", className);
  if (onClick)
    return (
      <button
        type="button"
        {...dom(rest)}
        onClick={() => onClick()}
        className={cx(
          look,
          "w-full text-left transition-colors hover:bg-[color-mix(in_oklab,var(--ink)_4%,var(--surface))]",
        )}
      >
        <Heading title={title} description={description} actions={actions} />
        {children}
      </button>
    );
  return (
    <section {...dom(rest)} className={look}>
      <Heading title={title} description={description} actions={actions} />
      {children}
    </section>
  );
}

const VARIANTS = {
  primary: "bg-accent text-accent-ink hover:bg-[color-mix(in_oklab,var(--accent),var(--accent-ink)_12%)]",
  secondary: "bg-raised text-ink hover:bg-[color-mix(in_oklab,var(--raised),var(--ink)_7%)]",
  ghost: "text-ink hover:bg-hover",
  danger: "bg-danger-soft text-danger hover:bg-[color-mix(in_oklab,var(--danger-soft),var(--danger)_10%)]",
};

interface ButtonProps extends Common {
  /** "primary" for the one main action, "secondary" by default. */
  variant?: keyof typeof VARIANTS;
  size?: "sm" | "md";
  icon?: ReactNode;
  /** When it returns a promise the button waits for it and cannot be pressed twice. */
  onClick?: (event: React.MouseEvent) => unknown;
  /** A screen id, web address, tel: or mailto: link. */
  href?: string;
  type?: "button" | "submit" | "reset";
  form?: string;
  disabled?: boolean;
  loading?: boolean;
  /** Needed when there is only an icon. */
  label?: string;
  title?: string;
  children?: ReactNode;
}

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  onClick,
  href,
  type = "button",
  form,
  disabled,
  loading,
  label,
  title,
  className,
  children,
  ...rest
}: ButtonProps) {
  const { busy, run } = useBusy();
  const waiting = loading || busy;
  const onlyIcon = Children.count(children) === 0 && !!icon;
  const aliases: Record<string, keyof typeof VARIANTS> = {
    default: "secondary",
    outline: "secondary",
    destructive: "danger",
    link: "ghost",
    text: "ghost",
  };
  const look = cx(
    "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-sm font-medium no-underline! transition-colors",
    size === "sm" ? "hit min-h-8 text-sm" : "control",
    onlyIcon ? (size === "sm" ? "w-8" : "w-10 max-sm:w-11") : size === "sm" ? "px-3" : "px-4",
    VARIANTS[variant] ?? VARIANTS[aliases[variant as string] ?? "secondary"],
    (disabled || waiting) && "opacity-55",
    className,
  );
  const inside = (
    <>
      {waiting ? <Spinner size={size === "sm" ? 15 : 17} /> : iconNode(icon, size === "sm" ? 15 : 17)}
      {children}
    </>
  );
  const name = onlyIcon
    ? (label ?? title ?? (typeof icon === "string" ? icon.replaceAll("-", " ") : undefined))
    : label;
  if (href && !disabled)
    return (
      <a {...dom(rest)} href={href} title={title} aria-label={name} className={cx(look, "text-inherit")}>
        {inside}
      </a>
    );
  return (
    <button
      {...dom(rest)}
      type={type}
      form={form}
      title={title}
      aria-label={name}
      aria-busy={waiting || undefined}
      disabled={disabled || waiting}
      onClick={onClick ? (event) => void run(() => onClick(event)) : undefined}
      className={look}
    >
      {inside}
    </button>
  );
}

/** Keeps links inside the sandbox useful: other screens, web pages, phone numbers and email addresses. */
export function followLink(event: MouseEvent, copyText: (text: string) => void) {
  const link = (event.target as Element | null)?.closest?.("a[href]");
  if (!link || event.defaultPrevented) return;
  const href = link.getAttribute("href") ?? "";
  if (link.hasAttribute("download") || href.startsWith("blob:")) return;
  if (/^(tel|mailto|sms):/i.test(href)) {
    copyText(decodeURIComponent(href.replace(/^\w+:/, "").split("?")[0] as string));
    return;
  }
  event.preventDefault();
  if (/^https?:/i.test(href)) openUrl(href);
  else if (href.replace(/^[#/]+/, "")) {
    const [path = "", query = ""] = href.split("?");
    navigate(path, Object.fromEntries(new URLSearchParams(query)));
  }
}

interface BadgeProps extends Common {
  /** Chosen from the text when left out, and the same everywhere for one value. */
  tone?: Tone | "success" | "warning" | "danger" | "info";
  children?: ReactNode;
  value?: ReactNode;
}

const TONE_NAMES: Record<string, Tone> = {
  success: "green",
  warning: "amber",
  warn: "amber",
  yellow: "amber",
  danger: "red",
  error: "red",
  destructive: "red",
  info: "blue",
  purple: "violet",
  gray: "neutral",
  grey: "neutral",
  default: "neutral",
  secondary: "neutral",
  muted: "neutral",
};

export const toneClass = (tone: string | undefined, value: unknown) =>
  `tone-${tone ? (TONE_NAMES[tone] ?? tone) : toneOf(value)}`;

export function Badge({ tone, children, value, className, ...rest }: BadgeProps) {
  const content = children ?? value;
  if (content === null || content === undefined || content === "" || content === false) return null;
  const text = Array.isArray(content) ? content.join("") : content;
  return (
    <span
      {...dom(rest)}
      className={cx(
        "tone-fill inline-flex max-w-full items-center truncate rounded-sm px-2 py-0.5 text-[0.8125rem] font-medium leading-5",
        toneClass(tone, text),
        className,
      )}
    >
      {content === true ? "Yes" : content}
    </span>
  );
}

interface StatProps extends Common {
  label?: ReactNode;
  value?: ReactNode;
  /** A short line under the value, for example "3 due this week". */
  hint?: ReactNode;
  icon?: ReactNode;
  /** Colours the hint when something needs attention. */
  tone?: "normal" | "danger" | "warning" | "success";
  loading?: boolean;
  onClick?: () => unknown;
}

const HINTS: Record<string, string> = {
  danger: "text-danger",
  red: "text-danger",
  warning: "text-warn",
  amber: "text-warn",
  success: "text-success",
  green: "text-success",
};

export function Stat({ label, value, hint, icon, tone, loading, onClick, className, ...rest }: StatProps) {
  return (
    <Card {...rest} onClick={onClick} className={cx("gap-1! p-4! sm:p-5!", className)}>
      <div className="flex items-center justify-between gap-2 text-sm text-muted">
        <span className="min-w-0">{label}</span>
        {iconNode(icon, 17)}
      </div>
      <div className="text-2xl font-semibold leading-tight tracking-tight sm:text-[1.75rem]">
        {loading || value === undefined || value === null || value === "" ? (
          <span className="text-muted">–</span>
        ) : (
          value
        )}
      </div>
      {hint && <div className={cx("text-sm", HINTS[tone ?? ""] ?? "text-muted")}>{hint}</div>}
    </Card>
  );
}

interface EmptyProps extends Common {
  title?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}

export function Empty({ title, description, icon, action, className, children, ...rest }: EmptyProps) {
  return (
    <div {...dom(rest)} className={cx("flex flex-col items-center px-4 py-10 text-center", className)}>
      {icon && <div className="mb-3 text-muted">{iconNode(icon, 26)}</div>}
      <p className="font-medium">{title ?? "Nothing here yet"}</p>
      {(description || children) && (
        <div className="mt-1 max-w-sm text-sm text-muted">{description ?? children}</div>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

const NOTICES: Record<string, [string, string]> = {
  info: ["bg-accent-soft", "info"],
  success: ["bg-success-soft", "circle-check"],
  warning: ["bg-warn-soft", "triangle-alert"],
  danger: ["bg-danger-soft", "circle-alert"],
};

interface NoticeProps extends Common {
  tone?: "info" | "success" | "warning" | "danger";
  title?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}

export function Notice({ tone = "info", title, action, className, children, ...rest }: NoticeProps) {
  const [look, icon] = (NOTICES[tone] ?? NOTICES[tone === ("error" as string) ? "danger" : "info"]) as [
    string,
    string,
  ];
  return (
    <div
      {...dom(rest)}
      role={tone === "danger" ? "alert" : "status"}
      className={cx("flex flex-wrap items-start gap-3 rounded-md p-4", look, className)}
    >
      <Icon name={icon} className="mt-0.5" />
      <div className="min-w-0 flex-1 basis-48">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className="break-words text-[0.9375rem]">{children}</div>}
      </div>
      {action}
    </div>
  );
}

interface ProgressProps extends Common {
  value?: number | string | null;
  max?: number | string;
  label?: ReactNode;
  /** Shown on the right. A percentage by default. */
  hint?: ReactNode;
}

export function Progress({ value, max = 100, label, hint, className, ...rest }: ProgressProps) {
  const labelId = useId();
  const share = Math.min(Math.max((Number(value) || 0) / (Number(max) || 1), 0), 1);
  const percent = Math.round(share * 100);
  return (
    <div {...dom(rest)} className={cx("flex min-w-0 flex-col gap-1.5", className)}>
      {(label || hint) && (
        <div className="flex justify-between gap-3 text-sm">
          <span id={labelId}>{label}</span>
          <span className="text-muted tabular-nums">{hint ?? `${percent}%`}</span>
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        {...(label ? { "aria-labelledby": labelId } : { "aria-label": "Progress" })}
        className="h-2 overflow-hidden rounded-full bg-raised"
      >
        <div className="h-full rounded-full bg-accent-text" style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

export function Loading({ rows = 3, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-3 py-1">
      {Array.from({ length: Math.min(Number(rows) || 3, 12) }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders never move
        <div key={i} className="h-5 rounded-sm bg-raised" style={{ width: `${[92, 78, 85][i % 3]}%` }} />
      ))}
    </div>
  );
}

/** What a component shows instead of itself when it cannot work. */
export function Problem({ error, retry }: { error: string; retry?: () => void }) {
  return (
    <Notice
      tone="danger"
      title="This part could not be shown"
      action={
        retry && (
          <Button size="sm" onClick={retry}>
            Try again
          </Button>
        )
      }
    >
      {error}
    </Notice>
  );
}

interface ListProps<T> extends Common {
  rows?: T[];
  items?: T[];
  /** What each line says. `render` replaces all of it. */
  title?: (row: T) => ReactNode;
  subtitle?: (row: T) => ReactNode;
  /** Shown on the right. */
  meta?: (row: T) => ReactNode;
  render?: (row: T, index: number) => ReactNode;
  onClick?: (row: T) => unknown;
  loading?: boolean;
  empty?: ReactNode;
}

/** A plain list. Give it a Card around it when it stands on its own. */
export function List<T>({
  rows,
  items,
  title,
  subtitle,
  meta,
  render,
  onClick,
  loading,
  empty,
  className,
  children,
  ...rest
}: ListProps<T> & { children?: ReactNode | ((row: T, index: number) => ReactNode) }) {
  const all = rows ?? items ?? [];
  const draw =
    render ??
    (typeof children === "function" ? (children as (row: T, index: number) => ReactNode) : undefined);
  if (loading) return <Loading />;
  if (!all.length && typeof children !== "object")
    return typeof empty === "object" && empty ? empty : <Empty title={empty ?? "Nothing here yet"} />;
  const read = (part: unknown, row: T): ReactNode =>
    typeof part === "function"
      ? part(row)
      : typeof part === "string"
        ? (row as Record<string, ReactNode>)[part]
        : undefined;
  return (
    <ul {...dom(rest)} className={cx("-mx-3 flex flex-col", className)}>
      {all.map((row, index) => {
        const inside = draw ? (
          draw(row, index)
        ) : (
          <span className="flex min-w-0 flex-1 items-center justify-between gap-4">
            <span className="min-w-0">
              <span className="block truncate font-medium">{read(title, row) ?? rowText(row)}</span>
              {subtitle && <span className="block truncate text-sm text-muted">{read(subtitle, row)}</span>}
            </span>
            {meta && <span className="shrink-0 text-sm text-muted tabular-nums">{read(meta, row)}</span>}
          </span>
        );
        const key = (row as { id?: string } | null)?.id ?? index;
        return (
          <li key={key}>
            {onClick ? (
              <button
                type="button"
                onClick={() => onClick(row)}
                className="flex min-h-11 w-full items-center rounded-sm px-3 py-2 text-left transition-colors hover:bg-hover"
              >
                {inside}
              </button>
            ) : (
              <div className="flex min-h-11 items-center px-3 py-2">
                {draw ? <div className="min-w-0 flex-1">{inside}</div> : inside}
              </div>
            )}
          </li>
        );
      })}
      {typeof children === "object" ? children : null}
    </ul>
  );
}

const rowText = (row: unknown): ReactNode => {
  if (row === null || typeof row !== "object") return String(row);
  const { name, title, label } = row as Record<string, ReactNode>;
  return name ?? title ?? label ?? "Untitled";
};
