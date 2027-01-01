import { Children, createContext, isValidElement, type ReactNode, useContext, useId } from "react";
import { send } from "../runtime.ts";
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
        "mx-auto w-full px-4 pt-5 pb-12 sm:px-6 sm:pt-6",
        width === "narrow" ? "max-w-[40rem]" : "max-w-[84rem]",
        className,
      )}
    >
      {(title || actions) && (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 max-w-[44rem]">
            {title && <h1>{title}</h1>}
            {description && <p className="mt-1 text-muted">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div data-page="" className="flex flex-col gap-4">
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
  const inside = Children.toArray(children);
  // Figures side by side are stronger as one panel than as a row of cards.
  if (inside.length > 1 && inside.every((child) => isValidElement(child) && child.type === Stat))
    return (
      <Panel {...rest} className={className}>
        {inside}
      </Panel>
    );
  const wanted = Number(columns ?? cols ?? Math.min(inside.length, 4)) || 2;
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

function Heading({ title, description, actions, small }: SectionProps & { small?: boolean }) {
  if (!title && !description && !actions) return null;
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {title && (
          <h2 className={small ? "font-sans text-base font-semibold tracking-normal" : undefined}>{title}</h2>
        )}
        {description && <p className="text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** A titled part of a page without a surface of its own. */
export function Section({ title, description, actions, className, children, ...rest }: SectionProps) {
  return (
    <section {...dom(rest)} className={cx("flex min-w-0 flex-col gap-3 pt-2", className)}>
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
  const look = cx("on-tint flex min-w-0 flex-col gap-3 rounded-md bg-surface p-4", className);
  if (onClick)
    return (
      <button
        type="button"
        {...dom(rest)}
        onClick={() => onClick()}
        className={cx(look, "w-full text-left transition-colors hover:bg-raised")}
      >
        <Heading small title={title} description={description} actions={actions} />
        {children}
      </button>
    );
  return (
    <section {...dom(rest)} className={look}>
      <Heading small title={title} description={description} actions={actions} />
      {children}
    </section>
  );
}

const VARIANTS = {
  primary: "bg-accent text-accent-ink hover:bg-[color-mix(in_oklab,var(--accent),var(--accent-ink)_12%)]",
  secondary: "bg-raised text-ink hover:bg-accent-soft",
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
    "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-sm font-semibold no-underline! transition-colors",
    size === "sm" ? "hit min-h-8 text-sm sm:min-h-7" : "control",
    onlyIcon ? (size === "sm" ? "w-8" : "w-9 max-sm:w-11") : size === "sm" ? "px-2.5" : "px-3.5",
    VARIANTS[variant] ?? VARIANTS[aliases[variant as string] ?? "secondary"],
    (disabled || waiting) && "opacity-55",
    className,
  );
  const inside = (
    <>
      {waiting ? <Spinner size={size === "sm" ? 14 : 15} /> : iconNode(icon, size === "sm" ? 14 : 15)}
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
  if (/^(tel|mailto):/i.test(href)) {
    event.preventDefault();
    send({ type: "open", href });
    return;
  }
  if (/^sms:/i.test(href)) {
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
        "is-quiet inline-flex max-w-full items-center truncate rounded-full px-2.5 py-0.5 text-sm font-medium",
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

/** How a figure looks: on its own, in a panel, or as one of a few large ones in a panel. */
const Figure = createContext<"own" | "panel" | "large">("own");

interface PanelProps extends Common {
  title?: ReactNode;
  description?: ReactNode;
  /** A button, at the top right. */
  action?: ReactNode;
  actions?: ReactNode;
  /** One to four `<Stat>`, or anything else. */
  children?: ReactNode;
}

/** The one strong surface of a screen, in the business's colour. Everything inside turns white by itself. */
export function Panel({ title, description, action, actions, className, children, ...rest }: PanelProps) {
  const buttons = action ?? actions;
  const inside = Children.toArray(children);
  const figures = inside.filter((child) => isValidElement(child) && child.type === Stat);
  const others = inside.filter((child) => !figures.includes(child));
  return (
    <section {...dom(rest)} className={cx("panel min-w-0 rounded-md", className)}>
      <div className="on-panel flex h-full flex-col gap-4 p-4 sm:px-5">
        {(title || description || buttons) && (
          <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              {title && <h2 className="text-2xl">{title}</h2>}
              {description && <p className="mt-1 max-w-md text-muted">{description}</p>}
            </div>
            {buttons && <div className="flex flex-wrap items-center gap-2">{buttons}</div>}
          </header>
        )}
        {figures.length > 0 && (
          <Figure value={figures.length > 2 ? "panel" : "large"}>
            <div
              className={cx(
                "grid gap-x-6 gap-y-4",
                figures.length === 1 ? "grid-cols-1" : "grid-cols-2",
                figures.length === 3 ? "sm:grid-cols-3" : figures.length > 3 && "sm:grid-cols-4",
              )}
            >
              {figures}
            </div>
          </Figure>
        )}
        {others}
      </div>
    </section>
  );
}

/** A figure with its name. In a `Panel`, or next to others in a `Grid`, it has no surface of its own. */
export function Stat({ label, value, hint, icon, tone, loading, onClick, className, ...rest }: StatProps) {
  const figure = useContext(Figure);
  const inPanel = figure !== "own";
  const inside = (
    <>
      <span className={cx("flex items-center gap-1.5", inPanel ? "text-sm text-muted" : "text-muted")}>
        {iconNode(icon, 14)}
        <span className="min-w-0">{label}</span>
      </span>
      <span
        className={cx(
          "block truncate font-display font-bold tracking-[-0.035em] text-accent-text",
          figure === "large" ? "text-4xl" : "text-3xl",
        )}
      >
        {loading || value === undefined || value === null || value === "" ? "–" : value}
      </span>
      {hint && <span className={cx("block text-sm", HINTS[tone ?? ""] ?? "text-muted")}>{hint}</span>}
    </>
  );
  const look = cx(
    "flex min-w-0 flex-col gap-0.5 text-left",
    !inPanel && "rounded-md bg-surface p-4",
    className,
  );
  return onClick ? (
    <button
      type="button"
      {...dom(rest)}
      onClick={() => onClick()}
      className={cx(
        look,
        "rounded-sm transition-colors",
        inPanel ? "-m-2 p-2 hover:bg-hover" : "hover:bg-raised",
      )}
    >
      {inside}
    </button>
  ) : (
    <div {...dom(rest)} className={look}>
      {inside}
    </div>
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
    <div {...dom(rest)} className={cx("flex flex-col items-center px-4 py-8 text-center", className)}>
      {icon && <div className="mb-2 text-accent-text">{iconNode(icon, 22)}</div>}
      <p className="font-semibold">{title ?? "Nothing here yet"}</p>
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
      className={cx("flex flex-wrap items-start gap-2.5 rounded-md p-3.5", look, className)}
    >
      <Icon name={icon} size={16} className="mt-px" />
      <div className="min-w-0 flex-1 basis-48">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="break-words">{children}</div>}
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
        <div className="flex justify-between gap-3">
          <span id={labelId} className="font-medium">
            {label}
          </span>
          <span className="text-muted tabular-nums">{hint ?? `${percent}%`}</span>
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        {...(label ? { "aria-labelledby": labelId } : { "aria-label": "Progress" })}
        className="h-1.5 overflow-hidden rounded-full bg-raised"
      >
        <div className="h-full rounded-full bg-mark" style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

export function Loading({ rows = 3, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-2.5 py-1">
      {Array.from({ length: Math.min(Number(rows) || 3, 12) }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders never move
        <div key={i} className="h-6 rounded-sm bg-raised" style={{ width: `${[92, 78, 85][i % 3]}%` }} />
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
  /** Shown first, in a column of its own, for example the time. */
  lead?: (row: T) => ReactNode;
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
  lead,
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
  // Every column lines up over all rows.
  const columns = [
    "grid-cols-[1fr]",
    "grid-cols-[1fr_auto]",
    "grid-cols-[auto_1fr]",
    "grid-cols-[auto_1fr_auto]",
  ][(lead ? 2 : 0) + (meta ? 1 : 0)];
  const line = cx(
    "min-h-11 items-center rounded-sm px-2 py-1.5",
    draw ? "flex" : "col-span-full grid grid-cols-subgrid gap-x-3",
  );
  return (
    <ul {...dom(rest)} className={cx("-mx-2", draw ? "flex flex-col" : cx("grid", columns), className)}>
      {all.map((row, index) => {
        const inside = draw ? (
          draw(row, index)
        ) : (
          <>
            {lead && <span className="text-muted tabular-nums">{read(lead, row)}</span>}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{read(title, row) ?? rowText(row)}</span>
              {subtitle && <span className="block truncate text-sm text-muted">{read(subtitle, row)}</span>}
            </span>
            {meta && <span className="text-right text-muted tabular-nums">{read(meta, row)}</span>}
          </>
        );
        const key = (row as { id?: string } | null)?.id ?? index;
        return (
          <li key={key} className={draw ? undefined : "col-span-full grid grid-cols-subgrid"}>
            {onClick ? (
              <button
                type="button"
                onClick={() => onClick(row)}
                className={cx(line, "w-full text-left transition-colors hover:bg-hover")}
              >
                {inside}
              </button>
            ) : (
              <div className={line}>{draw ? <div className="min-w-0 flex-1">{inside}</div> : inside}</div>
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
