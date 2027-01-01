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
import { publicUrl, readWebsite } from "./agent/website.ts";
import { Problem, settle } from "./errors.ts";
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
  | { do: "website"; url: string }
  | { do: "agent"; agent: Omit<Agent, "id" | "builtin"> & { id?: string } }
  | {
      do: "routine";
      routine: Pick<Routine, "name" | "agentId" | "prompt" | "cron" | "enabled"> & { id?: string };
    };

export type Outline = { rule: Pick<Rule, "id" | "label">; title: string; preview: Approval["preview"] };

const PREVIEW_ROWS = 20;
const SHOWN = 8000;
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
    case "website":
      return {
        rule: { id: "websites", label: "Open any website" },
        title: "Open a website nobody mentioned in this chat",
        preview: [{ label: "Address", value: publicUrl(action.url).href }],
      };
    case "agent": {
      const facts = (agent: Omit<Agent, "id" | "builtin">) => ({
        Name: agent.name,
        Instructions: agent.instructions,
        "May change the app": agent.canBuild ? "yes" : "no",
        "May use":
          agent.connections.map((id) => workspace.connection(id).name).join(", ") || "no connections",
      });
      const before = action.agent.id ? workspace.store.get("agent", action.agent.id) : null;
      return {
        rule: { id: "agents", label: "Create and change agents" },
        title: `${before ? "Change" : "Create"} the agent ${before?.name ?? action.agent.name}`,
        preview: differences(before && facts(before), facts(action.agent)),
      };
    }
    case "routine": {
      const facts = (routine: Pick<Routine, "name" | "agentId" | "prompt" | "cron" | "enabled">) => ({
        Name: routine.name,
        "What it does": routine.prompt,
        When: workspace.describeSchedule(routine.cron),
        Agent: workspace.store.get("agent", routine.agentId)?.name ?? "unknown",
        Runs: routine.enabled ? "on schedule" : "paused",
      });
      const before = action.routine.id ? workspace.store.get("routine", action.routine.id) : null;
      return {
        rule: { id: "routines", label: "Create and change routines" },
        title: `${before ? "Change" : "Set up"} the routine ${before?.name ?? action.routine.name}`,
        preview: differences(before && facts(before), facts(action.routine)),
      };
    }
  }
}

/** All facts for something new, old and new values for a change. */
function differences(
  before: Record<string, string> | null,
  after: Record<string, string>,
): Approval["preview"] {
  return Object.entries(after)
    .filter(([label, value]) => before?.[label] !== value)
    .map(([label, value]) => ({
      label,
      value: before ? `${show(before[label])} → ${show(value)}` : show(value),
    }));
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
    case "website":
      return readWebsite(action.url);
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
  // Nobody can allow what they cannot see, so a text too long to show is refused instead of shortened.
  if (text.length > SHOWN)
    throw new Problem(`This is too long to show for approval. Keep each text under ${SHOWN} characters.`);
  return text;
}
