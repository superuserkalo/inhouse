import type { DataRequest, DataResults, FrameInit, FrameToHost, HostToFrame } from "@shared/types.ts";

/** What the host sent for the screen that is showing now. */
let current: FrameInit;
let port: MessagePort | null = null;
let lastId = 0;
const waiting = new Map<
  number,
  { resolve: (value: never) => void; reject: (error: Error) => void; timer: number }
>();
const reported = new Set<string>();
const listeners = new Set<() => void>();

export const session = (): FrameInit => current;

/** An error the person has already been told about, so it must not count as a crash. */
export class DataError extends Error {}

/** A mistake in the screen's code, phrased so that whoever wrote the code can fix it. */
export class ScreenError extends Error {}

export function connect(init: FrameInit, next: MessagePort, onMessage: (message: HostToFrame) => void) {
  for (const { timer } of waiting.values()) window.clearTimeout(timer);
  waiting.clear();
  reported.clear();
  port?.close();
  current = init;
  port = next;
  next.onmessage = (event: MessageEvent<HostToFrame>) => {
    const message = event.data;
    if (message.type === "result") settle(message.id, ({ resolve }) => resolve(message.result as never));
    else if (message.type === "failed")
      settle(message.id, ({ reject }) => reject(new DataError(message.error)));
    else onMessage(message);
  };
}

export function send(message: FrameToHost) {
  port?.postMessage(message);
}

export function request<R extends DataRequest>(body: R): Promise<DataResults[R["op"]]> {
  return new Promise((resolve, reject) => {
    const id = ++lastId;
    send({ type: "data", id, request: body });
    const timer = window.setTimeout(
      () => settle(id, (w) => w.reject(new DataError("The server took too long to answer. Try again."))),
      30_000,
    );
    waiting.set(id, { resolve: resolve as (value: never) => void, reject, timer });
    announce();
  });
}

function settle(id: number, finish: (entry: NonNullable<ReturnType<typeof waiting.get>>) => void) {
  const entry = waiting.get(id);
  if (!entry) return;
  waiting.delete(id);
  window.clearTimeout(entry.timer);
  finish(entry);
  announce();
}

export const isBusy = () => waiting.size > 0;

/** Called whenever a request starts or ends. */
export function onActivity(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function announce() {
  for (const listener of listeners) listener();
}

/** Tells the host about a problem once per screen, whatever number of times it happens. */
export function report(message: string) {
  if (reported.has(message) || reported.size >= 10) return;
  reported.add(message);
  send({ type: "error", message });
}
