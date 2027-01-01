import { Check, type LucideIcon } from "lucide-react";
import {
  createContext,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useContext,
  useId,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { Link } from "../lib/router.tsx";
import { cx } from "./cx.ts";

interface TriggerProps {
  ref: Ref<HTMLButtonElement>;
  popoverTarget: string;
  "aria-haspopup": "menu" | "dialog";
  "aria-expanded": boolean;
  "aria-controls": string;
}

interface PopoverProps {
  trigger: (props: TriggerProps) => ReactNode;
  children: ReactNode;
  align?: "start" | "end";
  role?: "menu" | "dialog";
  label: string;
  className?: string;
}

const CloseContext = createContext(() => {});

/** Closes the popover this component is shown in. */
export const useClosePopover = () => useContext(CloseContext);

const GAP = 6;
const EDGE = 8;

/** Opens next to its trigger in the top layer, above dialogs and frames. */
export function Popover({
  trigger,
  children,
  align = "start",
  role = "dialog",
  label,
  className,
}: PopoverProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  function place() {
    const at = button.current?.getBoundingClientRect();
    const box = panel.current;
    if (!at || !box) return;
    const { offsetWidth: width, offsetHeight: height } = box;
    const wanted = align === "end" ? at.right - width : at.left;
    const below = at.bottom + GAP;
    const top =
      below + height > innerHeight - EDGE && at.top - GAP - height > EDGE ? at.top - GAP - height : below;
    box.style.left = `${Math.max(EDGE, Math.min(wanted, innerWidth - width - EDGE))}px`;
    box.style.top = `${Math.max(EDGE, Math.min(top, innerHeight - height - EDGE))}px`;
  }

  const close = () => panel.current?.hidePopover();

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (role !== "menu") return;
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLElement>("[role^=menuitem]:not([aria-disabled=true])"),
    ];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    items.at(to % items.length)?.focus();
  }

  return (
    <>
      {trigger({
        ref: button,
        popoverTarget: id,
        "aria-haspopup": role,
        "aria-expanded": open,
        "aria-controls": id,
      })}
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: the role is menu or dialog */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the role is menu or dialog */}
      <div
        ref={panel}
        id={id}
        popover="auto"
        role={role}
        aria-label={label}
        onKeyDown={move}
        onBeforeToggle={(event) => {
          if (event.newState !== "open") return;
          event.currentTarget.style.visibility = "hidden";
          flushSync(() => setOpen(true));
        }}
        onToggle={(event) => {
          if (event.newState !== "open") return setOpen(false);
          place();
          event.currentTarget.style.visibility = "";
          const first = panel.current?.querySelector<HTMLElement>(
            "[autofocus], [role^=menuitem], input, button, a",
          );
          first?.focus({ preventScroll: true });
        }}
        className={cx(
          "in-panel fixed inset-auto m-0 max-h-[calc(100dvh-1rem)] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-m bg-surface p-1.5 text-ink shadow-float dark:bg-raised",
          role === "menu" && "min-w-52",
          className,
        )}
      >
        {open && <CloseContext value={close}>{children}</CloseContext>}
      </div>
    </>
  );
}

export function Menu(props: Omit<PopoverProps, "role">) {
  return <Popover role="menu" {...props} />;
}

interface ItemProps {
  children: ReactNode;
  icon?: LucideIcon;
  start?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  href?: string;
  onSelect?: () => void;
}

export function MenuItem({
  children,
  icon: Icon,
  start,
  danger,
  disabled,
  checked,
  href,
  onSelect,
}: ItemProps) {
  const className = cx(
    "flex min-h-9 w-full items-center gap-2.5 rounded-small px-2.5 py-1.5 text-left text-sm phone:min-h-11 phone:text-base",
    danger && "text-danger",
    disabled ? "opacity-50" : "hover-tone",
  );
  const content = (
    <>
      {start ?? (Icon && <Icon size={16} className={danger ? "" : "text-muted"} aria-hidden />)}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {checked && <Check size={16} aria-hidden />}
    </>
  );
  const close = useClosePopover();
  function select() {
    close();
    onSelect?.();
  }
  const role = checked === undefined ? "menuitem" : "menuitemradio";
  const shared = { role, className, "aria-checked": checked, tabIndex: -1, onClick: select };
  if (href && !disabled) {
    return (
      <Link href={href} {...shared}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" aria-disabled={disabled} disabled={disabled} {...shared}>
      {content}
    </button>
  );
}

export function MenuGroup({ label, children }: { label?: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for forms
    <div role="group" aria-label={label} className="not-first:mt-3">
      {label && <div className="px-2.5 pb-1 text-sm text-muted">{label}</div>}
      {children}
    </div>
  );
}
