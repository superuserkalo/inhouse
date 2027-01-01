import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { DataError } from "../runtime.ts";
import { toast } from "../toast.ts";
import { icons } from "./icons.ts";

export const cx = (...parts: unknown[]) => parts.filter((p) => typeof p === "string" && p).join(" ");

/** Accepted by every component. Anything else a screen passes by mistake is ignored. */
export interface Common {
  className?: string;
  style?: CSSProperties;
  id?: string;
}

const warned = new Set<string>();

/** Passes on the attributes that are safe on any element and drops the rest. */
export function dom(props: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props))
    if (key === "id" || key === "style" || key === "tabIndex" || /^(aria|data)-/.test(key)) out[key] = value;
  return out;
}

const kebab = (name: string) =>
  name
    .replace(/Icon$/, "")
    .replace(/([a-z\d])([A-Z])/g, "$1-$2")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();

const SAME: Record<string, keyof typeof icons> = {
  add: "plus",
  edit: "pencil",
  delete: "trash-2",
  trash: "trash-2",
  remove: "trash-2",
  close: "x",
  home: "house",
  dashboard: "layout-dashboard",
  money: "banknote",
  dollar: "circle-dollar-sign",
  "dollar-sign": "circle-dollar-sign",
  warning: "triangle-alert",
  "alert-triangle": "triangle-alert",
  "alert-circle": "circle-alert",
  "check-circle": "circle-check",
  "x-circle": "circle-x",
  "help-circle": "circle-help",
  "bar-chart": "chart-column",
  "pie-chart": "chart-pie",
  "line-chart": "chart-line",
  more: "ellipsis",
  "more-horizontal": "ellipsis",
  location: "map-pin",
  tool: "wrench",
  time: "clock",
  team: "users",
  person: "user",
  customer: "user",
  customers: "users",
  kanban: "square-kanban",
  tasks: "list-checks",
  invoice: "receipt-text",
  document: "file-text",
  note: "notebook-pen",
  message: "message-square",
};

interface IconProps extends Common {
  /** A lucide name such as "calendar-days". */
  name?: string;
  size?: number;
  /** Read out loud. Without it the icon counts as decoration. */
  label?: string;
}

export function Icon({ name = "", size = 18, label, className, style }: IconProps) {
  const key = kebab(String(name));
  const shape = icons[key as keyof typeof icons] ?? icons[SAME[key] ?? "circle"];
  if (!(key in icons) && !(key in SAME) && !warned.has(key)) {
    warned.add(key);
    console.warn(`There is no icon "${name}".`);
  }
  const pixels = Number(size) || 18;
  return (
    // biome-ignore lint/a11y/noSvgWithoutTitle: named by aria-label, or hidden when it only decorates
    <svg
      width={pixels}
      height={pixels}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cx("shrink-0", className)}
      style={style}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <path d={shape} />
    </svg>
  );
}

/** Lets `icon` be a name or something already rendered. */
export const iconNode = (icon: ReactNode, size = 18): ReactNode =>
  typeof icon === "string" ? <Icon name={icon} size={size} /> : icon;

/** Runs a handler and is true while the promise it returned is pending, so nothing is sent twice. */
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = (work: () => unknown): unknown => {
    const result = work();
    if (!(result instanceof Promise)) return result;
    setBusy(true);
    return result
      .catch((error) => {
        // The person already saw a message about these.
        if (!(error instanceof DataError)) throw error;
      })
      .finally(() => setBusy(false));
  };
  return { busy, run };
}

export function useMedia(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}

export const useNarrow = () => useMedia("(width < 40rem)");

/** Copies text. The newer clipboard interface is not available inside the sandbox. */
export function copy(text: string): boolean {
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  const host = document.activeElement?.closest("dialog") ?? document.body;
  const before = document.activeElement as HTMLElement | null;
  host.append(area);
  area.select();
  const done = document.execCommand("copy");
  area.remove();
  before?.focus();
  return done;
}

/** Opens a web page in a new tab, or copies its address where the browser does not allow that. */
export function openUrl(url: string) {
  const opened = window.open(url, "_blank");
  if (opened) opened.opener = null;
  else if (copy(url)) toast("Link copied. Paste it into a new tab to open it.");
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <Icon name="refresh-cw" size={size} className="spin" />;
}
