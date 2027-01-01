/**
 * The contract between the worker, the interface and the screen runtime.
 * Everything that crosses a boundary is typed here and nowhere else.
 */

export type Role = "owner" | "admin" | "member" | "guest";

/** Who a request acts as inside a workspace. `public` is a visitor of a public screen. */
export interface Actor {
  userId: string;
  name: string;
  role: Role | "public";
}

/* ------------------------------------------------------------------ App */

export type FieldType =
  | "text"
  | "longtext"
  | "number"
  | "money"
  | "date"
  | "datetime"
  | "checkbox"
  | "choice"
  | "link"
  | "email"
  | "phone"
  | "url";

export interface Field {
  /** snake_case column name. Never changes after creation. */
  id: string;
  name: string;
  type: FieldType;
  /** For `choice`: the allowed values, in order. */
  options?: string[];
  /** For `link`: the id of the table it points at. The value is that row's id. */
  table?: string;
  required?: boolean;
  /** Removed fields are hidden, never dropped, so old versions can be restored. */
  hidden?: boolean;
}

export interface Table {
  /** snake_case table name. Never changes after creation. */
  id: string;
  name: string;
  /** What one row is called, for example "Job". */
  singular: string;
  fields: Field[];
  access: "everyone" | "admins";
  /** What visitors of public screens may do with this table. */
  public: "none" | "add" | "read";
  hidden?: boolean;
}

export interface Screen {
  /** kebab-case, used in the URL. */
  id: string;
  name: string;
  /** A lucide icon name in kebab-case, for example "calendar-days". */
  icon: string;
  access: "everyone" | "admins" | "public";
  /** TSX written by the assistant. */
  source: string;
  /** CommonJS compiled from `source`. Runs only inside the sandboxed frame. */
  compiled: string;
}

export interface AppInfo {
  name: string;
  /** One sentence about the business. */
  about: string;
  /** Hex colour the whole app is tinted with. */
  color: string;
  /** ISO 4217 code. */
  currency: string;
  /** BCP 47 tag. */
  locale: string;
  timezone: string;
}

/** Everything that makes up one business's app, except its data. */
export interface Blueprint {
  app: AppInfo;
  tables: Table[];
  /** In navigation order. */
  screens: Screen[];
}

export interface Version {
  id: string;
  number: number;
  note: string;
  by: string;
  createdAt: number;
}

/** One line in "what changes when I apply this". */
export interface Change {
  kind: "added" | "changed" | "removed";
  what: "app" | "table" | "field" | "screen" | "rows";
  label: string;
  /** Set when applying exposes something to people outside the team. */
  warning?: string;
}

/* ----------------------------------------------------------------- Data */

export type Target = "draft" | "live";
export type Value = string | number | boolean | null;
export type Row = { id: string; created_at: string; updated_at: string } & Record<string, Value>;

export type FilterOp = "=" | "!=" | ">" | ">=" | "<" | "<=" | "contains" | "in" | "empty" | "not_empty";

export interface Filter {
  field: string;
  op: FilterOp;
  value?: Value | Value[];
}

export interface ListQuery {
  where?: Filter[];
  /** Matches any text field. */
  search?: string;
  order?: { field: string; direction: "asc" | "desc" }[];
  /** Default 200, at most 1000. */
  limit?: number;
  offset?: number;
}

export type DataRequest =
  | ({ op: "list"; table: string } & ListQuery)
  | { op: "get"; table: string; id: string }
  | { op: "add"; table: string; values: Record<string, Value> }
  | { op: "update"; table: string; id: string; values: Record<string, Value> }
  | { op: "remove"; table: string; id: string }
  | { op: "sql"; sql: string; params?: Value[] };

export interface DataResults {
  list: { rows: Row[]; total: number };
  get: Row | null;
  add: Row;
  update: Row;
  remove: { removed: boolean };
  sql: { rows: Record<string, Value>[] };
}

/* ----------------------------------------------------------------- Chat */

export interface Agent {
  id: string;
  name: string;
  /** What this agent is for and how it should behave, in plain words. */
  instructions: string;
  icon: string;
  /** Only admins' agents may change the app; the rest only work with data. */
  canBuild: boolean;
  /** Connections this agent may use. */
  connections: string[];
  /** The assistant every workspace starts with. It cannot be removed. */
  builtin: boolean;
}

export interface Thread {
  id: string;
  title: string;
  agentId: string;
  createdBy: string;
  /** Set when a routine started this thread. */
  routineId?: string;
  status: "idle" | "running" | "waiting";
  updatedAt: number;
}

export type Part =
  | { type: "text"; text: string }
  | {
      type: "step";
      id: string;
      /** Plain words, for example "Built the Jobs screen". */
      label: string;
      detail?: string;
      status: "running" | "done" | "failed";
    }
  | { type: "approval"; approvalId: string };

export interface Message {
  id: string;
  threadId: string;
  role: "user" | "assistant";
  parts: Part[];
  by?: string;
  status: "running" | "done" | "stopped" | "failed";
  error?: string;
  createdAt: number;
}

export interface Approval {
  id: string;
  threadId: string;
  /** The rule this falls under, for example "rows.update" or "connection.write:stripe". */
  rule: string;
  /** What will happen, for example "Update 3 rows in Jobs". */
  title: string;
  /** Exactly what will be sent or written, shown before deciding. */
  preview: { label: string; value: string }[];
  status: "waiting" | "approved" | "declined" | "failed";
  result?: string;
  decidedBy?: string;
  createdAt: number;
}

/** A saved "always allow". */
export interface Rule {
  id: string;
  label: string;
  by: string;
  createdAt: number;
}

export interface Routine {
  id: string;
  name: string;
  agentId: string;
  /** What to do each time, in plain words. */
  prompt: string;
  /** Five-field cron, read in the workspace's timezone. */
  cron: string;
  enabled: boolean;
  nextRunAt: number | null;
  lastRunAt: number | null;
  lastThreadId?: string;
}

export type Connection = {
  id: string;
  name: string;
  /** `mcp`: a remote MCP server. `http`: any API with a base URL. */
  kind: "mcp" | "http";
  url: string;
  status: "ready" | "needs-sign-in" | "connecting" | "failed";
  error?: string;
  /** For MCP servers that use OAuth: open this to sign in. */
  signInUrl?: string;
  /** Name of the header the saved key goes into. The key itself is never returned. */
  header?: string;
  hasKey: boolean;
  tools?: string[];
};

export interface ModelSettings {
  provider: "cloudflare" | "anthropic" | "openai-compatible";
  model: string;
  baseUrl?: string;
  hasKey: boolean;
}

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: Role;
  joinedAt: number;
}

export interface Activity {
  id: string;
  at: number;
  by: string;
  text: string;
  threadId?: string;
}

/* ------------------------------------------------------------ Workspace */

/**
 * Everything the interface shows, pushed whole over the socket whenever it changes.
 * Members receive only what they may see: no draft, no admin-only tables or screens,
 * no connections, routines, rules or model settings.
 */
export interface Snapshot {
  id: string;
  /** Used in public links. */
  slug: string;
  me: Actor;
  live: Blueprint;
  liveVersion: number;
  /** Null for people who cannot build. Equal to `live` when nothing is pending. */
  draft: Blueprint | null;
  changes: Change[];
  versions: Version[];
  threads: Thread[];
  agents: Agent[];
  approvals: Approval[];
  rules: Rule[];
  routines: Routine[];
  connections: Connection[];
  model: ModelSettings | null;
  /** False when the assistant cannot run, with the reason to show. */
  ai: { ready: true } | { ready: false; reason: string };
  publicPages: boolean;
}

export type ServerEvent =
  | { type: "snapshot"; snapshot: Snapshot }
  /** A new or finished message. Replaces any message with the same id. */
  | { type: "message"; message: Message }
  /** More text for the last text part of a running message. */
  | { type: "delta"; threadId: string; messageId: string; text: string }
  /** Rows changed. Screens showing these tables should load again. */
  | { type: "data"; target: Target; tables: string[] }
  /** Render these draft screens out of sight and answer with a `checked` event. */
  | { type: "check"; id: string; screens: string[] };

export interface ScreenReport {
  screen: string;
  ok: boolean;
  error?: string;
  /** Visible text of the rendered screen, shortened. */
  text?: string;
}

export type ClientEvent = { type: "checked"; id: string; reports: ScreenReport[] };

/* -------------------------------------------------------------- Methods */

export interface Upload {
  name: string;
  columns: string[];
  rows: Value[][];
}

/** `POST /api/w/:workspace/call` with `{ method, args }`. */
export interface Methods {
  "threads.create": { args: { agentId?: string }; result: Thread };
  "threads.messages": { args: { threadId: string }; result: Message[] };
  "threads.rename": { args: { threadId: string; title: string }; result: null };
  "threads.remove": { args: { threadId: string }; result: null };
  /** `uploads` become draft tables before the assistant reads the message. */
  "chat.send": { args: { threadId: string; text: string; uploads?: Upload[] }; result: Message };
  "chat.stop": { args: { threadId: string }; result: null };
  "approvals.decide": { args: { id: string; decision: "once" | "always" | "decline" }; result: null };
  "rules.remove": { args: { id: string }; result: null };
  "draft.apply": { args: { note?: string }; result: Version };
  "draft.discard": { args: Record<string, never>; result: null };
  /** Edits the draft directly, without the assistant. */
  "draft.app": { args: Partial<AppInfo>; result: null };
  "draft.screen": {
    args: {
      id: string;
      name?: string;
      icon?: string;
      access?: Screen["access"];
      position?: number;
      remove?: boolean;
    };
    result: null;
  };
  "draft.table": { args: { id: string; access?: Table["access"]; public?: Table["public"] }; result: null };
  /** Puts an old version into the draft. It still has to be applied. */
  "versions.restore": { args: { id: string }; result: null };
  "agents.save": { args: Omit<Agent, "id" | "builtin"> & { id?: string }; result: Agent };
  "agents.remove": { args: { id: string }; result: null };
  "routines.save": {
    args: Pick<Routine, "name" | "agentId" | "prompt" | "cron" | "enabled"> & { id?: string };
    result: Routine;
  };
  "routines.remove": { args: { id: string }; result: null };
  "routines.run": { args: { id: string }; result: Thread };
  "connections.save": {
    args: { id?: string; name: string; kind: Connection["kind"]; url: string; header?: string; key?: string };
    result: Connection;
  };
  "connections.remove": { args: { id: string }; result: null };
  "model.save": {
    args: { provider: ModelSettings["provider"]; model: string; baseUrl?: string; key?: string };
    result: null;
  };
  "members.list": { args: Record<string, never>; result: Member[] };
  /** Returns a link to send. Nothing is emailed. */
  "members.invite": { args: { role: "admin" | "member" }; result: { url: string } };
  "members.role": { args: { userId: string; role: "admin" | "member" }; result: null };
  "members.remove": { args: { userId: string }; result: null };
  "members.reset": { args: { userId: string }; result: { url: string } };
  "activity.list": { args: { before?: number }; result: Activity[] };
  /** The app without its data, to copy into another workspace. */
  "app.export": { args: Record<string, never>; result: Blueprint };
  "app.import": { args: { blueprint: Blueprint }; result: null };
  /** All rows of one live table as CSV. */
  "data.export": { args: { table: string }; result: { csv: string } };
  /** PNG data URLs for the installed app, drawn by the browser. */
  "icon.save": { args: { png192: string; png512: string }; result: null };
  "workspace.remove": { args: { confirmName: string }; result: null };
}

export type Method = keyof Methods;

/* -------------------------------------------------------------- Account */

export interface User {
  id: string;
  name: string;
  email: string;
  /** Guests come from "Try the demo" and disappear after a day. */
  guest: boolean;
}

export interface WorkspaceSummary {
  id: string;
  slug: string;
  name: string;
  color: string;
  role: Role;
}

/** `GET /api/me` */
export interface Me {
  user: User | null;
  workspaces: WorkspaceSummary[];
  /** `first`: nobody has signed up yet, the next account owns this installation. */
  signups: "first" | "open" | "invite";
  demo: boolean;
}

/**
 * Other endpoints. All answer JSON; errors are `{ error: string }` in words a person can act on.
 *
 * POST /api/signup        { name, email, password, invite? }   -> Me
 * POST /api/login         { email, password }                  -> Me
 * POST /api/logout                                             -> Me
 * POST /api/reset         { token, password }                  -> Me
 * POST /api/invite        { token }  (signed in)               -> Me
 * GET  /api/invite/:token                                      -> { workspace: string, role: Role }
 * POST /api/demo          starts a guest session with its own demo workspace -> Me
 * POST /api/workspaces    { name? }                            -> WorkspaceSummary
 * GET  /api/w/:id/socket  WebSocket: ServerEvent down, ClientEvent up. Sends a snapshot first.
 * POST /api/w/:id/call    { method, args }                     -> Methods[method]["result"]
 * POST /api/w/:id/data    { target, request: DataRequest }     -> DataResults[op]
 * GET  /api/p/:slug       public screens                       -> PublicApp
 * POST /api/p/:slug/data  { request: DataRequest }             -> DataResults[op]
 * GET  /a/:id/manifest.webmanifest, /a/:id/icon-192.png, /a/:id/icon-512.png
 */
export interface PublicApp {
  app: AppInfo;
  tables: Table[];
  screens: Screen[];
}

/* ---------------------------------------------------------------- Frame */

/**
 * Screens run in `<iframe sandbox="allow-scripts allow-forms allow-downloads" src="/frame/">`.
 * The frame has an opaque origin and no network. When it loads, the host posts `FrameInit`
 * to it with one MessagePort; everything after that goes through the port.
 */
export interface FrameInit {
  type: "inhouse:init";
  app: AppInfo;
  tables: Table[];
  screens: Pick<Screen, "id" | "name" | "icon">[];
  screen: { id: string; compiled: string };
  params: Record<string, string>;
  me: Pick<Actor, "name" | "role">;
  dark: boolean;
}

export type FrameToHost =
  | { type: "data"; id: number; request: DataRequest }
  | { type: "navigate"; screen: string; params: Record<string, string> }
  /** Put this text in the chat box. */
  | { type: "ask"; text: string }
  /** Someone clicked a phone number or an email address. Only `tel:` and `mailto:` links are ever opened. */
  | { type: "open"; href: string }
  /** Sent once the screen has rendered and its first data has settled. */
  | { type: "ready"; text: string }
  | { type: "error"; message: string };

export type HostToFrame =
  | { type: "result"; id: number; result: unknown }
  | { type: "failed"; id: number; error: string }
  | { type: "changed"; tables: string[] }
  | { type: "theme"; dark: boolean };
