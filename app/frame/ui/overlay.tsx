import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { toastStore } from "../toast.ts";
import { type Common, cx, dom, Icon, iconNode, useBusy } from "./base.tsx";
import { Button } from "./layout.tsx";

interface DialogProps extends Common {
  open?: boolean;
  /** Called for Escape, the close button and a click outside. */
  onClose?: () => void;
  title?: ReactNode;
  description?: ReactNode;
  /** Buttons at the bottom. */
  actions?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  children?: ReactNode;
}

const SIZES = { sm: "sm:max-w-md", md: "sm:max-w-xl", lg: "sm:max-w-3xl" };

/** A modal window. On a phone it rises from the bottom edge. */
export function Dialog(props: DialogProps) {
  return props.open === false ? null : <OpenDialog {...props} />;
}

function OpenDialog({
  onClose,
  title,
  description,
  actions,
  footer,
  size = "md",
  className,
  children,
  ...rest
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = () => onClose?.();

  useEffect(() => {
    const dialog = ref.current as HTMLDialogElement;
    const before = document.activeElement as HTMLElement | null;
    dialog.showModal();
    // Typing can start at once, except on a phone, where the keyboard would cover the form.
    if (!window.matchMedia("(pointer: coarse)").matches) dialog.querySelector<HTMLElement>(".field")?.focus();
    return () => {
      dialog.close();
      if (before?.isConnected) before.focus();
    };
  }, []);

  const bottom = actions ?? footer;
  return createPortal(
    <dialog
      {...dom(rest)}
      ref={ref}
      aria-labelledby={title ? titleId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (event.target === event.currentTarget) close();
      }}
      onClose={(event) => {
        // Browsers close a dialog on a second Escape without asking. The screen decides, not the browser.
        if (event.target !== event.currentTarget || !event.currentTarget.isConnected) return;
        event.currentTarget.showModal();
        close();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) close();
      }}
      className={cx(
        "m-auto max-h-[calc(100dvh-4rem)] w-full max-w-full overflow-hidden rounded-lg bg-surface p-0 shadow-float max-sm:mb-0 max-sm:max-h-[calc(100dvh-2rem)] max-sm:rounded-b-none",
        SIZES[size] ?? SIZES.md,
        className,
      )}
    >
      <div className="flex max-h-[inherit] flex-col">
        <header className="flex items-start justify-between gap-4 px-5 pt-5 pb-2 sm:px-6 sm:pt-6">
          <div className="min-w-0">
            {title && (
              <h2 id={titleId} className="break-words">
                {title}
              </h2>
            )}
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          <Button variant="ghost" icon="x" label="Close" onClick={close} className="-mt-2 -mr-2" />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-2 pb-6 sm:px-6">{children}</div>
        {bottom && (
          <footer className="flex flex-wrap items-center justify-end gap-2 px-5 pb-5 sm:px-6 sm:pb-6">
            {bottom}
          </footer>
        )}
      </div>
    </dialog>,
    document.body,
  );
}

/* ------------------------------------------------------------ Floating */

interface FloatingProps {
  anchor: RefObject<HTMLElement | null>;
  onClose(): void;
  children: ReactNode;
  className?: string;
  align?: "start" | "end";
  /** At least as wide as the anchor. */
  match?: boolean;
}

/** Content that floats next to an element, above dialogs, and stays inside the screen. */
export function Floating({ anchor, onClose, children, className, align = "start", match }: FloatingProps) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const box = ref.current as HTMLDivElement;
    const place = () => {
      const from = anchor.current?.getBoundingClientRect();
      if (!from) return;
      const [width, height] = [document.documentElement.clientWidth, window.innerHeight];
      if (match) box.style.minWidth = `${from.width}px`;
      const below = height - from.bottom - 12;
      const above = from.top - 12;
      const up = box.scrollHeight > below && above > below;
      box.style.maxHeight = `${Math.min(Math.max(up ? above : below, 120), 360)}px`;
      const left = align === "end" ? from.right - box.offsetWidth : from.left;
      box.style.left = `${Math.max(8, Math.min(left, width - box.offsetWidth - 8))}px`;
      box.style.top = up ? "auto" : `${from.bottom + 4}px`;
      box.style.bottom = up ? `${height - from.top + 4}px` : "auto";
    };
    box.showPopover();
    place();
    const size = new ResizeObserver(place);
    size.observe(box);
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (!box.contains(target) && !anchor.current?.contains(target)) close.current();
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      size.disconnect();
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [anchor, align, match]);

  return (
    <div
      ref={ref}
      popover="manual"
      className={cx(
        "fixed inset-auto max-w-[calc(100vw-1rem)] overflow-y-auto rounded-md bg-float p-1.5 text-ink shadow-float",
        className,
      )}
    >
      {children}
    </div>
  );
}

/* ---------------------------------------------------------------- Menu */

export interface MenuItem {
  label: ReactNode;
  icon?: ReactNode;
  onClick?: () => unknown;
  onSelect?: () => unknown;
  /** Draws a tick for items that are on. */
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
}

interface MenuProps extends Common {
  /** Text of the button. With only an icon, `label` is read out loud instead. */
  label?: ReactNode;
  icon?: ReactNode;
  items: (MenuItem | null | undefined | false)[];
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  /** Keeps the menu open after a choice, for picking several. */
  stayOpen?: boolean;
  iconOnly?: boolean;
  align?: "start" | "end";
  /** Read out loud instead of the visible text. */
  name?: string;
  /** Replaces the whole button look. */
  trigger?: { className: string; content: ReactNode };
}

export function Menu({
  label = "More",
  icon,
  items = [],
  variant = "secondary",
  size = "md",
  stayOpen,
  iconOnly,
  align,
  trigger,
  name,
  className,
  ...rest
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const list = items.filter((item): item is MenuItem => !!item);
  const hasChecks = list.some((item) => item.checked !== undefined);

  const options = () => [
    ...(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]:not(:disabled)") ?? []),
  ];
  useEffect(() => {
    if (!open) return;
    const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]:not(:disabled)") ?? [])];
    (items.find((o) => o.ariaChecked === "true") ?? items[0])?.focus();
  }, [open]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    const all = options();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const go = (index: number) => {
      event.preventDefault();
      all[(index + all.length) % all.length]?.focus();
    };
    if (event.key === "ArrowDown") go(at + 1);
    else if (event.key === "ArrowUp") go(at - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(all.length - 1);
    else if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      close();
    } else if (event.key.length === 1 && /\S/.test(event.key)) {
      const letter = event.key.toLowerCase();
      const next = [...all.slice(at + 1), ...all.slice(0, at + 1)].find((o) =>
        o.textContent?.trim().toLowerCase().startsWith(letter),
      );
      next?.focus();
    }
  };

  const shared = {
    ref: button,
    type: "button" as const,
    "aria-haspopup": "menu" as const,
    "aria-expanded": open,
    onClick: (event: React.MouseEvent) => {
      event.stopPropagation();
      setOpen(!open);
    },
    onKeyDown: (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === "ArrowDown" && !open) {
        event.preventDefault();
        setOpen(true);
      }
    },
  };

  return (
    <>
      {trigger ? (
        <button
          {...dom(rest)}
          {...shared}
          aria-label={typeof label === "string" ? label : undefined}
          className={trigger.className}
        >
          {trigger.content}
        </button>
      ) : (
        <button
          {...dom(rest)}
          {...shared}
          aria-label={name ?? (iconOnly && typeof label === "string" ? label : undefined)}
          className={cx(
            "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-sm font-medium transition-colors",
            size === "sm" ? "hit min-h-8 text-sm" : "control",
            iconOnly ? (size === "sm" ? "w-8" : "w-10 max-sm:w-11") : "px-3.5",
            MENU_LOOK[variant] ?? MENU_LOOK.secondary,
            className,
          )}
        >
          {iconNode(icon ?? (iconOnly ? "ellipsis" : undefined), 17)}
          {!iconOnly && (
            <>
              {label}
              <Icon name="chevron-down" size={15} className="-mr-1 text-muted" />
            </>
          )}
        </button>
      )}
      {open && (
        <Floating anchor={button} onClose={() => close(false)} align={align} className="min-w-48">
          <div
            ref={menu}
            role="menu"
            aria-label={typeof label === "string" ? label : undefined}
            onKeyDown={onKeyDown}
          >
            {list.map((item, index) => (
              // biome-ignore lint/a11y/useAriaPropsSupportedByRole: items with a tick have a role that supports it
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: items may share a label
                key={index}
                type="button"
                role={
                  item.checked === undefined ? "menuitem" : stayOpen ? "menuitemcheckbox" : "menuitemradio"
                }
                aria-checked={item.checked}
                disabled={item.disabled}
                tabIndex={-1}
                onClick={(event) => {
                  event.stopPropagation();
                  if (!stayOpen) close();
                  void (item.onClick ?? item.onSelect)?.();
                }}
                className={cx(
                  "control flex w-full items-center gap-2.5 rounded-sm px-2.5 text-left transition-colors hover:bg-hover focus-visible:bg-hover focus-visible:outline-none disabled:opacity-50",
                  item.danger && "text-danger",
                )}
              >
                {iconNode(item.icon, 17)}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {hasChecks && (
                  <span className="w-4.5 text-accent-text">
                    {item.checked && <Icon name="check" size={17} />}
                  </span>
                )}
              </button>
            ))}
          </div>
        </Floating>
      )}
    </>
  );
}

const MENU_LOOK: Record<string, string> = {
  primary: "bg-accent text-accent-ink",
  secondary: "bg-raised hover:bg-[color-mix(in_oklab,var(--raised),var(--ink)_7%)]",
  ghost: "hover:bg-hover",
  danger: "bg-danger-soft text-danger",
};

/* ------------------------------------------------------------- Confirm */

interface Question {
  title: string;
  description?: string;
  action: string;
  danger: boolean;
  answer(yes: boolean): void;
}

let question: Question | null = null;
const listeners = new Set<() => void>();
const ask = (next: Question | null) => {
  question = next;
  for (const listener of listeners) listener();
};

/** `if (await confirm("Cancel this booking?")) …` */
export function confirm(
  text: string | { title?: string; description?: string; action?: string; danger?: boolean },
  options: { description?: string; action?: string; danger?: boolean } = {},
): Promise<boolean> {
  question?.answer(false);
  const given =
    typeof text === "object" && text ? text : { title: String(text ?? "Are you sure?"), ...options };
  return new Promise((resolve) => {
    ask({
      title: given.title ?? "Are you sure?",
      description: given.description,
      action: given.action ?? "Yes, continue",
      danger: given.danger ?? /delete|remove|cancel/i.test(given.title ?? ""),
      answer(yes) {
        ask(null);
        resolve(yes);
      },
    });
  });
}

export const resetOverlays = () => {
  question?.answer(false);
  toastStore.clear();
};

export function ConfirmHost() {
  const current = useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    () => question,
  );
  if (!current) return null;
  return (
    <Dialog
      size="sm"
      title={current.title}
      onClose={() => current.answer(false)}
      actions={
        <>
          <Button onClick={() => current.answer(false)}>Go back</Button>
          <Button variant={current.danger ? "danger" : "primary"} onClick={() => current.answer(true)}>
            {current.action}
          </Button>
        </>
      }
    >
      <p className="text-muted">{current.description}</p>
    </Dialog>
  );
}

export function Toaster() {
  const toasts = useSyncExternalStore(toastStore.subscribe, toastStore.get);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = ref.current as HTMLDivElement;
    // Showing it again puts it above a dialog that opened in the meantime.
    if (box.matches(":popover-open")) box.hidePopover();
    if (toasts.length) box.showPopover();
  }, [toasts]);
  return (
    <div
      ref={ref}
      popover="manual"
      role="status"
      aria-live="polite"
      className="fixed inset-auto bottom-4 left-1/2 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 animate-none! overflow-visible bg-transparent p-0"
    >
      <div className="flex flex-col items-center gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cx(
              "flex items-center gap-2 rounded-md py-2 pr-2 pl-4 shadow-float",
              t.tone === "danger" ? "bg-danger-soft text-danger" : "bg-ink text-bg",
            )}
          >
            <span className="min-w-0 max-w-md break-words font-medium">{t.text}</span>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => toastStore.dismiss(t.id)}
              className="hit flex size-8 items-center justify-center rounded-sm opacity-75 hover:opacity-100"
            >
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Tabs */

interface TabItem {
  id?: string;
  label: ReactNode;
  count?: number;
  content?: ReactNode;
}

interface TabsProps extends Common {
  /** Give each tab its `content`, or use `value` and `onChange` and draw the rest yourself. */
  items?: TabItem[];
  tabs?: (TabItem | string)[];
  value?: string;
  onChange?: (id: string) => void;
}

export function Tabs({ items, tabs, value, onChange, className, ...rest }: TabsProps) {
  const base = useId();
  const all = ((items ?? tabs ?? []) as (TabItem | string)[]).map((item) =>
    typeof item === "string" ? { id: item, label: item } : { ...item, id: item.id ?? String(item.label) },
  ) as (TabItem & { id: string })[];
  const [own, setOwn] = useState(value ?? all[0]?.id);
  const active = all.find((t) => t.id === (value ?? own)) ?? all[0];
  const { run } = useBusy();
  const choose = (id: string) => {
    setOwn(id);
    if (onChange) run(() => onChange(id));
  };
  if (!active) return null;
  const hasContent = all.some((t) => t.content !== undefined);
  return (
    <div {...dom(rest)} className={cx("flex min-w-0 flex-col gap-5", className)}>
      <div
        role="tablist"
        className="-m-1 flex gap-1 overflow-x-auto p-1 [scrollbar-width:none]"
        onKeyDown={(event) => {
          const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
          if (!step) return;
          event.preventDefault();
          const next = all[(all.indexOf(active) + step + all.length) % all.length] as (typeof all)[number];
          choose(next.id);
          document.getElementById(`${base}${next.id}`)?.focus();
        }}
      >
        {all.map((tab) => (
          <button
            key={tab.id}
            id={`${base}${tab.id}`}
            type="button"
            role="tab"
            aria-selected={tab === active}
            aria-controls={hasContent ? `${base}panel` : undefined}
            tabIndex={tab === active ? 0 : -1}
            onClick={() => choose(tab.id)}
            className={cx(
              "control inline-flex items-center gap-2 whitespace-nowrap rounded-sm px-3.5 font-medium transition-colors",
              tab === active ? "bg-accent-soft text-accent-text" : "text-muted hover:bg-hover hover:text-ink",
            )}
          >
            {tab.label}
            {tab.count !== undefined && <span className="text-sm tabular-nums opacity-75">{tab.count}</span>}
          </button>
        ))}
      </div>
      {hasContent && (
        <div id={`${base}panel`} role="tabpanel" aria-labelledby={`${base}${active.id}`} className="min-w-0">
          {active.content}
        </div>
      )}
    </div>
  );
}
