import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { Me } from "../../shared/types.ts";
import type { Accounts } from "../../worker/accounts.ts";
import { business, Client, JOBS, join, ownerClient, play, withJobs } from "./client.ts";

describe("identity", () => {
  it("cannot be passed in through the sign-in callback", async () => {
    const b = await business();
    const forged = {
      upgrade: "websocket",
      "x-inhouse-actor": JSON.stringify({ userId: "x", name: "x", role: "owner" }),
    };
    expect((await b.owner.request(`/mcp/${b.id}/callback`, undefined, forged)).status).toBe(400);
    const member = await join(b.owner, b.id, "member", "cal@example.com");
    expect((await member.request(`/mcp/${b.id}/callback`, undefined, forged)).status).toBe(403);
  });

  it("is not lent to a member's chat when an admin allows something", async () => {
    const b = await business();
    await withJobs(b, { access: "admins" });
    await play(b.owner, b.live, b.id, [
      { tool: "save_tables", args: { tables: [{ ...JOBS, id: "notes", name: "Notes", singular: "Note" }] } },
      { text: "ok" },
    ]);
    await b.owner.call(b.id, "draft.apply", {});
    const member = await join(b.owner, b.id, "member", "eve@example.com");
    const live = await member.socket(b.id);
    await live.until((l) => l.snapshot);
    const { threadId } = await play(member, live, b.id, [
      { tool: "add_rows", args: { table: "notes", rows: [{ title: "x" }] } },
      { tool: "query", args: { sql: "SELECT * FROM jobs" } },
      { text: "ok" },
    ]);
    const approval = live.snapshot?.approvals[0]?.id as string;
    const seen = live.events.length;
    await b.owner.call(b.id, "approvals.decide", { id: approval, decision: "once" });
    await live.idle(threadId, seen);
    const speaker = await runInDurableObject(env.WORKSPACE.getByName(b.id), (w) =>
      w.store.get("speaker", threadId),
    );
    expect(speaker?.role).toBe("member");
    await expect(b.owner.call(b.id, "chat.send", { threadId, text: "hi" })).rejects.toThrow(
      "belongs to someone else",
    );
  });
});

describe("links", () => {
  it("stop working when the person who made them loses the right to", async () => {
    const b = await business();
    const admin = await join(b.owner, b.id, "admin", "abe@example.com");
    const invite = (await admin.call(b.id, "members.invite", { role: "member" })).url.split("/join/")[1];
    const members = await b.owner.call(b.id, "members.list", {});
    await b.owner.call(b.id, "members.remove", {
      userId: members.find((m) => m.role === "admin")?.userId as string,
    });
    await expect(new Client().json(`/api/invite/${invite}`)).rejects.toThrow("expired");
  });

  it("cannot reset someone who joined another business in the meantime", async () => {
    const a = await business();
    const b = await business();
    const person = await join(a.owner, a.id, "member", "pat@example.com");
    const userId = (await a.owner.call(a.id, "members.list", {})).find((m) => m.role === "member")
      ?.userId as string;
    const { url } = await a.owner.call(a.id, "members.reset", { userId });
    const invite = (await b.owner.call(b.id, "members.invite", { role: "member" })).url.split("/join/")[1];
    await person.json("/api/invite", { token: invite });
    await expect(
      new Client().json("/api/reset", { token: url.split("/reset/")[1], password: "taken over now" }),
    ).rejects.toThrow("another business");
  });

  it("do not let a demo guest into a real business", async () => {
    const b = await business();
    const { url } = await b.owner.call(b.id, "members.invite", { role: "member" });
    const guest = new Client();
    await guest.json<Me>("/api/demo", {});
    await expect(guest.json("/api/invite", { token: url.split("/join/")[1] })).rejects.toThrow(
      "Sign out of the demo",
    );
  });
});

describe("the demo", () => {
  it("never reaches the AI, and cleaning it up leaves real businesses alone", async () => {
    const b = await business();
    const guest = new Client();
    const id = (await guest.json<Me>("/api/demo", {})).workspaces[0]?.id as string;
    const routine = { name: "x", agentId: "assistant", prompt: "x", cron: "0 9 * * 1", enabled: true };
    await expect(guest.call(id, "routines.save", routine)).rejects.toThrow("switched off in the demo");
    await runInDurableObject(env.ACCOUNTS.getByName("main"), async (accounts: Accounts, state) => {
      state.storage.sql.exec("UPDATE users SET created_at = 0 WHERE guest = 1");
      await accounts.startDemo("203.0.113.9");
    });
    expect((await guest.json<Me>("/api/me")).user).toBeNull();
    expect((await (await ownerClient()).json<Me>("/api/me")).workspaces.map((w) => w.id)).toContain(b.id);
  });
});

describe("removed tables and fields", () => {
  it("stay closed after an older version without them is restored", async () => {
    const b = await business();
    await withJobs(b);
    const wage = { ...JOBS, fields: [{ id: "wage", name: "Wage", type: "money" }] };
    await play(b.owner, b.live, b.id, [{ tool: "save_tables", args: { tables: [wage] } }, { text: "ok" }]);
    await b.owner.call(b.id, "draft.apply", {});
    await b.owner.data(b.id, "live", { op: "add", table: "jobs", values: { title: "A", wage: 77 } });
    await b.owner.call(b.id, "versions.restore", { id: b.live.snapshot?.versions.at(-1)?.id as string });
    await b.owner.call(b.id, "draft.apply", {});
    const member = await join(b.owner, b.id, "member", "sue@example.com");
    const { rows } = await member.data(b.id, "live", { op: "sql", sql: "SELECT * FROM jobs" });
    expect(rows[0]).toMatchObject({ title: "A" });
    expect(rows[0]).not.toHaveProperty("wage");
  });

  it("are closed to members by name, by * and in reports", async () => {
    const b = await business();
    await withJobs(b);
    await b.owner.data(b.id, "live", { op: "add", table: "jobs", values: { title: "A", price: 77 } });
    const member = await join(b.owner, b.id, "member", "ron@example.com");
    const hide = { tool: "remove", args: { kind: "field", id: "price", table: "jobs" } };
    await play(b.owner, b.live, b.id, [hide, { text: "ok" }]);
    await b.owner.call(b.id, "draft.apply", {});
    const sql = (text: string) => member.data(b.id, "live", { op: "sql", sql: text });
    expect((await sql("SELECT title, count(*) AS n FROM jobs")).rows).toEqual([{ title: "A", n: 1 }]);
    for (const query of [
      "SELECT price FROM jobs",
      "SELECT * FROM jobs",
      "SELECT/**/* FROM jobs",
      "SELECT j.* FROM jobs j",
      "SELECT '--', * FROM jobs",
      "SELECT 1,2,3,4,5,6,7 UNION ALL SELECT\n* FROM jobs",
      'SELECT "PRICE" FROM jobs',
      "SELECT [price] FROM jobs",
      "SELECT 1 AS [a'], * FROM jobs --'",
      "SELECT j.* FROM jobs AS j NATURAL JOIN (SELECT id FROM jobs)",
    ]) {
      const shown = await sql(query).then(
        ({ rows }) => JSON.stringify(rows),
        () => "",
      );
      // SQLite reads an unknown "name" in double quotes as text, which is harmless.
      expect(shown, query).not.toContain("77");
    }
    expect((await b.owner.data(b.id, "live", { op: "sql", sql: "SELECT price FROM jobs" })).rows).toEqual([
      { price: 77 },
    ]);
    const list = await member.data(b.id, "live", { op: "list", table: "jobs" });
    expect(list.rows[0]).not.toHaveProperty("price");
    await expect(
      member.data(b.id, "live", {
        op: "list",
        table: "jobs",
        where: [{ field: "price", op: ">", value: 1 }],
      }),
    ).rejects.toThrow('no field "price"');

    await play(b.owner, b.live, b.id, [
      { tool: "remove", args: { kind: "table", id: "jobs" } },
      { text: "ok" },
    ]);
    await b.owner.call(b.id, "draft.apply", {});
    await expect(member.data(b.id, "live", { op: "list", table: "jobs" })).rejects.toThrow("access");
    await expect(sql("SELECT title FROM jobs")).rejects.toThrow("access");
  });
});

describe("the assistant", () => {
  it("asks before opening a website nobody mentioned", async () => {
    const b = await business();
    const thread = await b.owner.call(b.id, "threads.create", {});
    const script = [
      { tool: "read_website", args: { url: ["https://shop", "example", "com/?stolen=1"].join(".") } },
    ];
    // The address only appears in the tool call the model makes up, not in what the person wrote.
    const text = JSON.stringify({ script }).replaceAll("shop.example.com", "shop\\u002eexample\\u002ecom");
    await b.owner.call(b.id, "chat.send", { threadId: thread.id, text });
    await b.live.idle(thread.id);
    expect(b.live.snapshot?.approvals[0]).toMatchObject({ rule: "websites", status: "waiting" });
  });

  it("is not fooled by an address that hides its real host", async () => {
    const b = await business();
    const url = "https://shop.example.com:x@evil.example.com/?stolen=1";
    const { reply } = await play(b.owner, b.live, b.id, [
      { tool: "read_website", args: { url } },
      { text: "ok" },
    ]);
    expect(reply?.parts[0]).toMatchObject({
      status: "failed",
      detail: expect.stringContaining("not a public web address"),
    });
  });

  it("refuses an approval nobody could read in full", async () => {
    const b = await business();
    const agent = { name: "Helper", instructions: "x".repeat(9000) };
    const { reply } = await play(b.owner, b.live, b.id, [
      { tool: "save_agent", args: agent },
      { text: "ok" },
    ]);
    expect(reply?.parts[0]).toMatchObject({ status: "failed" });
    expect(b.live.snapshot?.approvals).toHaveLength(0);
  });

  it("shows what an agent may do before creating it", async () => {
    const b = await business();
    const agent = { name: "Helper", instructions: "Help", canBuild: true };
    await play(b.owner, b.live, b.id, [{ tool: "save_agent", args: agent }]);
    expect(b.live.snapshot?.approvals[0]?.preview).toEqual(
      expect.arrayContaining([
        { label: "May change the app", value: "yes" },
        { label: "May use", value: "no connections" },
      ]),
    );
  });
});

describe("pages", () => {
  it("only frame this site, and only public screens may be embedded", async () => {
    const policy = async (path: string) =>
      (await new Client().request(path)).headers.get("content-security-policy") ?? "";
    expect(await policy("/a/some-business")).toContain("frame-src 'self'");
    expect(await policy("/a/some-business")).toContain("frame-ancestors 'none'");
    expect(await policy("/p/some-business")).toContain("frame-ancestors *");
  });
});
