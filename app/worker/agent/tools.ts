import { jsonSchema, type Tool, tool } from "ai";
import { z } from "zod";
import type { Actor, Agent, Value } from "../../shared/types.ts";
import type { Action } from "../actions.ts";
import { appSchema, fieldSchema, mergeTables, screenSchema, tableSchema } from "../blueprint.ts";
import { compileScreen } from "../compile.ts";
import { Problem, settle } from "../errors.ts";
import type { Workspace } from "../workspace.ts";
import { readWebsite } from "./website.ts";

type Labelled = { tool: Tool; label: (input: never) => string };
export type Toolbox = Record<string, Labelled>;

const value = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const rowValues = z.record(z.string(), value);

/** A tool with the words people see while it runs. */
function define<T>(
  description: string,
  input: z.ZodType<T>,
  label: (input: T) => string,
  execute: (input: T) => Promise<string>,
): Labelled {
  return {
    tool: tool({ description, inputSchema: input, execute }) as Tool,
    label: label as Labelled["label"],
  };
}

const rowCount = (n: number) => `${n} ${n === 1 ? "row" : "rows"}`;

export function buildTools(
  workspace: Workspace,
  context: {
    actor: Actor;
    agent: Agent;
    threadId: string;
    asked: (approvalId: string) => void;
    mentioned: (url: string) => boolean;
  },
  builds: boolean,
): Toolbox {
  const { actor } = context;
  const tableName = (id: string) =>
    (builds ? workspace.store.draft.get() : workspace.store.live.get()).tables.find((t) => t.id === id)
      ?.name ?? id;
  const screenName = (id: string) => workspace.store.draft.get().screens.find((s) => s.id === id)?.name ?? id;

  const propose = async (action: Action): Promise<string> => {
    const result = await workspace.propose(action, actor, context.threadId);
    if ("done" in result) return result.done;
    context.asked(result.approvalId);
    return "Waiting for a person to allow this. Say what you asked for and stop.";
  };

  const working: Toolbox = {
    query: define(
      "Read rows with one SQLite SELECT. Tables and columns are named by id; every row also has id, created_at and updated_at. Dates are text like 2027-03-31, checkboxes are 1 or 0. At most 200 rows come back, so aggregate and filter in SQL.",
      z.object({ sql: z.string(), target: z.enum(["live", "draft"]).default("live") }),
      () => "Looked at the data",
      async ({ sql, target }) => {
        const request = { op: "sql", sql } as const;
        const { rows } = settle(await workspace.runData(actor, builds ? target : "live", request)) as {
          rows: Record<string, Value>[];
        };
        const text = JSON.stringify(rows.slice(0, 200));
        const shown = text.length > 24_000 ? `${text.slice(0, 24_000)}… (cut off, ask for less)` : text;
        return `${rowCount(rows.length)}${rows.length > 200 ? ", the first 200 shown" : ""}: ${shown}`;
      },
    ),
    add_rows: define(
      "Add real rows to a live table. Values are keyed by field id. Link fields take the id of the linked row.",
      z.object({ table: z.string(), rows: z.array(rowValues).min(1).max(200) }),
      ({ table, rows }) => `Adding ${rowCount(rows.length)} to ${tableName(table)}`,
      ({ table, rows }) => propose({ do: "rows.add", table, rows }),
    ),
    update_rows: define(
      "Change real rows in a live table. Give only the fields that change.",
      z.object({
        table: z.string(),
        rows: z
          .array(z.object({ id: z.string(), values: rowValues }))
          .min(1)
          .max(200),
      }),
      ({ table, rows }) => `Changing ${rowCount(rows.length)} in ${tableName(table)}`,
      ({ table, rows }) => propose({ do: "rows.update", table, rows }),
    ),
    remove_rows: define(
      "Delete real rows from a live table for good.",
      z.object({ table: z.string(), ids: z.array(z.string()).min(1).max(200) }),
      ({ table, ids }) => `Deleting ${rowCount(ids.length)} from ${tableName(table)}`,
      ({ table, ids }) => propose({ do: "rows.remove", table, ids }),
    ),
    read_website: define(
      "Read a public web page as text. Addresses the person did not mention in this chat wait for approval.",
      z.object({ url: z.string() }),
      ({ url }) => `Read ${url.replace(/^https?:\/\//, "").replace(/\/$/, "")}`,
      // An address can carry data out, so only sites the person named are opened without asking.
      async ({ url }) => (context.mentioned(url) ? readWebsite(url) : propose({ do: "website", url })),
    ),
  };

  const admin: Toolbox = {
    save_routine: define(
      "Set up work that an agent does on a schedule, such as a Monday summary. cron has five fields and is read in the business's timezone. Give an id to change an existing routine.",
      z.object({
        id: z.string().optional(),
        name: z.string(),
        agentId: z.string().default("assistant"),
        prompt: z.string().describe("What to do each time, complete in itself."),
        cron: z.string(),
        enabled: z.boolean().default(true),
      }),
      ({ name }) => `Set up the routine ${name}`,
      (routine) => propose({ do: "routine", routine }),
    ),
    save_agent: define(
      "Create a specialised agent with its own instructions, for work that comes up again and again. Give an id to change an existing agent.",
      z.object({
        id: z.string().optional(),
        name: z.string(),
        instructions: z.string(),
        icon: z.string().default("bot").describe("A lucide icon name"),
        canBuild: z.boolean().default(false),
        connections: z.array(z.string()).default([]),
      }),
      ({ name }) => `Set up the agent ${name}`,
      (agent) => propose({ do: "agent", agent }),
    ),
  };

  const canAdminister = actor.role !== "member" && actor.userId !== "routine";
  return {
    ...(builds ? buildingTools(workspace, tableName, screenName) : {}),
    ...working,
    ...(canAdminister ? admin : {}),
    ...connectionTools(workspace, context.agent, propose),
  };
}

function buildingTools(
  workspace: Workspace,
  tableName: (id: string) => string,
  screenName: (id: string) => string,
): Toolbox {
  const saveScreen = async (screen: z.infer<typeof screenSchema>): Promise<string> => {
    const compiled = compileScreen(screen.source);
    await workspace.changeDraft((draft) => {
      const index = draft.screens.findIndex((s) => s.id === screen.id);
      const screens = [...draft.screens];
      screens.splice(index === -1 ? screens.length : index, index === -1 ? 0 : 1, { ...screen, compiled });
      return { ...draft, screens };
    });
    const reports = await workspace.checkScreens([screen.id]);
    const report = reports?.find((r) => r.screen === screen.id);
    if (!report) return "Saved. It compiles, but no browser was open to try it.";
    if (!report.ok) return `Saved, but it fails when it runs. Fix this: ${report.error ?? "unknown error"}`;
    return `Saved and it works. It shows:\n${report.text || "(nothing visible)"}`;
  };

  return {
    set_app: define(
      "Set the business's name, a one-sentence description, colour (hex), currency, locale or timezone.",
      appSchema.partial(),
      ({ name }) => (name ? `Named the app ${name}` : "Updated the business details"),
      async (app) => {
        await workspace.changeDraft((draft) => ({ ...draft, app: { ...draft.app, ...app } }));
        return "Saved.";
      },
    ),
    save_tables: define(
      "Create tables or add and change their fields in the draft. Ids are snake_case and never change. Fields you leave out stay as they are. A link field needs `table`, a choice field needs `options`.",
      z.object({
        tables: z
          .array(tableSchema.extend({ fields: z.array(fieldSchema).max(80) }))
          .min(1)
          .max(20),
      }),
      ({ tables }) => `Set up ${tables.map((t) => t.name).join(", ")}`,
      async ({ tables }) => {
        const draft = await workspace.changeDraft((current) => ({
          ...current,
          tables: mergeTables(current.tables, tables),
        }));
        return `Saved. Tables now: ${draft.tables
          .filter((t) => !t.hidden)
          .map((t) => t.id)
          .join(", ")}`;
      },
    ),
    remove: define(
      "Remove a screen, a table or a field from the draft. Nothing is lost: old versions can bring it back.",
      z.object({
        kind: z.enum(["screen", "table", "field"]),
        id: z.string(),
        table: z.string().optional().describe("The field's table"),
      }),
      ({ kind, id, table }) =>
        `Removed ${kind === "screen" ? screenName(id) : kind === "table" ? tableName(id) : `${id.replaceAll("_", " ")} from ${tableName(table ?? "")}`}`,
      async ({ kind, id, table }) => {
        await workspace.changeDraft((draft) => {
          if (kind === "screen") return { ...draft, screens: draft.screens.filter((s) => s.id !== id) };
          const owner = kind === "table" ? id : table;
          if (!draft.tables.some((t) => t.id === owner)) throw new Problem(`There is no table "${owner}".`);
          return {
            ...draft,
            tables: draft.tables.map((t) => {
              if (t.id !== owner) return t;
              if (kind === "table") return { ...t, hidden: true };
              return {
                ...t,
                fields: t.fields.map((f) => (f.id === id ? { ...f, hidden: true, required: false } : f)),
              };
            }),
          };
        });
        return "Removed.";
      },
    ),
    add_example_rows: define(
      "Fill draft tables with believable example rows. They never reach the live app. Give rows an id when other rows link to them, and put the linked table first.",
      z.object({
        tables: z
          .array(z.object({ table: z.string(), rows: z.array(rowValues).min(1).max(60) }))
          .min(1)
          .max(12),
      }),
      ({ tables }) => `Added examples to ${tables.map((t) => tableName(t.table)).join(", ")}`,
      async ({ tables }) => {
        await workspace.openDraft();
        const carried = workspace.store.carried.get();
        for (const { table, rows } of tables) {
          if (carried[table])
            throw new Problem(`${table} holds the business's real rows. Do not mix examples into it.`);
          settle(await workspace.data("draft").addMany(table, rows));
        }
        workspace.rowsChanged(
          "draft",
          tables.map((t) => t.table),
        );
        return "Added.";
      },
    ),
    reshape_rows: define(
      `Reshape imported draft rows with one SQLite INSERT, UPDATE or DELETE. New rows need id, created_at and updated_at. Example for moving customers out of a jobs sheet:
INSERT INTO customers (id, created_at, updated_at, name, phone) SELECT lower(hex(randomblob(6))), datetime('now'), datetime('now'), customer, max(phone) FROM jobs WHERE customer IS NOT NULL GROUP BY customer
then UPDATE jobs SET customer_link = (SELECT id FROM customers WHERE name = jobs.customer)`,
      z.object({
        sql: z.string(),
        fills: z.array(z.string()).describe("Ids of new tables this puts real rows into").default([]),
      }),
      () => "Sorted the imported rows",
      async ({ sql, fills }) => {
        await workspace.openDraft();
        const written = settle(await workspace.data("draft").reshape(sql));
        await workspace.carry(fills);
        workspace.rowsChanged(
          "draft",
          workspace.store.draft.get().tables.map((t) => t.id),
        );
        return `Done, ${rowCount(written)} written.`;
      },
    ),
    read_screen: define(
      "Read the source of a draft screen.",
      z.object({ id: z.string() }),
      ({ id }) => `Looked at ${screenName(id)}`,
      async ({ id }) => {
        const screen = workspace.store.draft.get().screens.find((s) => s.id === id);
        if (!screen) throw new Problem(`There is no screen "${id}".`);
        return screen.source;
      },
    ),
    write_screen: define(
      "Create a screen in the draft, or replace one completely. It is compiled and tried out right away, and the answer says what it shows or what is wrong.",
      screenSchema.extend({
        icon: z
          .string()
          .max(40)
          .describe("A lucide icon that fits this screen, different from the other screens"),
      }),
      ({ name }) => `Built ${name}`,
      saveScreen,
    ),
    edit_screen: define(
      "Change parts of a draft screen. Each `find` must occur exactly once in the source.",
      z.object({
        id: z.string(),
        edits: z
          .array(z.object({ find: z.string().min(1), replace: z.string() }))
          .min(1)
          .max(30),
      }),
      ({ id }) => `Changed ${screenName(id)}`,
      async ({ id, edits }) => {
        const screen = workspace.store.draft.get().screens.find((s) => s.id === id);
        if (!screen) throw new Problem(`There is no screen "${id}".`);
        let source = screen.source;
        for (const { find, replace } of edits) {
          const times = source.split(find).length - 1;
          if (times !== 1)
            throw new Problem(`This text occurs ${times} times, it must occur once: ${find.slice(0, 200)}`);
          source = source.replace(find, () => replace);
        }
        return saveScreen({ ...screen, source });
      },
    ),
    order_screens: define(
      "Set the order of screens in the navigation. List every screen id.",
      z.object({ ids: z.array(z.string()) }),
      () => "Arranged the navigation",
      async ({ ids }) => {
        await workspace.changeDraft((draft) => ({
          ...draft,
          screens: [...draft.screens].sort(
            (a, b) => (ids.indexOf(a.id) + 1 || 999) - (ids.indexOf(b.id) + 1 || 999),
          ),
        }));
        return "Done.";
      },
    ),
  };
}

function connectionTools(
  workspace: Workspace,
  agent: Agent,
  propose: (action: Action) => Promise<string>,
): Toolbox {
  const allowed = workspace.store
    .all("connection")
    .filter((c) => agent.builtin || agent.connections.includes(c.id));
  const tools: Toolbox = {};
  const apis = allowed.filter((c) => c.kind === "http");
  if (apis.length) {
    tools.call_api = define(
      `Send a request to one of the connected APIs. The key is added for you. Connections:\n${apis.map((c) => `${c.id}: ${c.name}, ${c.url}`).join("\n")}`,
      z.object({
        connection: z.enum(apis.map((c) => c.id) as [string, ...string[]]),
        method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
        path: z.string().describe("Relative to the connection's address"),
        query: z.record(z.string(), z.string()).optional(),
        body: z.unknown().optional(),
      }),
      ({ connection, method }) =>
        `${method === "GET" ? "Read from" : "Sent a request to"} ${apis.find((c) => c.id === connection)?.name}`,
      (request) => propose({ do: "http", ...request }),
    );
  }
  for (const connection of allowed.filter((c) => c.kind === "mcp")) {
    for (const remote of workspace.mcp.listTools().filter((t) => t.serverId === connection.id)) {
      const readOnly = remote.annotations?.readOnlyHint === true;
      tools[`${connection.id}_${remote.name}`.replace(/[^\w-]/g, "_").slice(0, 64)] = {
        tool: tool({
          description: `${connection.name}: ${remote.description ?? remote.name}`.slice(0, 1500),
          inputSchema: jsonSchema<Record<string, unknown>>(
            remote.inputSchema as Parameters<typeof jsonSchema>[0],
          ),
          execute: (args) =>
            propose({ do: "mcp", connection: connection.id, tool: remote.name, args, readOnly }),
        }) as Tool,
        label: () => `Used ${remote.name.replaceAll(/[_-]+/g, " ")} in ${connection.name}`,
      };
    }
  }
  return tools;
}
