import type {
  Actor,
  Agent,
  Approval,
  DataResults,
  Routine,
  Row,
  Rule,
  Table,
  Value,
} from "../shared/types.ts";
import { settle } from "./errors.ts";
import type { Workspace } from "./workspace.ts";

/** Something the assistant wants to do outside the draft. It runs after a person, or a saved rule, allows it. */
export type Action =
  | { do: "rows.add"; table: string; rows: Record<string, Value>[] }
  | { do: "rows.update"; table: string; rows: { id: string; values: Record<string, Value> }[] }
  | { do: "rows.remove"; table: string; ids: string[] }
  | {
      do: "http";
      connection: string;
      method: string;
      path: string;
      query?: Record<string, string>;
      body?: unknown;
    }
  | { do: "mcp"; connection: string; tool: string; args: Record<string, unknown>; readOnly: boolean }
  | { do: "agent"; agent: Omit<Agent, "id" | "builtin"> & { id?: string } }
  | {
      do: "routine";
      routine: Pick<Routine, "name" | "agentId" | "prompt" | "cron" | "enabled"> & { id?: string };
    };

export type Outline = { rule: Pick<Rule, "id" | "label">; title: string; preview: Approval["preview"] };

const PREVIEW_ROWS = 20;
const count = (n: number, table: Table) => `${n} ${(n === 1 ? table.singular : table.name).toLowerCase()}`;

/** Says in plain words what an action will do, and checks that it can be done at all. */
export async function outline(workspace: Workspace, action: Action, actor: Actor): Promise<Outline> {
  switch (action.do) {
    case "rows.add":
    case "rows.update":
    case "rows.remove": {
      settle(await workspace.data("live").write(actor, action, false));
      const table = workspace.liveTable(action.table);
      return rowsDescription(workspace, action, table, actor);
    }
    case "http": {
      const { name } = workspace.connection(action.connection);
      const reads = action.method === "GET";
      const query = new URLSearchParams(action.query).toString();
      return {
        rule: {
          id: `${reads ? "read" : "write"}:${action.connection}`,
          label: reads ? `Read from ${name}` : `Send changes to ${name}`,
        },
        title: reads ? `Read from ${name}` : `Send a request to ${name}`,
        preview: [
          { label: "Request", value: `${action.method} ${action.path}${query ? `?${query}` : ""}` },
          ...(action.body === undefined ? [] : [{ label: "Content", value: show(action.body) }]),
        ],
      };
    }
    case "mcp": {
      const { name } = workspace.connection(action.connection);
      return {
        rule: {
          id: `${action.readOnly ? "read" : "write"}:${action.connection}`,
          label: action.readOnly ? `Read from ${name}` : `Make changes in ${name}`,
        },
        title: `Use ${action.tool.replaceAll(/[_-]+/g, " ")} in ${name}`,
        preview: Object.entries(action.args).map(([label, value]) => ({ label, value: show(value) })),
      };
    }
    case "agent":
      return {
        rule: { id: "agents", label: "Create and change agents" },
        title: `${action.agent.id ? "Change" : "Create"} the agent ${action.agent.name}`,
        preview: [{ label: "Instructions", value: action.agent.instructions }],
      };
    case "routine":
      return {
        rule: { id: "routines", label: "Create and change routines" },
        title: `${action.routine.id ? "Change" : "Set up"} the routine ${action.routine.name}`,
        preview: [
          { label: "What it does", value: action.routine.prompt },
          { label: "When", value: workspace.describeSchedule(action.routine.cron) },
        ],
      };
  }
}

async function rowsDescription(
  workspace: Workspace,
  action: Extract<Action, { do: `rows.${string}` }>,
  table: Table,
  actor: Actor,
): Promise<Outline> {
  const titleField = table.fields.find((f) => !f.hidden && f.type === "text") ?? table.fields[0];
  const title = (row: Record<string, Value> | undefined, fallback: string) =>
    String((titleField && row?.[titleField.id]) || fallback);
  const fieldName = (id: string) => table.fields.find((f) => f.id === id)?.name ?? id;
  const existing = async (ids: string[]) => {
    const found = settle(
      await workspace.data("live").run(actor, {
        op: "list",
        table: table.id,
        where: [{ field: "id", op: "in", value: ids.slice(0, PREVIEW_ROWS) }],
      }),
    ) as DataResults["list"];
    return new Map<string, Row>(found.rows.map((row) => [row.id, row]));
  };
  const more = (total: number) =>
    total > PREVIEW_ROWS ? [{ label: "And more", value: `${total - PREVIEW_ROWS} further rows` }] : [];

  if (action.do === "rows.add") {
    return {
      rule: { id: `rows.add:${table.id}`, label: `Add rows to ${table.name}` },
      title: `Add ${count(action.rows.length, table)}`,
      preview: [
        ...action.rows.slice(0, PREVIEW_ROWS).map((row, index) => ({
          label: title(row, `Row ${index + 1}`),
          value: Object.entries(row)
            .filter(([id]) => id !== titleField?.id)
            .map(([id, value]) => `${fieldName(id)}: ${show(value)}`)
            .join("\n"),
        })),
        ...more(action.rows.length),
      ],
    };
  }
  if (action.do === "rows.update") {
    const before = await existing(action.rows.map((r) => r.id));
    return {
      rule: { id: `rows.update:${table.id}`, label: `Change rows in ${table.name}` },
      title: `Change ${count(action.rows.length, table)}`,
      preview: [
        ...action.rows.slice(0, PREVIEW_ROWS).map(({ id, values }) => ({
          label: title(before.get(id), id),
          value: Object.entries(values)
            .map(([field, value]) => `${fieldName(field)}: ${show(before.get(id)?.[field])} → ${show(value)}`)
            .join("\n"),
        })),
        ...more(action.rows.length),
      ],
    };
  }
  const before = await existing(action.ids);
  return {
    rule: { id: `rows.remove:${table.id}`, label: `Delete rows from ${table.name}` },
    title: `Delete ${count(action.ids.length, table)}`,
    preview: [
      ...action.ids
        .slice(0, PREVIEW_ROWS)
        .map((id) => ({ label: title(before.get(id), id), value: "Will be deleted" })),
      ...more(action.ids.length),
    ],
  };
}

/** Does it. Returns what the assistant should know about the result. */
export async function perform(workspace: Workspace, action: Action, actor: Actor): Promise<string> {
  switch (action.do) {
    case "rows.add":
    case "rows.update":
    case "rows.remove": {
      const ids = settle(await workspace.data("live").write(actor, action, true));
      workspace.rowsChanged("live", [action.table]);
      return `Done. Row ids: ${ids.slice(0, 50).join(", ")}`;
    }
    case "http":
      return workspace.callHttp(action);
    case "mcp":
      return workspace.callMcp(action);
    case "agent":
      return `Saved. Agent id: ${workspace.saveAgent(action.agent).id}`;
    case "routine": {
      const routine = await workspace.saveRoutine(action.routine);
      return `Saved. Next run: ${routine.nextRunAt ? new Date(routine.nextRunAt).toISOString() : "paused"}`;
    }
  }
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "empty";
  const text =
    typeof value === "string"
      ? value
      : typeof value === "object"
        ? JSON.stringify(value, null, 2)
        : String(value);
  return text.length > 2000 ? `${text.slice(0, 2000)}…` : text;
}
