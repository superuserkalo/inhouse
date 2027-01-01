import { Agent, type ConnectionContext, getAgentByName, type Connection as Socket } from "agents";
import { CronExpressionParser } from "cron-parser";
import type {
  Actor,
  Agent as AgentRecord,
  Blueprint,
  ClientEvent,
  Connection,
  DataRequest,
  DataResults,
  Message,
  Method,
  Methods,
  PublicApp,
  Routine,
  ScreenReport,
  ServerEvent,
  Snapshot,
  Table,
  Target,
  Thread,
  Upload,
  Version,
} from "../shared/types.ts";
import { canBuild, canSeeTable, checkMethod, visibleBlueprint } from "./access.ts";
import { type Action, type Outline, outline, perform } from "./actions.ts";
import { runTurn } from "./agent/run.ts";
import {
  compare,
  emptyBlueprint,
  firstIssue,
  mergeTables,
  readBlueprint,
  tableFromUpload,
  toCsv,
  withRemoved,
} from "./blueprint.ts";
import { decrypt, encrypt, shortId } from "./crypto.ts";
import type { Data } from "./data.ts";
import { attempt, message, type Outcome, Problem, settle } from "./errors.ts";
import { schemas } from "./methods.ts";
import { Store, type StoredConnection, type StoredModel } from "./store.ts";

const DRAFT_ROWS = 5000;
const DAY = 86_400_000;
const ASSISTANT = "assistant";
const ROUTINE = "routine";
const today = () => new Date().toISOString().slice(0, 10);

/** One business: its app, versions, chats, agents and routines. The rows themselves live in `Data`. */
export class Workspace extends Agent<Env> {
  static override options = { sendIdentityOnConnect: false };

  readonly store = new Store(this.ctx.storage);
  readonly bindings = this.env;
  private running = new Map<string, AbortController>();
  private checks = new Map<string, (reports: ScreenReport[]) => void>();
  private opening: Promise<void> | null = null;
  private visitors = new Map<string, number[]>();

  override shouldSendProtocolMessages(): boolean {
    return false;
  }

  override onStart(): void {
    // A reply that was running when this object stopped cannot continue by itself.
    for (const thread of this.store.all("thread"))
      if (thread.status === "running") this.store.put("thread", { ...thread, status: "idle" });
    for (const left of this.store.unfinished()) {
      const message: Message = { ...left, status: "stopped" };
      this.store.putMessage(message);
      this.pushThread(message.threadId, { type: "message", message });
    }
    if (this.store.info.get()) this.pushSnapshot();
    this.mcp.onServerStateChanged(() => this.pushSnapshot());
  }

  /* -------------------------------------------------------------- Setup */

  async setup(
    info: { id: string; slug: string; demo: boolean },
    app: Partial<Blueprint["app"]>,
  ): Promise<void> {
    if (this.store.info.get()) return;
    const blueprint = emptyBlueprint(app);
    this.store.info.set(info);
    this.store.live.set(blueprint);
    this.store.draft.set(blueprint);
    this.store.put("agent", {
      id: ASSISTANT,
      name: "Assistant",
      instructions: "",
      icon: "sparkles",
      canBuild: true,
      connections: [],
      builtin: true,
    });
  }

  /** Fills a demo workspace with a finished app, its rows and the chat that led to it. */
  async seed(
    demo: {
      /** The day the demo was made. Its dates move along, so the app always looks like today. */
      day: string;
      blueprint: unknown;
      rows: Record<string, Record<string, string | number | boolean | null>[]>;
      thread: { title: string; messages: Pick<Message, "role" | "parts">[] };
    },
    visitor: string,
  ): Promise<void> {
    const blueprint = readBlueprint(demo.blueprint);
    await this.data("live").sync(blueprint.tables);
    const days = Math.round((Date.parse(today()) - Date.parse(demo.day)) / DAY);
    for (const { id, fields } of blueprint.tables) {
      const dates = fields.filter((f) => f.type === "date" || f.type === "datetime").map((f) => f.id);
      dates.push("created_at");
      const rows = (demo.rows[id] ?? []).map((row) => ({
        ...row,
        ...Object.fromEntries(dates.map((field) => [field, moveDay(row[field] ?? null, days)])),
      }));
      settle(await this.data("live").addMany(id, rows));
    }
    this.store.live.set(blueprint);
    this.store.draft.set(blueprint);
    this.store.addVersion(
      { id: shortId(), number: 1, note: "First version", by: "You", createdAt: Date.now() },
      blueprint,
    );
    const thread = this.createThread(visitor, ASSISTANT, demo.thread.title);
    for (const [index, part] of demo.thread.messages.entries())
      this.store.putMessage({
        ...part,
        id: shortId(),
        threadId: thread.id,
        status: "done",
        createdAt: Date.now() - (demo.thread.messages.length - index) * 60_000,
      });
    await this.schedule(86_400, "expire");
  }

  async expire(): Promise<void> {
    await this.erase();
  }

  private async erase(): Promise<void> {
    const { id } = this.info();
    for (const socket of this.getConnections()) socket.close(4004, "This business was deleted.");
    await Promise.all([this.data("live").destroy(), this.data("draft").destroy()]);
    await this.accounts().removeWorkspace(id);
    await this.destroy();
  }

  info() {
    const info = this.store.info.get();
    if (!info) throw new Problem("This business does not exist.", 404);
    return info;
  }

  data(target: Target): DurableObjectStub<Data> {
    return this.env.DATA.getByName(`${this.info().id}:${target}`);
  }

  private accounts() {
    return this.env.ACCOUNTS.getByName("main");
  }

  liveTable(id: string): Table {
    const table = this.store.live.get().tables.find((t) => t.id === id && !t.hidden);
    if (!table) throw new Problem(`There is no live table "${id}".`, 404);
    return table;
  }

  /* ------------------------------------------------------------- Socket */

  override onConnect(socket: Socket, { request }: ConnectionContext): void {
    const actor = JSON.parse(request.headers.get("x-inhouse-actor") ?? "null") as Actor | null;
    if (!actor) {
      socket.close(4001, "Sign in first.");
      return;
    }
    socket.setState(actor);
    send(socket, { type: "snapshot", snapshot: this.snapshot(actor) });
  }

  override onMessage(_socket: Socket, data: unknown): void {
    if (typeof data !== "string") return;
    let event: ClientEvent;
    try {
      event = JSON.parse(data);
    } catch {
      return;
    }
    if (event.type === "checked" && Array.isArray(event.reports)) this.checks.get(event.id)?.(event.reports);
  }

  private push(event: ServerEvent, to: (actor: Actor) => boolean = () => true): void {
    for (const socket of this.getConnections<Actor>())
      if (socket.state && to(socket.state)) send(socket, event);
  }

  pushSnapshot(): void {
    for (const socket of this.getConnections<Actor>())
      if (socket.state) send(socket, { type: "snapshot", snapshot: this.snapshot(socket.state) });
  }

  pushThread(threadId: string, event: ServerEvent): void {
    const thread = this.store.get("thread", threadId);
    if (thread) this.push(event, (actor) => seesThread(actor, thread));
  }

  rowsChanged(target: Target, tables: string[]): void {
    if (target === "draft") {
      this.push({ type: "data", target, tables }, canBuild);
      return;
    }
    const all = this.store.live.get().tables;
    this.push({ type: "data", target, tables }, (actor) =>
      tables.some((id) => all.some((table) => table.id === id && canSeeTable(actor, table))),
    );
  }

  private snapshot(actor: Actor): Snapshot {
    const builder = canBuild(actor);
    const live = this.store.live.get();
    const draft = this.store.draft.get();
    const versions = this.store.versions();
    const threads = this.store.all("thread").filter((t) => seesThread(actor, t));
    const visible = new Set(threads.map((t) => t.id));
    const model = this.store.model.get();
    return {
      id: this.info().id,
      slug: this.info().slug,
      me: actor,
      live: visibleBlueprint(actor, live),
      liveVersion: versions[0]?.number ?? 0,
      draft: builder ? visibleBlueprint(actor, draft) : null,
      changes: builder ? this.changes() : [],
      versions: builder ? versions : [],
      threads: threads.sort((a, b) => b.updatedAt - a.updatedAt),
      agents: this.store.all("agent").map((a) => (builder ? a : { ...a, instructions: "", connections: [] })),
      approvals: this.store
        .all("approval")
        .filter((a) => visible.has(a.threadId))
        .map(({ action: _, ...approval }) => approval),
      rules: builder ? this.store.all("rule") : [],
      routines: builder ? this.store.all("routine") : [],
      connections: builder ? this.connections() : [],
      model: builder
        ? {
            provider: "cloudflare",
            model: this.env.AI_MODEL,
            ...without(model, "key"),
            hasKey: Boolean(model?.key),
          }
        : null,
      ai: this.aiStatus(actor),
      publicPages: this.env.PUBLIC_PAGES !== "off",
    };
  }

  private changes(): Snapshot["changes"] {
    const live = this.store.live.get();
    const draft = this.store.draft.get();
    const changes = compare(live, draft);
    const fresh = draft.tables.filter((t) => !t.hidden && !live.tables.some((l) => l.id === t.id));
    const carried = this.store.carried.get();
    for (const table of fresh)
      if (carried[table.id])
        changes.push({ kind: "added", what: "rows", label: `${carried[table.id]} rows in ${table.name}` });
    const empty = fresh.filter((t) => !carried[t.id]).map((t) => t.name);
    if (empty.length)
      changes.push({
        kind: "changed",
        what: "rows",
        label: `Starts empty: ${empty.join(", ")}. Example rows stay in the draft.`,
      });
    return changes;
  }

  /* ------------------------------------------------------------ Methods */

  call<M extends Method>(
    method: M,
    input: unknown,
    actor: Actor,
    origin: string,
  ): Promise<Outcome<Methods[M]["result"]>> {
    return attempt(async () => {
      if (!Object.hasOwn(schemas, method)) throw new Problem("Unknown method.", 404);
      checkMethod(actor, method);
      const parsed = schemas[method].safeParse(input ?? {});
      if (!parsed.success) throw new Problem(firstIssue(parsed.error));
      return this.methods[method](parsed.data as Methods[M]["args"], actor, origin);
    });
  }

  private methods: {
    [M in Method]: (
      args: Methods[M]["args"],
      actor: Actor,
      origin: string,
    ) => Promise<Methods[M]["result"]> | Methods[M]["result"];
  } = {
    "threads.create": ({ agentId = ASSISTANT }, actor) => {
      if (!this.store.get("agent", agentId)) throw new Problem("This agent no longer exists.", 404);
      const thread = this.createThread(actor.userId, agentId, "New chat");
      this.pushSnapshot();
      return thread;
    },
    "threads.messages": ({ threadId }, actor) => this.store.messages(this.threadFor(threadId, actor).id),
    "threads.rename": ({ threadId, title }, actor) => {
      this.store.put("thread", { ...this.threadFor(threadId, actor), title });
      return this.changed();
    },
    "threads.remove": ({ threadId }, actor) => {
      this.threadFor(threadId, actor);
      this.running.get(threadId)?.abort();
      this.store.removeThread(threadId);
      return this.changed();
    },
    "chat.send": async ({ threadId, text, uploads = [] }, actor) => {
      const thread = this.threadFor(threadId, actor);
      // A reply works with the rights of whoever wrote, and everyone in the chat can read it.
      if (thread.createdBy !== actor.userId && !thread.routineId)
        throw new Problem("This chat belongs to someone else. Start your own chat to continue.", 403);
      const status = this.aiStatus(actor);
      if (!status.ready) throw new Problem(status.reason, 403);
      if (this.running.has(threadId))
        throw new Problem("Wait until the current reply is finished, or stop it.", 409);
      if (uploads.length && !canBuild(actor)) throw new Problem("Ask an admin to import a spreadsheet.", 403);
      const attached: string[] = [];
      for (const upload of uploads) attached.push(await this.importUpload(upload));
      const sent = this.say(threadId, {
        role: "user",
        parts: [
          { type: "text", text },
          ...attached.map((label) => ({
            type: "step" as const,
            id: shortId(),
            label,
            status: "done" as const,
          })),
        ],
        by: actor.name,
        status: "done",
      });
      if (thread.title === "New chat")
        this.store.put("thread", { ...thread, title: text.split("\n")[0]?.slice(0, 60) ?? "" });
      this.startTurn(threadId, actor);
      return sent;
    },
    "chat.stop": ({ threadId }, actor) => {
      this.threadFor(threadId, actor);
      this.running.get(threadId)?.abort();
      return null;
    },
    "approvals.decide": async ({ id, decision }, actor) => {
      await this.decide(id, decision, actor);
      return null;
    },
    "rules.remove": ({ id }) => {
      this.store.remove("rule", id);
      return this.changed();
    },
    "draft.apply": ({ note }, actor) => this.apply(note ?? "", actor),
    "draft.discard": async () => {
      await this.discard();
      return null;
    },
    "draft.app": async (app) => {
      await this.changeDraft((draft) => ({ ...draft, app: { ...draft.app, ...app } }));
      return null;
    },
    "draft.screen": async ({ id, position, remove, ...patch }) => {
      await this.changeDraft((draft) => {
        const screen = draft.screens.find((s) => s.id === id);
        if (!screen) throw new Problem("This screen no longer exists.", 404);
        const index = draft.screens.indexOf(screen);
        const screens = draft.screens.filter((s) => s.id !== id);
        if (!remove) screens.splice(position ?? index, 0, { ...screen, ...patch });
        return { ...draft, screens };
      });
      return null;
    },
    "draft.table": async ({ id, ...patch }) => {
      await this.changeDraft((draft) => ({
        ...draft,
        tables: draft.tables.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      }));
      return null;
    },
    "versions.restore": async ({ id }) => {
      const version = this.store.versionBlueprint(id);
      if (!version) throw new Problem("This version no longer exists.", 404);
      await this.changeDraft(() => ({
        ...version,
        tables: withRemoved(version.tables, this.store.live.get().tables),
      }));
      return null;
    },
    "agents.save": (agent) => this.saveAgent(agent),
    "agents.remove": ({ id }) => {
      if (this.store.get("agent", id)?.builtin) throw new Problem("The assistant cannot be removed.");
      if (this.store.all("routine").some((r) => r.agentId === id))
        throw new Problem("A routine still uses this agent. Change or remove the routine first.", 409);
      this.store.remove("agent", id);
      return this.changed();
    },
    "routines.save": (routine) => this.saveRoutine(routine),
    "routines.remove": ({ id }) => {
      this.store.remove("routine", id);
      return this.changed();
    },
    "routines.run": ({ id }) => {
      const routine = this.store.get("routine", id);
      if (!routine) throw new Problem("This routine no longer exists.", 404);
      return this.startRoutine(routine);
    },
    "connections.save": (input, _actor, origin) => this.saveConnection(input, origin),
    "connections.remove": async ({ id }) => {
      if (this.store.get("connection", id)?.kind === "mcp") await this.removeMcpServer(id).catch(() => {});
      this.store.remove("connection", id);
      for (const rule of this.store.all("rule"))
        if (rule.id.endsWith(`:${id}`)) this.store.remove("rule", rule.id);
      return this.changed();
    },
    "model.save": async ({ key, ...model }) => {
      const previous = this.store.model.get();
      if (model.provider === "openai-compatible" && !model.baseUrl)
        throw new Problem("Enter the address of the API.");
      // A saved key is only kept for the service it was entered for.
      const sameService = previous?.provider === model.provider && previous.baseUrl === model.baseUrl;
      const saved = key ? await this.seal(key) : sameService ? previous?.key : undefined;
      if (model.provider === "anthropic" && !saved) throw new Problem("Enter an API key.");
      this.store.model.set({ ...model, key: saved });
      return this.changed();
    },
    "members.list": () => this.accounts().members(this.info().id),
    "members.invite": async ({ role }, actor, origin) => {
      if (role === "admin" && actor.role !== "owner")
        throw new Problem("Only the owner can invite an admin.", 403);
      return { url: `${origin}/join/${await this.accounts().createInvite(this.info().id, actor, role)}` };
    },
    "members.role": async ({ userId, role }, actor) => {
      if (role === "admin" && actor.role !== "owner")
        throw new Problem("Only the owner can make someone an admin.", 403);
      settle(await this.accounts().setRole(this.info().id, actor, userId, role));
      this.disconnect(userId);
      return null;
    },
    "members.remove": async ({ userId }, actor) => {
      settle(await this.accounts().removeMember(this.info().id, actor, userId));
      this.disconnect(userId);
      return null;
    },
    "members.reset": async ({ userId }, actor, origin) => ({
      url: `${origin}/reset/${settle(await this.accounts().createReset(this.info().id, actor, userId))}`,
    }),
    "activity.list": ({ before }) => this.store.activity(before),
    "app.export": () => {
      const { app, tables, screens } = this.store.live.get();
      return { app, tables, screens: screens.map((s) => ({ ...s, compiled: "" })) };
    },
    "app.import": async ({ blueprint }) => {
      const imported = readBlueprint(blueprint);
      await this.changeDraft((draft) => {
        const ids = new Set(imported.screens.map((s) => s.id));
        return {
          app: { ...draft.app, color: imported.app.color },
          tables: mergeTables(draft.tables, imported.tables),
          screens: [...draft.screens.filter((s) => !ids.has(s.id)), ...imported.screens],
        };
      });
      return null;
    },
    "data.export": async ({ table: id }) => {
      const table = this.liveTable(id);
      const rows = [];
      for (let offset = 0; offset < 100_000; offset += 1000) {
        const page = await this.data("live").dump(id, 1000, offset);
        rows.push(...page);
        if (page.length < 1000) break;
      }
      return { csv: toCsv(table, rows as Record<string, string | number | null>[]) };
    },
    "icon.save": (icon) => {
      this.store.icon.set(icon);
      return null;
    },
    "workspace.remove": async ({ confirmName }) => {
      if (confirmName.trim() !== this.store.live.get().app.name)
        throw new Problem("Type the name of the business exactly to delete it.");
      this.ctx.waitUntil(this.erase());
      return null;
    },
  };

  private changed(): null {
    this.pushSnapshot();
    return null;
  }

  private disconnect(userId: string): void {
    for (const socket of this.getConnections<Actor>())
      if (socket.state?.userId === userId) socket.close(4003, "Your access changed.");
  }

  /* --------------------------------------------------------------- Data */

  runData(
    actor: Actor,
    target: Target,
    request: DataRequest,
  ): Promise<Outcome<DataResults[DataRequest["op"]]>> {
    return attempt(async () => {
      if (target === "draft") {
        if (!canBuild(actor)) throw new Problem("Ask an admin to do this.", 403);
        await this.openDraft();
      }
      const result = settle(await this.data(target).run(actor, request));
      if (request.op === "add" || request.op === "update" || request.op === "remove")
        this.rowsChanged(target, [request.table]);
      return result;
    });
  }

  /* -------------------------------------------------------------- Draft */

  /** Gives the draft its own copy of the live rows, once. */
  openDraft(): Promise<void> {
    if (this.store.draftOpen.get()) return Promise.resolve();
    this.opening ??= this.copyLiveRows().finally(() => {
      this.opening = null;
    });
    return this.opening;
  }

  private async copyLiveRows(): Promise<void> {
    const tables = this.store.live.get().tables;
    const live = this.data("live");
    const draft = this.data("draft");
    await draft.clear();
    await draft.sync(tables);
    for (const { id } of tables) {
      for (let offset = 0; offset < DRAFT_ROWS; offset += 500) {
        const rows = await live.dump(id, 500, offset);
        await draft.load(id, rows);
        if (rows.length < 500) break;
      }
    }
    this.store.draftOpen.set(true);
  }

  async changeDraft(change: (draft: Blueprint) => Blueprint): Promise<Blueprint> {
    await this.openDraft();
    const next = change(this.store.draft.get());
    if (JSON.stringify(next).length > 1_800_000)
      throw new Problem("The app is too large. Remove screens that are not used.");
    this.store.draft.set(next);
    await this.data("draft").sync(next.tables);
    this.pushSnapshot();
    return next;
  }

  /** Marks the rows of new draft tables as real, so they move to live when the draft is applied. */
  async carry(tables: string[]): Promise<void> {
    const live = this.store.live.get().tables;
    const counts = await this.data("draft").counts();
    const carried = { ...this.store.carried.get() };
    for (const id of [...tables, ...Object.keys(carried)])
      if (!live.some((t) => t.id === id) && counts[id] !== undefined) carried[id] = counts[id];
    this.store.carried.set(carried);
    this.pushSnapshot();
  }

  private async importUpload(upload: Upload): Promise<string> {
    const { table, rows } = tableFromUpload(
      upload,
      this.store.draft.get().tables.map((t) => t.id),
    );
    await this.changeDraft((draft) => ({ ...draft, tables: mergeTables(draft.tables, [table]) }));
    for (let start = 0; start < rows.length; start += 1000)
      settle(await this.data("draft").addMany(table.id, rows.slice(start, start + 1000)));
    await this.carry([table.id]);
    return `${upload.name}: ${rows.length} rows, imported as the draft table "${table.id}"`;
  }

  private async apply(note: string, actor: Actor): Promise<Version> {
    if (this.running.size)
      throw new Problem("The assistant is still working. Wait until it is finished.", 409);
    const changes = this.changes();
    if (!changes.length) throw new Problem("There is nothing to apply.");
    const draft = this.store.draft.get();
    const live = this.data("live");
    await live.sync(draft.tables);
    for (const id of Object.keys(this.store.carried.get())) {
      for (let offset = 0; ; offset += 500) {
        const rows = await this.data("draft").dump(id, 500, offset);
        await live.load(id, rows);
        if (rows.length < 500) break;
      }
    }
    const last = this.store.versions()[0]?.number ?? 0;
    const version: Version = {
      id: shortId(),
      number: last + 1,
      note: note || summary(changes),
      by: actor.name,
      createdAt: Date.now(),
    };
    this.store.addVersion(version, draft);
    this.store.live.set(draft);
    this.store.log(actor.name, `Applied version ${version.number}: ${version.note}`);
    await this.closeDraft();
    await this.accounts().describeWorkspace(this.info().id, draft.app.name, draft.app.color);
    this.pushSnapshot();
    this.rowsChanged(
      "live",
      draft.tables.map((t) => t.id),
    );
    return version;
  }

  private async discard(): Promise<void> {
    if (this.running.size) throw new Problem("The assistant is still working. Stop it first.", 409);
    this.store.draft.set(this.store.live.get());
    await this.closeDraft();
    this.pushSnapshot();
    this.rowsChanged(
      "draft",
      this.store.live.get().tables.map((t) => t.id),
    );
  }

  private async closeDraft(): Promise<void> {
    this.store.draftOpen.set(false);
    this.store.carried.set({});
    await this.data("draft").clear();
  }

  /** Asks an open builder to render draft screens out of sight. Null when nobody has one open. */
  async checkScreens(screens: string[]): Promise<ScreenReport[] | null> {
    if (![...this.getConnections<Actor>()].some((s) => s.state && canBuild(s.state))) return null;
    const id = shortId();
    return new Promise((resolve) => {
      const finish = (reports: ScreenReport[] | null) => {
        clearTimeout(timer);
        this.checks.delete(id);
        resolve(reports);
      };
      const timer = setTimeout(() => finish(null), 15_000);
      this.checks.set(id, finish);
      this.push({ type: "check", id, screens }, canBuild);
    });
  }

  /* --------------------------------------------------------------- Chat */

  private threadFor(id: string, actor: Actor): Thread {
    const thread = this.store.get("thread", id);
    if (!thread || !seesThread(actor, thread)) throw new Problem("This chat no longer exists.", 404);
    return thread;
  }

  private createThread(createdBy: string, agentId: string, title: string, routineId?: string): Thread {
    return this.store.put("thread", {
      id: shortId(),
      title,
      agentId,
      createdBy,
      routineId,
      status: "idle",
      updatedAt: Date.now(),
    });
  }

  private setThread(id: string, patch: Partial<Thread>): void {
    const thread = this.store.get("thread", id);
    if (thread) this.store.put("thread", { ...thread, ...patch, updatedAt: Date.now() });
  }

  private startTurn(threadId: string, actor: Actor): void {
    const status = this.aiStatus(actor);
    if (!status.ready) {
      this.say(threadId, { role: "assistant", parts: [], status: "failed", error: status.reason });
      return;
    }
    this.store.put("speaker", { ...actor, id: threadId });
    const stop = new AbortController();
    this.running.set(threadId, stop);
    this.countTurn();
    this.setThread(threadId, { status: "running" });
    this.pushSnapshot();
    const turn = this.keepAliveWhile(() => runTurn(this, threadId, actor, stop.signal)).finally(() => {
      this.running.delete(threadId);
      this.setThread(threadId, { status: this.waiting(threadId).length ? "waiting" : "idle" });
      this.pushSnapshot();
    });
    this.ctx.waitUntil(turn);
  }

  private say(
    threadId: string,
    message: Pick<Message, "role" | "parts" | "status" | "error" | "by">,
  ): Message {
    const said: Message = { ...message, id: shortId(), threadId, createdAt: Date.now() };
    this.store.putMessage(said);
    this.pushThread(threadId, { type: "message", message: said });
    return said;
  }

  /** Continues a chat with the rights of the person it belongs to, whoever decided its approvals. */
  private async continueThread(threadId: string): Promise<void> {
    const speaker = this.store.get("speaker", threadId);
    if (!speaker) return;
    const { id: _, ...actor } = speaker;
    const current = actor.userId === ROUTINE ? actor : await this.accounts().refresh(this.info().id, actor);
    if (current && !this.running.has(threadId)) this.startTurn(threadId, current);
  }

  private waiting(threadId: string) {
    return this.store.all("approval").filter((a) => a.threadId === threadId && a.status === "waiting");
  }

  aiStatus(actor: Actor): Snapshot["ai"] {
    if (actor.role === "guest" || this.info().demo)
      return {
        ready: false,
        reason: "The assistant is switched off in this demo. Deploy your own copy to build with it.",
      };
    const model = this.store.model.get();
    if (model && model.provider !== "cloudflare") return { ready: true };
    const limit = Number(this.env.AI_DAILY_LIMIT || Number.POSITIVE_INFINITY);
    const { day, turns } = this.store.usage.get();
    if (day === today() && turns >= limit)
      return {
        ready: false,
        reason:
          "Today's limit for the built-in AI is used up. Add your own API key in settings, or continue tomorrow.",
      };
    return { ready: true };
  }

  private countTurn(): void {
    const { day, turns } = this.store.usage.get();
    this.store.usage.set(day === today() ? { day, turns: turns + 1 } : { day: today(), turns: 1 });
  }

  modelSettings(): StoredModel {
    return this.store.model.get() ?? { provider: "cloudflare", model: this.env.AI_MODEL };
  }

  /* ---------------------------------------------------------- Approvals */

  /** Does an action right away when a saved rule allows it. Otherwise asks, and returns the approval's id. */
  async propose(
    action: Action,
    actor: Actor,
    threadId: string,
  ): Promise<{ done: string } | { approvalId: string }> {
    const described: Outline = await outline(this, action, actor);
    if (this.store.get("rule", described.rule.id)) {
      const done = await perform(this, action, actor);
      this.store.log(actor.name, `${described.title} (allowed by a saved rule)`, threadId);
      return { done };
    }
    const approval = this.store.put("approval", {
      id: shortId(),
      threadId,
      rule: described.rule.id,
      title: described.title,
      preview: described.preview,
      status: "waiting",
      createdAt: Date.now(),
      action,
    });
    this.pushSnapshot();
    return { approvalId: approval.id };
  }

  private async decide(id: string, decision: "once" | "always" | "decline", actor: Actor): Promise<void> {
    const approval = this.store.get("approval", id);
    if (!approval) throw new Problem("This request no longer exists.", 404);
    this.threadFor(approval.threadId, actor);
    if (approval.status !== "waiting") throw new Problem("This was already decided.", 409);
    if (!canBuild(actor) && (decision === "always" || !approval.action.do.startsWith("rows.")))
      throw new Problem("Ask an admin to allow this.", 403);

    const decided = { ...approval, decidedBy: actor.name };
    let outcome: string;
    if (decision === "decline") {
      this.store.put("approval", { ...decided, status: "declined" });
      outcome = "was declined. Do not try it again unless asked.";
    } else {
      this.store.put("approval", { ...decided, status: "approved" });
      if (decision === "always") {
        const { rule } = await outline(this, approval.action, actor);
        this.store.put("rule", { ...rule, by: actor.name, createdAt: Date.now() });
      }
      try {
        const result = await perform(this, approval.action, actor);
        this.store.put("approval", { ...decided, status: "approved", result: result.slice(0, 2000) });
        outcome = `was allowed. Result: ${result}`;
      } catch (error) {
        this.store.put("approval", { ...decided, status: "failed", result: message(error) });
        outcome = `was allowed but failed: ${message(error)}`;
      }
    }
    this.store.log(
      actor.name,
      `${decision === "decline" ? "Declined" : "Allowed"}: ${approval.title}`,
      approval.threadId,
    );
    this.store.putMessage(
      {
        id: shortId(),
        threadId: approval.threadId,
        role: "user",
        parts: [{ type: "text", text: `[Approval] "${approval.title}" ${outcome}` }],
        status: "done",
        createdAt: Date.now(),
      },
      true,
    );
    this.pushSnapshot();
    if (!this.waiting(approval.threadId).length) await this.continueThread(approval.threadId);
  }

  /* ------------------------------------------------- Agents and routines */

  saveAgent(input: Methods["agents.save"]["args"]): AgentRecord {
    const existing = input.id ? this.store.get("agent", input.id) : null;
    if (input.id && !existing) throw new Problem("This agent no longer exists.", 404);
    const agent = this.store.put("agent", {
      ...input,
      id: existing?.id ?? shortId(),
      builtin: existing?.builtin ?? false,
      canBuild: existing?.builtin ? true : input.canBuild,
    });
    this.pushSnapshot();
    return agent;
  }

  async saveRoutine(input: Methods["routines.save"]["args"]): Promise<Routine> {
    const existing = input.id ? this.store.get("routine", input.id) : null;
    if (input.id && !existing) throw new Problem("This routine no longer exists.", 404);
    if (!this.store.get("agent", input.agentId)) throw new Problem("Choose an agent for this routine.");
    this.nextRuns(input.cron, 1);
    const routine = await this.scheduleRoutine({
      ...input,
      id: existing?.id ?? shortId(),
      lastRunAt: existing?.lastRunAt ?? null,
      lastThreadId: existing?.lastThreadId,
      nextRunAt: null,
    });
    this.pushSnapshot();
    return routine;
  }

  private nextRuns(cron: string, count: number, after = Date.now()): Date[] {
    let runs: Date[];
    try {
      if (cron.split(/\s+/).length !== 5) throw new Error("five fields expected");
      const parsed = CronExpressionParser.parse(cron, {
        tz: this.store.live.get().app.timezone,
        currentDate: new Date(after),
      });
      runs = Array.from({ length: Math.max(count, 2) }, () => parsed.next().toDate());
    } catch {
      throw new Problem(`"${cron}" is not a valid schedule.`);
    }
    if (Number(runs[1]) - Number(runs[0]) < 5 * 60_000)
      throw new Problem("A routine can run every 5 minutes at most.");
    return runs.slice(0, count);
  }

  describeSchedule(cron: string): string {
    const { locale, timezone } = this.store.live.get().app;
    const format = new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timezone,
    });
    return `Next runs: ${this.nextRuns(cron, 3)
      .map((run) => format.format(run))
      .join("; ")}`;
  }

  private async scheduleRoutine(routine: Routine, after?: number): Promise<Routine> {
    const next = routine.enabled ? (this.nextRuns(routine.cron, 1, after)[0] as Date) : null;
    const saved = this.store.put("routine", { ...routine, nextRunAt: next ? Number(next) : null });
    if (next) await this.schedule(next, "runRoutine", { id: routine.id, at: Number(next) });
    return saved;
  }

  /** Called by the scheduler. Runs of a changed, paused or removed routine no longer match and do nothing. */
  async runRoutine({ id, at }: { id: string; at: number }): Promise<void> {
    const routine = this.store.get("routine", id);
    if (!routine?.enabled || routine.nextRunAt !== at) return;
    await this.scheduleRoutine(routine, Math.max(at, Date.now()));
    this.startRoutine(routine);
  }

  private startRoutine(routine: Routine): Thread {
    const thread = this.createThread(ROUTINE, routine.agentId, routine.name, routine.id);
    const current = this.store.get("routine", routine.id) ?? routine;
    this.store.put("routine", { ...current, lastRunAt: Date.now(), lastThreadId: thread.id });
    this.say(thread.id, {
      role: "user",
      parts: [{ type: "text", text: routine.prompt }],
      by: routine.name,
      status: "done",
    });
    this.store.log(routine.name, "Routine started", thread.id);
    this.startTurn(thread.id, { userId: ROUTINE, name: routine.name, role: "admin" });
    return thread;
  }

  /* -------------------------------------------------------- Connections */

  private connections(): Connection[] {
    const servers = this.getMcpServers();
    return this.store.all("connection").map(({ key, ...connection }): Connection => {
      if (connection.kind === "http") return { ...connection, hasKey: Boolean(key), status: "ready" };
      const server = servers.servers[connection.id];
      const status =
        server?.state === "ready"
          ? "ready"
          : server?.state === "authenticating"
            ? "needs-sign-in"
            : server && server.state !== "failed"
              ? "connecting"
              : "failed";
      return {
        ...connection,
        hasKey: Boolean(key),
        status,
        error: server?.error ?? undefined,
        signInUrl: status === "needs-sign-in" ? (server?.auth_url ?? undefined) : undefined,
        tools: servers.tools.filter((t) => t.serverId === connection.id).map((t) => t.name),
      };
    });
  }

  connection(id: string): StoredConnection {
    const connection = this.store.get("connection", id);
    if (!connection) throw new Problem("This connection no longer exists.", 404);
    return connection;
  }

  private async saveConnection(
    input: Methods["connections.save"]["args"],
    origin: string,
  ): Promise<Connection> {
    const existing = input.id ? this.connection(input.id) : null;
    const id = existing?.id ?? shortId(8);
    const sameService = existing && new URL(existing.url).origin === new URL(input.url).origin;
    const key = input.key ? await this.seal(input.key) : sameService ? existing.key : undefined;
    const header = input.header || "Authorization";
    this.store.put("connection", { id, name: input.name, kind: input.kind, url: input.url, header, key });
    if (input.kind === "mcp") {
      if (existing) await this.removeMcpServer(id).catch(() => {});
      this.mcp.configureOAuthCallback({
        successRedirect: `${origin}/w/${this.info().id}/settings/connections`,
        errorRedirect: `${origin}/w/${this.info().id}/settings/connections`,
      });
      try {
        await this.addMcpServer(input.name, input.url, {
          id,
          callbackHost: origin,
          callbackPath: `/mcp/${this.info().id}/callback`,
          transport: key ? { headers: { [header]: await this.unseal(key) } } : undefined,
        });
      } catch (error) {
        if (!existing) {
          await this.removeMcpServer(id).catch(() => {});
          this.store.remove("connection", id);
        }
        throw new Problem(`Could not connect to ${input.name}: ${message(error)}`);
      }
    }
    this.pushSnapshot();
    return this.connections().find((c) => c.id === id) as Connection;
  }

  async callHttp(action: Extract<Action, { do: "http" }>): Promise<string> {
    const { url: base, header, key, name } = this.connection(action.connection);
    const root = new URL(base.endsWith("/") ? base : `${base}/`);
    const url = new URL(action.path.replace(/^\/+/, ""), root);
    if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname))
      throw new Problem(`${name} only allows addresses under ${base}.`);
    for (const [name, value] of Object.entries(action.query ?? {})) url.searchParams.set(name, value);
    const headers = new Headers({ accept: "application/json" });
    if (key) headers.set(header ?? "Authorization", await this.unseal(key));
    if (action.body !== undefined) headers.set("content-type", "application/json");
    const response = await fetch(url, {
      method: action.method,
      headers,
      body: action.body === undefined ? undefined : JSON.stringify(action.body),
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    });
    const text = (await response.text()).slice(0, 20_000);
    if (!response.ok)
      throw new Problem(`${name} answered ${response.status}: ${text.slice(0, 1000) || "no details"}`);
    return text || `${name} answered ${response.status} without content.`;
  }

  async callMcp(action: Extract<Action, { do: "mcp" }>): Promise<string> {
    await this.mcp.waitForConnections({ timeout: 10_000 });
    const result = await this.mcp.callTool({
      serverId: action.connection,
      name: action.tool,
      arguments: action.args,
    });
    const content = (result.content ?? []) as { type: string; text?: string }[];
    const text = content.map((part) => (part.type === "text" ? part.text : `[${part.type}]`)).join("\n");
    if (result.isError) throw new Problem(text || "The tool reported an error.");
    return (text || JSON.stringify(result.structuredContent ?? "Done.")).slice(0, 20_000);
  }

  private async secret(): Promise<string> {
    return this.env.APP_SECRET || (await this.accounts().fallbackSecret());
  }
  private async seal(key: string): Promise<string> {
    return encrypt(key, await this.secret());
  }
  async unseal(key: string): Promise<string> {
    try {
      return await decrypt(key, await this.secret());
    } catch {
      throw new Problem(
        "A saved key can no longer be read because APP_SECRET changed. Enter the key again in settings.",
      );
    }
  }

  /* ------------------------------------------------- Public and installed */

  publicApp(): Promise<Outcome<PublicApp>> {
    return attempt(() => {
      const visible = visibleBlueprint(visitor, this.store.live.get());
      if (this.env.PUBLIC_PAGES === "off" || this.info().demo || !visible.screens.length)
        throw new Problem("There is no public page here.", 404);
      return visible;
    });
  }

  publicData(ip: string, request: DataRequest): Promise<Outcome<DataResults[DataRequest["op"]]>> {
    return attempt(async () => {
      settle(await this.publicApp());
      if (request.op === "add") this.limitVisitor(ip);
      const result = settle(await this.runData(visitor, "live", request));
      // A visitor learns that the row was saved, not what else is stored on it.
      return request.op === "add"
        ? { id: (result as { id: string }).id, created_at: "", updated_at: "" }
        : result;
    });
  }

  private limitVisitor(ip: string): void {
    const now = Date.now();
    const recent = (this.visitors.get(ip) ?? []).filter((at) => at > now - 10 * 60_000);
    if (recent.length >= 20)
      throw new Problem("Too many entries in a short time. Try again in a few minutes.", 429);
    if (this.visitors.size > 5000) this.visitors.clear();
    this.visitors.set(ip, [...recent, now]);
  }

  installable() {
    const { name, color } = this.store.live.get().app;
    return { name, color, icon: this.store.icon.get() };
  }
}

/** Moves "2027-01-01" or "2027-01-01T09:30" by whole days and keeps the time. */
function moveDay(value: string | number | boolean | null, days: number) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(value)) return value;
  return new Date(Date.parse(value.slice(0, 10)) + days * DAY).toISOString().slice(0, 10) + value.slice(10);
}

const visitor: Actor = { userId: "visitor", name: "Visitor", role: "public" };

const send = (socket: Socket, event: ServerEvent) => socket.send(JSON.stringify(event));
const seesThread = (actor: Actor, thread: Thread) => canBuild(actor) || thread.createdBy === actor.userId;

const summary = (changes: Snapshot["changes"]) => {
  const first = changes.slice(0, 3).map((c) => c.label.split(" (")[0]);
  return changes.length > 3 ? `${first.join(", ")} and ${changes.length - 3} more` : first.join(", ");
};

function without<T extends object, K extends keyof T>(value: T | null, key: K): Omit<T, K> | undefined {
  if (!value) return undefined;
  const { [key]: _, ...rest } = value;
  return rest;
}

export const workspaceStub = (env: Env, id: string) => getAgentByName(env.WORKSPACE, id);
