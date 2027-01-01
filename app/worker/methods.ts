import { z } from "zod";
import type { Method, Methods } from "../shared/types.ts";
import { appSchema } from "./blueprint.ts";

const id = z.string().min(1).max(80);
const none = z.object({});
const url = z
  .string()
  .max(500)
  .refine((text) => {
    try {
      return new URL(text).protocol === "https:";
    } catch {
      return false;
    }
  }, "Use an address that starts with https://");
const png = z
  .string()
  .max(200_000)
  .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/);
const value = z.union([z.string().max(20_000), z.number(), z.boolean(), z.null()]);
const upload = z.object({
  name: z.string().min(1).max(120),
  columns: z.array(z.string().max(200)).min(1).max(80),
  rows: z.array(z.array(value)).max(20_000, "A spreadsheet can have at most 20,000 rows."),
});

/** What each method accepts. Everything from a browser goes through here first. */
export const schemas: { [M in Method]: z.ZodType<Methods[M]["args"]> } = {
  "threads.create": z.object({ agentId: id.optional() }),
  "threads.messages": z.object({ threadId: id }),
  "threads.rename": z.object({ threadId: id, title: z.string().trim().min(1).max(120) }),
  "threads.remove": z.object({ threadId: id }),
  "chat.send": z.object({
    threadId: id,
    text: z.string().trim().min(1, "Write a message first.").max(20_000),
    uploads: z.array(upload).max(5).optional(),
  }),
  "chat.stop": z.object({ threadId: id }),
  "approvals.decide": z.object({ id, decision: z.enum(["once", "always", "decline"]) }),
  "rules.remove": z.object({ id }),
  "draft.apply": z.object({ note: z.string().trim().max(200).optional() }),
  "draft.discard": none,
  "draft.app": appSchema.partial(),
  "draft.screen": z.object({
    id,
    name: z.string().trim().min(1).max(40).optional(),
    icon: z.string().max(40).optional(),
    access: z.enum(["everyone", "admins", "public"]).optional(),
    position: z.number().int().min(0).optional(),
    remove: z.boolean().optional(),
  }),
  "draft.table": z.object({
    id,
    access: z.enum(["everyone", "admins"]).optional(),
    public: z.enum(["none", "add", "read"]).optional(),
  }),
  "versions.restore": z.object({ id }),
  "agents.save": z.object({
    id: id.optional(),
    name: z.string().trim().min(1).max(40),
    instructions: z.string().trim().max(8000),
    icon: z.string().max(40),
    canBuild: z.boolean(),
    connections: z.array(id).max(40),
  }),
  "agents.remove": z.object({ id }),
  "routines.save": z.object({
    id: id.optional(),
    name: z.string().trim().min(1).max(60),
    agentId: id,
    prompt: z.string().trim().min(1).max(8000),
    cron: z.string().trim().max(100),
    enabled: z.boolean(),
  }),
  "routines.remove": z.object({ id }),
  "routines.run": z.object({ id }),
  "connections.save": z.object({
    id: id.optional(),
    name: z.string().trim().min(1).max(40),
    kind: z.enum(["mcp", "http"]),
    url,
    header: z
      .string()
      .regex(/^[A-Za-z0-9-]{1,60}$/, "A header name has only letters, digits and dashes.")
      .optional(),
    key: z.string().max(4000).optional(),
  }),
  "connections.remove": z.object({ id }),
  "model.save": z.object({
    provider: z.enum(["cloudflare", "anthropic", "openai-compatible"]),
    model: z.string().trim().min(1).max(200),
    baseUrl: url.optional(),
    key: z.string().max(4000).optional(),
  }),
  "members.list": none,
  "members.invite": z.object({ role: z.enum(["admin", "member"]) }),
  "members.role": z.object({ userId: id, role: z.enum(["admin", "member"]) }),
  "members.remove": z.object({ userId: id }),
  "members.reset": z.object({ userId: id }),
  "activity.list": z.object({ before: z.number().optional() }),
  "app.export": none,
  "app.import": z.object({ blueprint: z.any() }),
  "data.export": z.object({ table: id }),
  "icon.save": z.object({ png192: png, png512: png }),
  "workspace.remove": z.object({ confirmName: z.string() }),
};

const filter = z.object({
  field: z.string(),
  op: z.enum(["=", "!=", ">", ">=", "<", "<=", "contains", "in", "empty", "not_empty"]),
  value: z.union([value, z.array(value).max(200)]).optional(),
});
const values = z.record(z.string(), value);

export const dataSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("list"),
    table: id,
    where: z.array(filter).max(20).optional(),
    search: z.string().max(200).optional(),
    order: z
      .array(z.object({ field: z.string(), direction: z.enum(["asc", "desc"]) }))
      .max(5)
      .optional(),
    limit: z.number().optional(),
    offset: z.number().optional(),
  }),
  z.object({ op: z.literal("get"), table: id, id }),
  z.object({ op: z.literal("add"), table: id, values }),
  z.object({ op: z.literal("update"), table: id, id, values }),
  z.object({ op: z.literal("remove"), table: id, id }),
  z.object({
    op: z.literal("sql"),
    sql: z.string().min(1).max(20_000),
    params: z.array(value).max(90).optional(),
  }),
]);
