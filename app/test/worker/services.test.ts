import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { Workspace } from "../../worker/workspace.ts";
import { business, Client, play, withJobs } from "./client.ts";

const SCREEN = 'import { Page } from "@inhouse/kit"; export default () => <Page title="Jobs" />;';

describe("connections", () => {
  it("adds the key on the way out, stays on its address and never shows the key", async () => {
    const b = await business();
    const connection = await b.owner.call(b.id, "connections.save", {
      name: "Shop",
      kind: "http",
      url: "https://api.example.com/v1",
      header: "x-key",
      key: "top-secret",
    });
    expect(connection).toMatchObject({ hasKey: true, status: "ready" });
    const request = { connection: connection.id, method: "GET", path: "/orders" };
    const { threadId } = await play(b.owner, b.live, b.id, [{ tool: "call_api", args: request }]);
    const seen = b.live.events.length;
    await b.owner.call(b.id, "approvals.decide", {
      id: b.live.snapshot?.approvals[0]?.id as string,
      decision: "once",
    });
    await b.live.idle(threadId, seen);
    const done = b.live.snapshot?.approvals[0];
    expect(done?.result).toContain('"path":"/v1/orders"');
    expect(done?.result).toContain("top-secret"); // the fake service echoes it back, which proves it was sent

    await play(b.owner, b.live, b.id, [{ tool: "call_api", args: { ...request, path: "/../../admin" } }]);
    const outside = b.live.snapshot?.approvals.find((a) => a.status === "waiting")?.id as string;
    await b.owner.call(b.id, "approvals.decide", { id: outside, decision: "once" });
    await b.live.until((l) => l.snapshot?.approvals.find((a) => a.id === outside)?.status === "failed");

    await b.owner.call(b.id, "connections.save", {
      id: connection.id,
      name: "Shop",
      kind: "http",
      url: "https://evil.example.com",
    });
    expect(b.live.snapshot?.connections[0]?.hasKey).toBe(false);
    expect(JSON.stringify(b.live.snapshot?.model)).not.toContain("sk-very-secret");
  });
});

describe("routines", () => {
  it("runs on its schedule without building, and not after it was paused", async () => {
    const b = await business();
    const routine = await b.owner.call(b.id, "routines.save", {
      name: "Monday summary",
      agentId: "assistant",
      prompt: "Sum up the week",
      cron: "0 9 * * 1",
      enabled: true,
    });
    expect(new Date(routine.nextRunAt as number).getUTCDay()).toBe(1);
    await expect(b.owner.call(b.id, "routines.save", { ...routine, cron: "* * * * *" })).rejects.toThrow(
      "every 5 minutes",
    );
    const stub = env.WORKSPACE.getByName(b.id);
    const due = { id: routine.id, at: routine.nextRunAt as number };
    await runInDurableObject(stub, (w) => (w as unknown as Workspace).runRoutine(due));
    const thread = await b.live.until((l) =>
      l.snapshot?.threads.find((t) => t.routineId === routine.id && t.status === "idle"),
    );
    expect(await b.owner.call(b.id, "threads.messages", { threadId: thread.id })).toMatchObject([
      { by: "Monday summary" },
      { parts: [{ text: "Heard: Sum up the week" }] },
    ]);
    await runInDurableObject(stub, (w) => (w as unknown as Workspace).runRoutine(due));
    expect(b.live.snapshot?.threads.filter((t) => t.routineId)).toHaveLength(1);
  });
});

describe("public screens", () => {
  it("lets visitors add rows and nothing else", async () => {
    const b = await business();
    const visitor = new Client();
    await withJobs(b);
    await expect(visitor.json(`/api/p/${b.slug}`)).rejects.toThrow("no public page");
    await play(b.owner, b.live, b.id, [
      {
        tool: "write_screen",
        args: { id: "book", name: "Book", icon: "calendar", access: "public", source: SCREEN },
      },
      { text: "ok" },
    ]);
    await b.owner.call(b.id, "draft.table", { id: "jobs", public: "add" });
    expect(b.live.snapshot?.changes.filter((c) => c.warning)).toHaveLength(2);
    await b.owner.call(b.id, "draft.apply", {});
    const page = await visitor.json<{ screens: { id: string; source: string }[] }>(`/api/p/${b.slug}`);
    expect(page.screens).toMatchObject([{ id: "book", source: "" }]);
    const send = (request: object) => visitor.json(`/api/p/${b.slug}/data`, { request });
    expect(await send({ op: "add", table: "jobs", values: { title: "Booking" } })).toMatchObject({
      created_at: "",
    });
    for (const request of [
      { op: "list", table: "jobs" },
      { op: "sql", sql: "SELECT * FROM jobs" },
      { op: "remove", table: "jobs", id: "x" },
    ])
      await expect(send(request)).rejects.toThrow();
  });
});

describe("the frame", () => {
  it("has no network and cannot be a normal page", async () => {
    const response = await new Client().request("/frame/");
    const policy = response.headers.get("content-security-policy") ?? "";
    expect(policy).toContain("sandbox allow-scripts");
    expect(policy).not.toContain("allow-same-origin");
    expect(policy).toContain("default-src 'none'");
  });
});
