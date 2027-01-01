import cabin from "@fontsource/cabin/files/cabin-latin-700-normal.woff2?no-inline";
import cabinExt from "@fontsource/cabin/files/cabin-latin-ext-700-normal.woff2?no-inline";
import interExt from "@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?no-inline";
import inter from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?no-inline";
import type { FrameInit, HostToFrame } from "@shared/types.ts";
import { Component, type ComponentType, type ReactNode, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { evaluate, explain } from "./evaluate.ts";
import { resetFormats } from "./format.ts";
import { aliases, kit } from "./kit.ts";
import "./kit.css";
import { connect, DataError, isBusy, onActivity, report, send, session } from "./runtime.ts";
import { ask, invalidate, resetStore } from "./store.ts";
import { applyTheme, assignTones } from "./theme.ts";
import { toast } from "./toast.ts";
import { copy } from "./ui/base.tsx";
import { Button, followLink, Notice } from "./ui/layout.tsx";
import { ConfirmHost, resetOverlays, Toaster } from "./ui/overlay.tsx";

const base = (document.currentScript as HTMLScriptElement | null)?.src ?? window.location.href;

// Loaded from here because the address of the stylesheet's folder is only known while running.
const LATIN =
  "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
const LATIN_EXT =
  "U+0100-0130, U+0132-0151, U+0154-02BA, U+02BD-02C5, U+02C7-02CC, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C0";
for (const [family, url, weight, range] of [
  ["Inter Variable", inter, "100 900", LATIN],
  ["Inter Variable", interExt, "100 900", LATIN_EXT],
  ["Cabin", cabin, "700", LATIN],
  ["Cabin", cabinExt, "700", LATIN_EXT],
] as const) {
  const file = url.split("/").pop() as string;
  document.fonts.add(
    new FontFace(family, `url("${new URL(file, base)}") format("woff2")`, {
      weight,
      display: "swap",
      unicodeRange: range,
    }),
  );
}

/* ----------------------------------------------------------- One screen */

interface BoundaryProps {
  onCrash(error: unknown, stack?: string | null): void;
  children: ReactNode;
}

class Boundary extends Component<BoundaryProps, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override componentDidCatch(error: unknown, info: { componentStack?: string | null }) {
    this.props.onCrash(error, info.componentStack);
  }
  override render() {
    return this.state.failed ? (
      <Crashed onRetry={() => this.setState({ failed: false })} />
    ) : (
      this.props.children
    );
  }
}

function Crashed({ onRetry }: { onRetry?: () => void }) {
  const { screens, screen, me } = session();
  const name = screens.find((s) => s.id === screen.id)?.name ?? "This screen";
  return (
    <main className="mx-auto w-full max-w-[40rem] px-4 pt-5 sm:px-6">
      <Notice tone="warning" title={`${name} has a problem and cannot be shown`}>
        <p>
          Your data is safe.{" "}
          {me.role === "public" ? "Please try again later." : "The assistant can repair the screen."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {me.role !== "public" && (
            <Button
              variant="primary"
              onClick={() => ask(`The ${name} screen does not open. Please find out why and fix it.`)}
            >
              Ask the assistant to fix it
            </Button>
          )}
          {onRetry && <Button onClick={onRetry}>Try again</Button>}
        </div>
      </Notice>
    </main>
  );
}

function Mounted({ onMount, children }: { onMount(): void; children: ReactNode }) {
  useEffect(onMount, [onMount]);
  return children;
}

let root: Root | null = null;
let stopReady = () => {};

function visibleText(): string {
  // biome-ignore lint/performance/useDomNodeTextContent: only what a person can see counts
  let text = document.body.innerText;
  // Checks may run in a frame that is not displayed. Without a layout, innerText glues everything together.
  if (!text.includes("\n")) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const parts: string[] = [];
    while (walker.nextNode()) parts.push(walker.currentNode.textContent ?? "");
    text = parts.join("\n");
  }
  return text
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

/** Says "ready" once the screen is drawn and its first requests are answered. */
function watchReady() {
  stopReady();
  const started = Date.now();
  let timer = 0;
  const done = () => {
    stop();
    const text = visibleText();
    send({ type: "ready", text: text.length > 1500 ? `${text.slice(0, 1500)}…` : text });
  };
  const check = () => {
    window.clearTimeout(timer);
    const left = 6000 - (Date.now() - started);
    timer = window.setTimeout(done, isBusy() ? Math.max(left, 0) : Math.min(150, Math.max(left, 0)));
  };
  const unsubscribe = onActivity(check);
  const stop = () => {
    window.clearTimeout(timer);
    unsubscribe();
  };
  stopReady = stop;
  check();
}

function show(init: FrameInit, port: MessagePort) {
  stopReady();
  root?.unmount();
  resetOverlays();
  resetStore();
  resetFormats();
  connect(init, port, onMessage);
  applyTheme(init.app.color, init.dark);
  assignTones(init.tables);
  document.documentElement.lang = init.app.locale || "en";
  document.title = init.screens.find((s) => s.id === init.screen.id)?.name ?? init.app.name;
  window.scrollTo(0, 0);

  const crash = (error: unknown, stack?: string | null) => {
    if (!(error instanceof DataError)) report(explain(error, stack));
  };
  let Screen: ComponentType;
  try {
    Screen = evaluate(init.screen.compiled, { ...aliases, ...kit }, Object.keys(kit));
  } catch (error) {
    crash(error);
    Screen = Crashed;
  }
  const container =
    document.getElementById("root") ?? document.body.appendChild(document.createElement("div"));
  root = createRoot(container, {
    onCaughtError: () => {},
    onUncaughtError: (error, info) => crash(error, info.componentStack),
  });
  root.render(
    <>
      <Mounted onMount={watchReady}>
        <Boundary onCrash={crash}>
          <Screen />
        </Boundary>
      </Mounted>
      <ConfirmHost />
      <Toaster />
    </>,
  );
}

function onMessage(message: HostToFrame) {
  if (message.type === "changed") invalidate(message.tables);
  else if (message.type === "theme") applyTheme(session().app.color, message.dark);
}

/* ----------------------------------------------------------- The window */

window.addEventListener("message", (event: MessageEvent<FrameInit>) => {
  const port = event.ports[0];
  // Only the page around the frame may start a screen, never one the screen opened itself.
  if (event.source !== window.parent || event.data?.type !== "inhouse:init" || !port) return;
  show(event.data, port);
});

function failed(error: unknown) {
  if (!root || error instanceof DataError) return;
  report(explain(error));
  toast("Something went wrong with that.", { tone: "danger" });
}
window.addEventListener("error", (event) => {
  // Harmless, and sent by browsers while charts measure themselves.
  if (/ResizeObserver loop/.test(event.message)) return;
  failed(event.error ?? event.message);
});
window.addEventListener("unhandledrejection", (event) => {
  event.preventDefault();
  failed(event.reason);
});

// A link or a form that the screen does not handle must not replace the screen.
document.addEventListener("click", (event) =>
  followLink(event, (text) => {
    if (copy(text)) toast(`Copied ${text}`);
  }),
);
document.addEventListener("submit", (event) => event.preventDefault());

// Dialogs of the browser are blocked in the sandbox and would fail without a word.
window.alert = (text) => toast(text);
window.confirm = (text) => {
  report(`confirm("${text}") does not work in a screen. Use: if (await confirm("…")) from @inhouse/kit.`);
  return false;
};
window.prompt = (text) => {
  report(`prompt("${text}") does not work in a screen. Use a Dialog with a Form from @inhouse/kit.`);
  return null;
};
