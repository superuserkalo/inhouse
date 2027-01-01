import { describe, expect, it } from "vitest";
import { business, JOBS, join, play, withJobs } from "./client.ts";

const SCREEN = 'import { Page } from "@inhouse/kit"; export default () => <Page title="Jobs" />;';

describe("assistant", () => {
  it("builds tables and screens and hears about broken ones", async () => {
    const b = await business();
    b.live.check = (screen) =>
      screen === "bad" ? { ok: false, error: "x is not defined" } : { ok: true, text: "Jobs" };
    const { reply } = await play(b.owner, b.live, b.id, [
      { tool: "save_tables", args: { tables: [JOBS] } },
      { tool: "write_screen", args: { id: "jobs", name: "Jobs", icon: "wrench", source: SCREEN } },
      {
        tool: "write_screen",
        args: { id: "broken", name: "Broken", icon: "x", source: "export default () => <p>" },
      },
      { text: "Here is your app." },
    ]);
    expect(reply?.status).toBe("done");
    expect(reply?.parts).toMatchObject([
      { label: "Set up Jobs", status: "done" },
      { label: "Built Jobs", status: "done" },
      { label: "Built Broken", status: "failed" },
      { type: "text", text: "Here is your app." },
    ]);
    expect(b.live.snapshot?.draft?.screens.map((s) => s.id)).toEqual(["jobs"]);
    expect(b.live.snapshot?.live.screens).toEqual([]);
  });

  it("asks before it changes live rows and continues after the answer", async () => {
    const b = await business();
    await withJobs(b);
    const script = [
      { tool: "add_rows", args: { table: "jobs", rows: [{ title: "New bike", price: 900 }] } },
      { text: "never reached" },
    ];
    const { threadId, reply } = await play(b.owner, b.live, b.id, script);
    expect(reply?.parts.map((p) => p.type).sort()).toEqual(["approval", "step"]);
    const approval = b.live.snapshot?.approvals[0];
    expect(approval).toMatchObject({
      title: "Add 1 job",
      status: "waiting",
      preview: [{ label: "New bike", value: "Price: 900" }],
    });
    expect(b.live.snapshot?.threads.find((t) => t.id === threadId)?.status).toBe("waiting");
    const count = async () => (await b.owner.data(b.id, "live", { op: "list", table: "jobs" })).total;
    expect(await count()).toBe(0);

    const seen = b.live.events.length;
    await b.owner.call(b.id, "approvals.decide", { id: approval?.id as string, decision: "always" });
    await expect(
      b.owner.call(b.id, "approvals.decide", { id: approval?.id as string, decision: "once" }),
    ).rejects.toThrow("already decided");
    expect(await count()).toBe(1);
    await b.live.idle(threadId, seen);
    const messages = await b.owner.call(b.id, "threads.messages", { threadId });
    expect(JSON.stringify(messages.at(-1))).toContain("was allowed. Result: Done.");

    await play(b.owner, b.live, b.id, script);
    expect(await count()).toBe(2);
    await b.owner.call(b.id, "rules.remove", { id: "rows.add:jobs" });
    await play(b.owner, b.live, b.id, script);
    expect(await count()).toBe(2);
  });

  it("does nothing when declined and refuses impossible changes before asking", async () => {
    const b = await business();
    await withJobs(b);
    const { reply } = await play(b.owner, b.live, b.id, [
      { tool: "add_rows", args: { table: "jobs", rows: [{ title: "x", price: "a lot" }] } },
      { text: "ok" },
    ]);
    expect(reply?.parts[0]).toMatchObject({ status: "failed", detail: "Price must be a number." });
    expect(b.live.snapshot?.approvals).toHaveLength(0);
    await play(b.owner, b.live, b.id, [
      { tool: "add_rows", args: { table: "jobs", rows: [{ title: "x" }] } },
    ]);
    await b.owner.call(b.id, "approvals.decide", {
      id: b.live.snapshot?.approvals[0]?.id as string,
      decision: "decline",
    });
    expect((await b.owner.data(b.id, "live", { op: "list", table: "jobs" })).total).toBe(0);
  });

  it("gives members data but no building, and hides other people's chats", async () => {
    const b = await business();
    await withJobs(b);
    await b.owner.data(b.id, "live", { op: "add", table: "jobs", values: { title: "One" } });
    const member = await join(b.owner, b.id, "member", "moe@example.com");
    const live = await member.socket(b.id);
    await live.until((l) => l.snapshot);
    expect(live.snapshot?.threads).toEqual([]);
    const { reply } = await play(member, live, b.id, [
      { tool: "save_tables", args: { tables: [JOBS] } },
      { tool: "query", args: { sql: "SELECT title FROM jobs" } },
      { tool: "add_rows", args: { table: "jobs", rows: [{ title: "Two" }] } },
    ]);
    expect(reply?.parts[0]).toMatchObject({ status: "failed" });
    expect(reply?.parts[1]).toMatchObject({ label: "Looked at the data", status: "done" });
    const id = live.snapshot?.approvals[0]?.id as string;
    await expect(member.call(b.id, "approvals.decide", { id, decision: "always" })).rejects.toThrow(
      "Ask an admin",
    );
    await member.call(b.id, "approvals.decide", { id, decision: "once" });
    expect((await member.data(b.id, "live", { op: "list", table: "jobs" })).total).toBe(2);
  });

  it("reads websites and refuses private addresses", async () => {
    const b = await business();
    const { reply } = await play(b.owner, b.live, b.id, [
      { tool: "read_website", args: { url: "shop.example.com" } },
      { tool: "read_website", args: { url: "http://127.0.0.1/admin" } },
      { text: "ok" },
    ]);
    expect(reply?.parts).toMatchObject([
      { label: "Read shop.example.com", status: "done" },
      { status: "failed", detail: '"http://127.0.0.1/admin" is not a public web address.' },
      {},
    ]);
  });
});
