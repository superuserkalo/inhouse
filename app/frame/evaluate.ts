import * as React from "react";
import { ScreenError } from "./runtime.ts";

type Exports = Record<string, unknown>;

/** React's production build replaces messages with numbers. These are the ones a screen can cause. */
const REACT_ERRORS: Record<string, string> = {
  "31": "An object was used as text: {0}. Show one of its fields instead, for example {row.name}.",
  "60": "dangerouslySetInnerHTML must be { __html: … }.",
  "62": "The style prop must be an object, for example style={{ marginTop: 8 }}.",
  "130": "A component is {0}. Check its name and that it is imported from @inhouse/kit.",
  "137": "<{0}> cannot have children.",
  "185":
    "The screen updates itself forever. Do not set state while rendering or in an effect without dependencies.",
  "300": "Hooks ran in a different order. Call every hook at the top of the component, before any return.",
  "310": "Hooks ran in a different order. Call every hook at the top of the component, before any return.",
  "321": "A hook was called outside a component. Call hooks only at the top of a component.",
};

const closest = (name: string, names: string[]): string | undefined => {
  const words = (text: string) => text.toLowerCase();
  const wanted = words(name);
  const distance = (a: string, b: string) => {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let previous = row[0] as number;
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const before = row[j] as number;
        row[j] = Math.min(before + 1, (row[j - 1] as number) + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
        previous = before;
      }
    }
    return row[b.length] as number;
  };
  return names
    .map((n) => ({
      n,
      d: words(n).includes(wanted) || wanted.includes(words(n)) ? 1 : distance(wanted, words(n)),
    }))
    .filter(({ d }) => d <= 3)
    .sort((a, b) => a.d - b.d)[0]?.n;
};

const PREFIX = "return function (require, module, exports) {";
const SUFFIX = "\n}\n//# sourceURL=screen.tsx";

/** How many lines the browser and the wrapper put before the screen's first line. */
const LINES_BEFORE = (() => {
  try {
    new Function(`${PREFIX}throw new Error("measure")${SUFFIX}`)()();
  } catch (error) {
    const line = /screen\.tsx:(\d+)/.exec((error as Error).stack ?? "");
    if (line) return Number(line[1]) - 1;
  }
  return 2;
})();

let source: string[] = [];

/**
 * Runs the compiled screen and returns its component. Everything in the kit and React's hooks are in scope
 * even when the import was forgotten, and anything that does not exist is explained by name.
 */
export function evaluate(compiled: string, kit: Exports, documented: string[]): React.ComponentType {
  source = compiled.split("\n");
  const react = { ...React, default: React, __esModule: true };
  const guarded = new Proxy(kit, {
    get(target, key) {
      if (typeof key === "symbol" || key in target) return target[key as string];
      if (key === "default") return guarded;
      if (key === "__esModule") return true;
      const near = closest(key, documented);
      throw new ScreenError(
        `"${key}" is not in @inhouse/kit.${near ? ` Did you mean ${near}?` : ""} It has: ${documented.join(", ")}.`,
      );
    },
  });
  const require = (id: string) => {
    if (id === "react") return react;
    if (id === "@inhouse/kit") return guarded;
    throw new ScreenError(`Screens can only import "react" and "@inhouse/kit", not "${id}".`);
  };
  // Used like the browser's own confirm, the kit's would always say yes and delete things unasked.
  if (/(?:if \(|!|&&|\|\||\?)\s*(?:\(0, )?_kit\w*\.confirm\b/.test(compiled))
    throw new ScreenError('confirm() returns a promise. Write: if (await confirm("…")) { … }');
  const scope: Exports = { ...pick(React as unknown as Exports), ...kit, React };
  delete scope.confirm;
  const params = Object.keys(scope).filter((name) => /^[A-Za-z_$][\w$]*$/.test(name) && name !== "default");
  const module = { exports: {} as Exports };
  const outer = new Function(...params, `${PREFIX}${compiled}${SUFFIX}`) as (
    ...args: unknown[]
  ) => (...args: unknown[]) => void;
  outer(...params.map((name) => scope[name]))(require, module, module.exports);

  const main = module.exports.default ?? (typeof module.exports === "function" ? module.exports : undefined);
  if (main) return component(main);
  const named = Object.values(module.exports).find((value) => typeof value === "function");
  if (named) return component(named);
  throw new ScreenError("The screen needs a default export: export default function Screen() { … }");
}

const component = (value: unknown): React.ComponentType => {
  if (
    typeof value === "function" ||
    (value && typeof value === "object" && "$$typeof" in value && !React.isValidElement(value))
  )
    return value as React.ComponentType;
  if (React.isValidElement(value)) return () => value;
  throw new ScreenError("The default export must be a component: export default function Screen() { … }");
};

const pick = (react: Exports): Exports =>
  Object.fromEntries(
    Object.entries(react).filter(([name]) =>
      /^use[A-Z]|^(Fragment|memo|forwardRef|createContext)$/.test(name),
    ),
  );

/** An error as text that names the cause, the line of the screen and the component. */
export function explain(error: unknown, componentStack?: string | null): string {
  const raw = error instanceof Error ? error.message : String(error);
  const name =
    error instanceof Error && !(error instanceof ScreenError) && error.name !== "Error" ? error.name : "";
  let text = raw;
  const react = /Minified React error #(\d+)/.exec(raw);
  if (react) {
    const args = [...raw.matchAll(/args\[\]=([^&\s]*)/g)].map(([, arg]) => decodeURIComponent(arg as string));
    const known = REACT_ERRORS[react[1] as string];
    if (known) text = known.replace(/\{(\d)\}/g, (_, i) => args[Number(i)] || "undefined");
  } else if (/localStorage|sessionStorage|document\.cookie|'cookie'/.test(raw)) {
    text =
      "Screens have no localStorage, sessionStorage or cookies. Keep data in tables with addRow and updateRow.";
  } else if (name) text = `${name}: ${raw}`;

  const where: string[] = [];
  const line = error instanceof Error ? lineOf(error.stack) : null;
  if (line) where.push(`Line ${line.number}: ${line.text}`);
  const inside = componentStack
    ?.split("\n")
    .map((l) => /^\s*(?:at\s+)?([A-Z]\w*)(?:@| \()(.*)/.exec(l))
    .find((m) => m?.[2]?.includes("screen.tsx"))?.[1];
  if (inside) where.push(`In <${inside}>`);
  return [text, ...where].join("\n");
}

function lineOf(stack: string | undefined): { number: number; text: string } | null {
  const match = /screen\.tsx:(\d+)/.exec(stack ?? "");
  const number = match ? Number(match[1]) - LINES_BEFORE : 0;
  const text = source[number - 1]?.trim().slice(0, 200);
  return text ? { number, text } : null;
}
