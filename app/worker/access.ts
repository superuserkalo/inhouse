import type { Actor, Blueprint, DataRequest, Method, Table } from "../shared/types.ts";
import { Problem } from "./errors.ts";

export const canBuild = (actor: Actor) =>
  actor.role === "owner" || actor.role === "admin" || actor.role === "guest";

export const canSeeTable = (actor: Actor, table: Table) => {
  if (canBuild(actor)) return true;
  if (table.hidden) return false;
  if (actor.role === "public") return table.public !== "none";
  return table.access === "everyone";
};

/** Removed fields keep their values for old versions, but only people who can restore them may see them. */
export const visibleTable = (actor: Actor, table: Table): Table =>
  canBuild(actor) ? table : { ...table, fields: table.fields.filter((field) => !field.hidden) };

/** The live app as this person may see it. */
export function visibleBlueprint(actor: Actor, blueprint: Blueprint): Blueprint {
  const tables = blueprint.tables.filter((table) => !table.hidden);
  if (canBuild(actor)) return { ...blueprint, tables };
  return {
    app: blueprint.app,
    tables: tables.filter((table) => canSeeTable(actor, table)).map((table) => visibleTable(actor, table)),
    screens: blueprint.screens
      .filter((s) => (actor.role === "public" ? s.access === "public" : s.access !== "admins"))
      .map((s) => ({ ...s, source: "" })),
  };
}

/** Throws unless this person may run this request. Runs next to the data, for every request. */
export function checkData(actor: Actor, tables: Table[], request: DataRequest): void {
  if (canBuild(actor)) return;

  if (request.op === "sql") {
    // `Data` hides what this person may not see from the query itself.
    if (actor.role === "public") throw new Problem("Reports are not available on public screens.", 403);
    return;
  }

  const table = tables.find((t) => t.id === request.table);
  if (!table || !canSeeTable(actor, table)) throw new Problem("You do not have access to this.", 403);
  if (actor.role !== "public") return;
  const allowed =
    table.public === "add" ? request.op === "add" : request.op === "list" || request.op === "get";
  if (!allowed) throw new Problem("Visitors cannot do this.", 403);
}

const MEMBER_METHODS = new Set<Method>([
  "threads.create",
  "threads.messages",
  "threads.rename",
  "threads.remove",
  "chat.send",
  "chat.stop",
  "approvals.decide",
]);

const GUEST_BLOCKED = new Set<Method>([
  "agents.save",
  "routines.save",
  "routines.run",
  "connections.save",
  "connections.remove",
  "model.save",
  "members.invite",
  "members.role",
  "members.remove",
  "members.reset",
  "workspace.remove",
]);

export function checkMethod(actor: Actor, method: Method): void {
  if (actor.role === "guest" && GUEST_BLOCKED.has(method))
    throw new Problem("This is switched off in the demo. Deploy your own copy to use it.", 403);
  if (canBuild(actor)) {
    if (method === "workspace.remove" && actor.role !== "owner")
      throw new Problem("Only the owner can delete the business.", 403);
    return;
  }
  if (actor.role !== "member" || !MEMBER_METHODS.has(method))
    throw new Problem("Ask an admin to do this.", 403);
}
