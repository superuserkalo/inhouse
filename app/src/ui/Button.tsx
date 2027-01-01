import { LoaderCircle, type LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ComponentProps, Ref } from "react";
import { Link } from "../lib/router.tsx";
import { cx } from "./cx.ts";

const KIND = {
  primary: "bg-accent text-accent-ink hover:not-disabled:brightness-110",
  plain: "bg-raised text-ink hover:not-disabled:brightness-95 dark:hover:not-disabled:brightness-125",
  quiet: "text-ink hover-tone",
  danger:
    "bg-danger-soft text-danger hover:not-disabled:brightness-95 dark:hover:not-disabled:brightness-125",
};

const SIZE = {
  m: "h-10 px-4 phone:h-11",
  s: "h-8 px-3 text-sm phone:h-11",
};

const look = (kind: keyof typeof KIND, size: keyof typeof SIZE, className?: string) =>
  cx(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-m font-medium whitespace-nowrap select-none disabled:opacity-50",
    KIND[kind],
    SIZE[size],
    className,
  );

interface Looks {
  kind?: keyof typeof KIND;
  size?: keyof typeof SIZE;
  icon?: LucideIcon;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  Looks & { busy?: boolean; ref?: Ref<HTMLButtonElement> };

export function Button({
  kind = "plain",
  size = "m",
  icon: Icon,
  busy,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={look(kind, size, className)}
      {...rest}
    >
      {busy ? (
        <LoaderCircle size={16} className="animate-spin" aria-hidden />
      ) : (
        Icon && <Icon size={16} aria-hidden />
      )}
      {children}
    </button>
  );
}

export function ButtonLink({
  kind = "plain",
  size = "m",
  icon: Icon,
  className,
  children,
  ...rest
}: ComponentProps<typeof Link> & Looks) {
  return (
    <Link className={look(kind, size, className)} {...rest}>
      {Icon && <Icon size={16} aria-hidden />}
      {children}
    </Link>
  );
}

export function IconButton({
  label,
  icon: Icon,
  className,
  ...rest
}: Omit<ButtonProps, "children" | "kind" | "size" | "busy"> & { label: string; icon: LucideIcon }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        "hover-tone inline-grid size-9 shrink-0 place-items-center rounded-m text-muted hover:text-ink disabled:opacity-50 aria-pressed:bg-raised aria-pressed:text-ink phone:size-11",
        className,
      )}
      {...rest}
    >
      <Icon size={18} aria-hidden />
    </button>
  );
}
