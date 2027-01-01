import { exports } from "cloudflare:workers";
import type {
  DataRequest,
  DataResults,
  Me,
  Method,
  Methods,
  ServerEvent,
  Snapshot,
  Target,
  WorkspaceSummary,
} from "../../shared/types.ts";

const ORIGIN = "https://inhouse.test";
type Failure = { error: string; status: number };

/** A browser with its own cookie. */
export class Client {
  cookie = "";

  async request(path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
    const response = await exports.default.fetch(
      new Request(ORIGIN + path, {
        method: body === undefined ? "GET" : "POST",
        headers: { origin: ORIGIN, cookie: this.cookie, "content-type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
    const cookie = response.headers.get("set-cookie");
    if (cookie) this.cookie = cookie.split(";")[0] ?? "";
    return response;
  }

  async json<T>(path: string, body?: unknown): Promise<T> {
    const response = await this.request(path, body);
    const result = (await response.json()) as T & { error?: string };
    if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status } as Failure);
    return result;
  }

  signup(email: string, invite?: string): Promise<Me> {
    return this.json("/api/signup", { name: email.split("@")[0], email, password: "correct horse", invite });
  }

  call<M extends Method>(id: string, method: M, args: Methods[M]["args"]): Promise<Methods[M]["result"]> {
    return this.json(`/api/w/${id}/call`, { method, args });
  }

  data<R extends DataRequest>(id: string, target: Target, request: R): Promise<DataResults[R["op"]]> {
    return this.json(`/api/w/${id}/data`, { target, request });
  }

  async socket(id: string): Promise<Live> {
    const response = await this.request(`/api/w/${id}/socket`, undefined, { upgrade: "websocket" });
    if (!response.webSocket) throw new Error(`No socket: ${response.status}`);
    return new Live(response.webSocket);
  }
}

/** An open browser tab: keeps the last snapshot and answers screen checks. */
export class Live {
  events: ServerEvent[] = [];
  snapshot: Snapshot | null = null;
  check: (screen: string) => { ok: boolean; text?: string; error?: string } = () => ({
    ok: true,
    text: "ok",
  });
  private waiting: (() => void)[] = [];

  constructor(ws: WebSocket) {
    ws.accept();
    ws.addEventListener("message", ({ data }) => {
      const event = JSON.parse(data as string) as ServerEvent;
      this.events.push(event);
      if (event.type === "snapshot") this.snapshot = event.snapshot;
      if (event.type === "check")
        ws.send(
          JSON.stringify({
            type: "checked",
            id: event.id,
            reports: event.screens.map((screen) => ({ screen, ...this.check(screen) })),
          }),
        );
      for (const wake of this.waiting.splice(0)) wake();
    });
  }

  async until<T>(find: (live: Live) => T | null | undefined | false, what = "event"): Promise<T> {
    const deadline = Date.now() + 4000;
    for (;;) {
      const found = find(this);
      if (found) return found;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
      await new Promise<void>((resolve) => {
        this.waiting.push(resolve);
        setTimeout(resolve, 200);
      });
    }
  }

  /** Waits for a reply that started after `seen` events to finish. */
  async idle(threadId: string, seen = 0) {
    await this.until(
      (l) =>
        l.events
          .slice(seen)
          .some(
            (e) =>
              e.type === "message" &&
              e.message.threadId === threadId &&
              e.message.role === "assistant" &&
              e.message.status !== "running",
          ),
      "the reply",
    );
    return this.until((l) => {
      const thread = l.snapshot?.threads.find((t) => t.id === threadId);
      return thread && thread.status !== "running" && thread;
    }, "the thread to finish");
  }
}

let owners = 0;

/** The installation's owner with a fresh business that talks to the fake model. */
export async function business(): Promise<{ owner: Client; id: string; slug: string; live: Live }> {
  const owner = await ownerClient();
  const { id, slug } = await owner.json<WorkspaceSummary>("/api/workspaces", {
    name: `Business ${++owners}`,
  });
  await owner.call(id, "model.save", {
    provider: "openai-compatible",
    model: "fake",
    baseUrl: "https://model.example.com/v1",
    key: "sk-very-secret",
  });
  const live = await owner.socket(id);
  await live.until((l) => l.snapshot);
  return { owner, id, slug, live };
}

export async function ownerClient(): Promise<Client> {
  const owner = new Client();
  const { signups } = await owner.json<Me>("/api/me");
  if (signups === "first") await owner.signup("owner@example.com");
  else await owner.json("/api/login", { email: "owner@example.com", password: "correct horse" });
  return owner;
}

export async function join(
  owner: Client,
  id: string,
  role: "admin" | "member",
  email: string,
): Promise<Client> {
  const { url } = await owner.call(id, "members.invite", { role });
  const client = new Client();
  await client.signup(email, url.split("/join/")[1]);
  return client;
}

/** Sends a scripted message and waits for the reply. */
export async function play(
  client: Client,
  live: Live,
  id: string,
  script: object[],
  uploads?: Methods["chat.send"]["args"]["uploads"],
) {
  const thread = await client.call(id, "threads.create", {});
  await client.call(id, "chat.send", { threadId: thread.id, text: JSON.stringify({ script }), uploads });
  await live.idle(thread.id);
  const messages = await client.call(id, "threads.messages", { threadId: thread.id });
  return { threadId: thread.id, messages, reply: messages.at(-1) };
}

export const JOBS = {
  id: "jobs",
  name: "Jobs",
  singular: "Job",
  fields: [
    { id: "title", name: "Title", type: "text" as const, required: true },
    { id: "status", name: "Status", type: "choice" as const, options: ["New", "Done"] },
    { id: "price", name: "Price", type: "money" as const },
    { id: "paid", name: "Paid", type: "checkbox" as const },
  ],
};

/** Gives a business a live "jobs" table. */
export async function withJobs(b: Awaited<ReturnType<typeof business>>, extra: object = {}): Promise<void> {
  const { reply } = await play(b.owner, b.live, b.id, [
    { tool: "save_tables", args: { tables: [{ ...JOBS, ...extra }] } },
    { text: "Done" },
  ]);
  if (reply?.status !== "done") throw new Error(JSON.stringify(reply));
  await b.owner.call(b.id, "draft.apply", {});
}
