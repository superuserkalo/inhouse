import type {
  Activity,
  Actor,
  Agent,
  Approval,
  Blueprint,
  Connection,
  Message,
  ModelSettings,
  Routine,
  Rule,
  Thread,
  Version,
} from "../shared/types.ts";
import type { Action } from "./actions.ts";
import { emptyBlueprint } from "./blueprint.ts";
import { shortId } from "./crypto.ts";

/** A connection with what only the server may know. `key` is encrypted. */
export type StoredConnection = Omit<Connection, "status" | "error" | "signInUrl" | "hasKey" | "tools"> & {
  key?: string;
};
export type StoredApproval = Approval & { action: Action };
export type StoredModel = Omit<ModelSettings, "hasKey"> & { key?: string };
export type Info = { id: string; slug: string; demo: boolean };

interface Documents {
  agent: Agent;
  routine: Routine;
  connection: StoredConnection;
  approval: StoredApproval;
  rule: Rule;
  thread: Thread;
  /** Whose rights the replies in a thread have. The document's id is the thread's id. */
  speaker: Actor & { id: string };
}

/** Everything a workspace keeps, except the business's rows. */
export class Store {
  private sql: SqlStorage;
  private kv: SyncKvStorage;

  constructor(storage: DurableObjectStorage) {
    this.sql = storage.sql;
    this.kv = storage.kv;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS documents (kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (kind, id));
      CREATE TABLE IF NOT EXISTS messages (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, thread_id TEXT NOT NULL, note INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS messages_thread ON messages (thread_id, seq);
      CREATE TABLE IF NOT EXISTS versions (number INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, note TEXT NOT NULL, by TEXT NOT NULL, created_at INTEGER NOT NULL, blueprint TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS activity (id TEXT PRIMARY KEY, at INTEGER NOT NULL, by TEXT NOT NULL, text TEXT NOT NULL, thread_id TEXT);
      CREATE INDEX IF NOT EXISTS activity_at ON activity (at);
    `);
  }

  private value<T>(key: string, fallback: T) {
    return {
      get: (): T => this.kv.get<T>(key) ?? fallback,
      set: (next: T) => this.kv.put(key, next),
    };
  }

  info = this.value<Info | null>("info", null);
  live = this.value<Blueprint>("live", emptyBlueprint());
  draft = this.value<Blueprint>("draft", emptyBlueprint());
  /** True while the draft has its own copy of the rows. */
  draftOpen = this.value<boolean>("draftOpen", false);
  /** New draft tables whose rows are real and move to live when applied, with how many there are. */
  carried = this.value<Record<string, number>>("carried", {});
  model = this.value<StoredModel | null>("model", null);
  usage = this.value<{ day: string; turns: number }>("usage", { day: "", turns: 0 });
  icon = this.value<{ png192: string; png512: string } | null>("icon", null);

  all<K extends keyof Documents>(kind: K): Documents[K][] {
    return this.sql
      .exec<{ data: string }>("SELECT data FROM documents WHERE kind = ? ORDER BY rowid", kind)
      .toArray()
      .map((row) => JSON.parse(row.data));
  }

  get<K extends keyof Documents>(kind: K, id: string): Documents[K] | null {
    const row = this.sql
      .exec<{ data: string }>("SELECT data FROM documents WHERE kind = ? AND id = ?", kind, id)
      .toArray()[0];
    return row ? JSON.parse(row.data) : null;
  }

  put<K extends keyof Documents>(kind: K, document: Documents[K]): Documents[K] {
    this.sql.exec(
      "INSERT INTO documents VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET data = excluded.data",
      kind,
      document.id,
      JSON.stringify(document),
    );
    return document;
  }

  remove(kind: keyof Documents, id: string): void {
    this.sql.exec("DELETE FROM documents WHERE kind = ? AND id = ?", kind, id);
  }

  /** Messages people see. */
  messages(threadId: string): Message[] {
    return this.readMessages("thread_id = ? AND note = 0", threadId);
  }

  /** Messages the assistant sees: also notes, such as what came of an approval. */
  history(threadId: string): Message[] {
    return this.readMessages("thread_id = ?", threadId);
  }

  unfinished(): Message[] {
    return this.readMessages("json_extract(data, '$.status') = ?", "running");
  }

  private readMessages(where: string, param: string): Message[] {
    return this.sql
      .exec<{ data: string }>(`SELECT data FROM messages WHERE ${where} ORDER BY seq`, param)
      .toArray()
      .map((row) => JSON.parse(row.data));
  }

  putMessage(message: Message, note = false): void {
    this.sql.exec(
      "INSERT INTO messages (id, thread_id, note, data) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data",
      message.id,
      message.threadId,
      Number(note),
      JSON.stringify(message),
    );
  }

  removeThread(id: string): void {
    this.remove("thread", id);
    this.remove("speaker", id);
    this.sql.exec("DELETE FROM messages WHERE thread_id = ?", id);
    for (const approval of this.all("approval"))
      if (approval.threadId === id) this.remove("approval", approval.id);
  }

  addVersion(version: Version, blueprint: Blueprint): void {
    this.sql.exec(
      "INSERT INTO versions VALUES (?, ?, ?, ?, ?, ?)",
      version.number,
      version.id,
      version.note,
      version.by,
      version.createdAt,
      JSON.stringify(blueprint),
    );
  }

  versions(): Version[] {
    return this.sql
      .exec<{ number: number; id: string; note: string; by: string; created_at: number }>(
        "SELECT number, id, note, by, created_at FROM versions ORDER BY number DESC LIMIT 200",
      )
      .toArray()
      .map(({ created_at, ...version }) => ({ ...version, createdAt: created_at }));
  }

  versionBlueprint(id: string): Blueprint | null {
    const row = this.sql
      .exec<{ blueprint: string }>("SELECT blueprint FROM versions WHERE id = ?", id)
      .toArray()[0];
    return row ? JSON.parse(row.blueprint) : null;
  }

  log(by: string, text: string, threadId?: string): void {
    this.sql.exec(
      "INSERT INTO activity VALUES (?, ?, ?, ?, ?)",
      shortId(),
      Date.now(),
      by,
      text,
      threadId ?? null,
    );
  }

  activity(before = Number.MAX_SAFE_INTEGER): Activity[] {
    return this.sql
      .exec<{ id: string; at: number; by: string; text: string; thread_id: string | null }>(
        "SELECT * FROM activity WHERE at < ? ORDER BY at DESC LIMIT 50",
        before,
      )
      .toArray()
      .map(({ thread_id, ...entry }) => ({ ...entry, threadId: thread_id ?? undefined }));
  }
}
