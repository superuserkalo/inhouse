import type { DataRequest, FrameInit, FrameToHost, HostToFrame } from "@shared/types.ts";
import { useEffect, useRef, useState } from "react";
import { errorText } from "../lib/api.ts";
import { cx } from "../ui/cx.ts";

const SHOW_AFTER = 1200;

/**
 * Opens the phone or mail app for a screen. Only plain addresses, without the text or extra recipients a screen
 * could add after a "?", and only right after someone clicked.
 */
export function openAddress(href: string) {
  const address = href.split("?")[0]?.trim() ?? "";
  const plain =
    /^tel:[\d\s+()-]{2,32}$/i.test(address) ||
    /^mailto:[^\s@,;:/%]+@[^\s@,;:/%]+\.[^\s@,;:/%]+$/i.test(address);
  if (plain && navigator.userActivation?.isActive) window.location.href = address;
}

interface Props {
  init: Omit<FrameInit, "type">;
  title: string;
  request: (request: DataRequest) => Promise<unknown>;
  onEvent: (event: Exclude<FrameToHost, { type: "data" }>) => void;
  /** Calls back with the tables that changed. Returns a way to stop. */
  subscribe?: (changed: (tables: string[]) => void) => () => void;
  className?: string;
}

/**
 * Owns the sandboxed page a screen runs in. Everything a screen can do goes through the port made here.
 * A changed screen is handed to the same page, so nothing flashes; only the theme changes in place.
 */
export function Frame({ init, title, request, onEvent, subscribe, className }: Props) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const port = useRef<MessagePort | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [painted, setPainted] = useState(false);
  const [left, setLeft] = useState(false);
  const latest = useRef({ init, request, onEvent });
  latest.current = { init, request, onEvent };
  const { dark, ...content } = init;
  const signature = JSON.stringify(content);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the signature stands for everything in `init` but the theme
  useEffect(() => {
    if (!loaded || left) return;
    const { port1, port2 } = new MessageChannel();
    const post = (message: HostToFrame) => port1.postMessage(message);
    port1.onmessage = async ({ data }: MessageEvent<FrameToHost>) => {
      setPainted(true);
      if (data.type !== "data") return latest.current.onEvent(data);
      try {
        post({ type: "result", id: data.id, result: await latest.current.request(data.request) });
      } catch (error) {
        post({ type: "failed", id: data.id, error: errorText(error) });
      }
    };
    port.current = port1;
    iframe.current?.contentWindow?.postMessage({ type: "inhouse:init", ...latest.current.init }, "*", [
      port2,
    ]);
    const timer = setTimeout(() => setPainted(true), SHOW_AFTER);
    return () => {
      clearTimeout(timer);
      port1.close();
    };
  }, [loaded, left, signature]);

  useEffect(() => {
    port.current?.postMessage({ type: "theme", dark } satisfies HostToFrame);
  }, [dark]);

  useEffect(
    () =>
      subscribe?.((tables) => port.current?.postMessage({ type: "changed", tables } satisfies HostToFrame)),
    [subscribe],
  );

  function load() {
    if (!loaded) return setLoaded(true);
    // Another page is in there now. It never gets a port, and the one from before is closed.
    setLeft(true);
    onEvent({ type: "error", message: "The screen tried to open another page inside itself." });
  }

  if (left) return null;
  return (
    <iframe
      ref={iframe}
      src="/frame/"
      title={title}
      sandbox="allow-scripts allow-forms allow-downloads"
      onLoad={load}
      className={cx("block size-full border-0", !painted && "opacity-0", className)}
    />
  );
}
