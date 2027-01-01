import type { DataRequest, FrameInit, FrameToHost, HostToFrame, Row, Value } from "@shared/types.ts";
import { transform } from "sucrase";
import guide from "../KIT.md?raw";
import { applyQuery } from "../schema.ts";
import { app, seed, tables } from "./data.ts";
import gallery from "./gallery.md?raw";

/* The page around the frame, with rows in memory instead of a server. Every example in KIT.md is a screen here. */

const IDS: Record<string, [id: string, icon: string]> = {
  List: ["repairs", "wrench"],
  Board: ["workshop", "square-kanban"],
  Calendar: ["bookings", "calendar-days"],
  "Week plan": ["week", "calendar-range"],
  Morning: ["overview", "sun"],
  Calculator: ["quote", "calculator"],
  "One record": ["customer", "user"],
  "Public form": ["enquiry", "message-square"],
};

interface Example {
  id: string;
  name: string;
  icon: string;
  source: string;
}

const examples: Example[] = [...`${guide}\n${gallery}`.matchAll(/^### (.+)\n+```tsx\n([\s\S]*?)^```/gm)].map(
  ([, name = "", source = ""]) => {
    const [id, icon] = IDS[name] ?? [name.toLowerCase().replaceAll(" ", "-"), "circle"];
    return { id, name, icon, source };
  },
);

const query = new URLSearchParams(window.location.search);
const frame = document.querySelector("iframe") as HTMLIFrameElement;
const nav = document.querySelector("nav") as HTMLElement;
const rows = seed();
const log: FrameToHost[] = [];
let port: MessagePort | null = null;
let current = query.get("screen") ?? "repairs";
let params: Record<string, string> = Object.fromEntries(
  [...query].filter(([key]) => !["screen", "dark", "bare", "role", "color"].includes(key)),
);
let dark = query.has("dark");

const compile = (source: string) =>
  transform(source, { transforms: ["typescript", "jsx", "imports"], jsxRuntime: "classic", production: true })
    .code;

async function answer(request: DataRequest): Promise<unknown> {
  await new Promise((resolve) => setTimeout(resolve, 40));
  if (request.op === "sql") {
    const body = {
      sql: request.sql,
      params: request.params ?? [],
      tables: tables.map((t) => ({
        id: t.id,
        rows: rows[t.id],
        columns: ["id", "created_at", "updated_at", ...t.fields.map((f) => f.id)],
      })),
    };
    const result = await (await fetch("/sql", { method: "POST", body: JSON.stringify(body) })).json();
    if (result.error) throw new Error(result.error);
    return result;
  }
  const table = tables.find((t) => t.id === request.table);
  const list = rows[request.table];
  if (!table || !list) throw new Error(`There is no table "${request.table}".`);
  if (request.op === "get") return list.find((r) => r.id === request.id) ?? null;
  if (request.op === "list") {
    const found = applyQuery(table, list, request);
    const offset = request.offset ?? 0;
    return { total: found.length, rows: found.slice(offset, offset + (request.limit ?? 200)) };
  }
  const stamp = new Date().toISOString();
  if (request.op === "add") {
    const missing = table.fields.find((f) => f.required && (request.values[f.id] ?? null) === null);
    if (missing) throw new Error(`${missing.name} is required.`);
    const blank = Object.fromEntries(table.fields.map((f) => [f.id, f.type === "checkbox" ? false : null]));
    const row = {
      id: Math.random().toString(36).slice(2, 10),
      created_at: stamp,
      updated_at: stamp,
      ...(blank as Record<string, Value>),
      ...request.values,
    } as Row;
    list.unshift(row);
    return row;
  }
  const index = list.findIndex((r) => r.id === request.id);
  if (index < 0) throw new Error(`This ${table.singular.toLowerCase()} no longer exists.`);
  if (request.op === "remove") return { removed: list.splice(index, 1).length > 0 };
  list[index] = { ...(list[index] as Row), ...request.values, updated_at: stamp };
  return list[index];
}

const post = (message: HostToFrame) => port?.postMessage(message);

function open(compiled: string, id = current) {
  const channel = new MessageChannel();
  port?.close();
  port = channel.port1;
  const mine = port;
  mine.onmessage = async ({ data }: MessageEvent<FrameToHost>) => {
    log.push(data);
    if (data.type === "data") {
      try {
        const result = await answer(data.request);
        mine.postMessage({ type: "result", id: data.id, result } satisfies HostToFrame);
        if ("table" in data.request && !["list", "get"].includes(data.request.op))
          post({ type: "changed", tables: [data.request.table] });
      } catch (error) {
        mine.postMessage({
          type: "failed",
          id: data.id,
          error: (error as Error).message,
        } satisfies HostToFrame);
      }
    } else if (data.type === "navigate") {
      params = data.params;
      go(data.screen);
    } else if (data.type === "error") console.warn(`screen: ${data.message}`);
    else if (data.type === "ask") console.info(`ask: ${data.text}`);
  };
  const init: FrameInit = {
    type: "inhouse:init",
    app: { ...app, color: query.get("color") ? `#${query.get("color")}` : app.color },
    tables,
    screens: examples.map(({ id, name, icon }) => ({ id, name, icon })),
    screen: { id, compiled },
    params,
    me:
      query.get("role") === "public" ? { name: "Visitor", role: "public" } : { name: "Ines", role: "owner" },
    dark,
  };
  frame.contentWindow?.postMessage(init, "*", [channel.port2]);
}

function go(id: string) {
  current = id;
  const example = examples.find((e) => e.id === id) ?? (examples[0] as Example);
  open(compile(example.source), example.id);
  draw();
}

function draw() {
  nav.replaceChildren(
    ...examples.map((example) => {
      const button = document.createElement("button");
      button.textContent = example.name;
      button.setAttribute("aria-current", String(example.id === current));
      button.onclick = () => {
        params = example.id === "customer" ? { id: "c1" } : {};
        go(example.id);
      };
      return button;
    }),
    toggle("Dark", dark, (on) => {
      dark = on;
      document.documentElement.dataset.theme = on ? "dark" : "light";
      post({ type: "theme", dark: on });
    }),
    toggle("Phone", frame.style.width === "390px", (on) => {
      frame.style.width = on ? "390px" : "";
    }),
  );
}

function toggle(text: string, on: boolean, change: (on: boolean) => void) {
  const label = document.createElement("label");
  const input = Object.assign(document.createElement("input"), { type: "checkbox", checked: on });
  input.onchange = () => change(input.checked);
  label.append(input, text);
  return label;
}

const harness = {
  log,
  rows,
  examples: examples.map((e) => e.id),
  run: (source: string) => open(compile(source), "draft"),
  runCompiled: (compiled: string) => open(compiled, "draft"),
  go: (id: string, next: Record<string, string> = {}) => {
    params = next;
    go(id);
  },
  post,
};
export type Harness = typeof harness;
Object.assign(window, { harness });

if (query.has("bare")) document.body.classList.add("bare");
document.documentElement.dataset.theme = dark ? "dark" : "light";
if (current === "customer" && !params.id) params = { id: "c1" };
frame.onload = () => go(current);
frame.src = "/frame/";
