import { describe, expect, it } from "vitest";
import { business, JOBS, join, play, withJobs } from "./client.ts";

const _SCREEN = 'import { Page } from "@inhouse/kit"; export default () => <Page title="Jobs" />;';

describe("data", () => {
  it("adds, changes, finds and removes rows", async () => {
    const b = await business();
    await withJobs(b);
    const add = (title: string, price: number) =>
      b.owner.data(b.id, "live", { op: "add", table: "jobs", values: { title, price, paid: price > 10 } });
    const first = await add("Brakes 100%", 40);
    await add("Chain", 5);
    expect(first).toMatchObject({ title: "Brakes 100%", price: 40, paid: true });
    await b.owner.data(b.id, "live", {
      op: "update",
      table: "jobs",
      id: first.id,
      values: { status: "done" },
    });
    const found = await b.owner.data(b.id, "live", {
      op: "list",
      table: "jobs",
      where: [
        { field: "price", op: ">", value: 10 },
        { field: "paid", op: "=", value: true },
      ],
      search: "0%",
      order: [{ field: "price", direction: "desc" }],
    });
    expect(found).toMatchObject({ total: 1, rows: [{ status: "Done" }] });
    await b.owner.data(b.id, "live", { op: "remove", table: "jobs", id: first.id });
    expect(await b.owner.data(b.id, "live", { op: "get", table: "jobs", id: first.id })).toBeNull();
    await expect(add("", 1)).rejects.toThrow("Title is required.");
    await expect(b.owner.data(b.id, "live", { op: "list", table: "nope" })).rejects.toThrow(
      'There is no table "nope". Tables: jobs.',
    );
  });

  it("runs reports that can never change anything", async () => {
    const b = await business();
    await withJobs(b);
    await b.owner.data(b.id, "live", { op: "add", table: "jobs", values: { title: "Keep me" } });
    for (const sql of [
      "DELETE FROM jobs",
      "WITH x AS (SELECT 1) UPDATE jobs SET title = 'gone'",
      "SELECT 1; DELETE FROM jobs",
      "DELETE FROM jobs RETURNING *",
      "DROP TABLE jobs",
    ])
      await b.owner.data(b.id, "live", { op: "sql", sql }).catch(() => {});
    const { rows } = await b.owner.data(b.id, "live", { op: "sql", sql: "SELECT title FROM jobs" });
    expect(rows).toEqual([{ title: "Keep me" }]);
  });

  it("keeps admin tables from members, also in reports", async () => {
    const b = await business();
    await withJobs(b, { access: "admins" });
    const member = await join(b.owner, b.id, "member", "max@example.com");
    for (const request of [
      { op: "list", table: "jobs" },
      { op: "sql", sql: 'SELECT * FROM "JOBS"' },
      { op: "add", table: "jobs", values: { title: "x" } },
    ] as const)
      await expect(member.data(b.id, "live", request)).rejects.toThrow("access");
    await expect(member.data(b.id, "draft", { op: "sql", sql: "SELECT 1" })).rejects.toThrow("Ask an admin");
    const live = await member.socket(b.id);
    const snapshot = await live.until((l) => l.snapshot);
    expect(snapshot).toMatchObject({ draft: null, connections: [], model: null, live: { tables: [] } });
  });
});

describe("draft", () => {
  it("never touches live rows until it is applied", async () => {
    const b = await business();
    await withJobs(b);
    await b.owner.data(b.id, "live", { op: "add", table: "jobs", values: { title: "Real" } });
    const copy = await b.owner.data(b.id, "draft", { op: "list", table: "jobs" });
    expect(copy.rows.map((r) => r.title)).toEqual(["Real"]);
    await b.owner.data(b.id, "draft", { op: "remove", table: "jobs", id: copy.rows[0]?.id as string });
    expect((await b.owner.data(b.id, "live", { op: "list", table: "jobs" })).total).toBe(1);
  });

  it("moves imported rows to live and leaves examples behind", async () => {
    const b = await business();
    const { messages } = await play(
      b.owner,
      b.live,
      b.id,
      [
        {
          tool: "save_tables",
          args: { tables: [{ ...JOBS, id: "customers", name: "Customers", singular: "Customer" }] },
        },
        {
          tool: "save_tables",
          args: { tables: [{ ...JOBS, id: "ideas", name: "Ideas", singular: "Idea" }] },
        },
        {
          tool: "reshape_rows",
          args: {
            sql: "INSERT INTO customers (id, created_at, updated_at, title) SELECT lower(hex(randomblob(6))), datetime('now'), datetime('now'), customer FROM orders GROUP BY customer",
            fills: ["customers"],
          },
        },
        { tool: "add_example_rows", args: { tables: [{ table: "ideas", rows: [{ title: "Example" }] }] } },
        { text: "Done" },
      ],
      [
        {
          name: "orders.csv",
          columns: ["Customer", "Price"],
          rows: [
            ["Ann", 3],
            ["Ann", 4],
            ["Bo", 5],
          ],
        },
      ],
    );
    expect(messages[0]?.parts[1]).toMatchObject({
      type: "step",
      label: 'orders.csv: 3 rows, imported as the draft table "orders"',
    });
    expect(b.live.snapshot?.changes.map((c) => c.label)).toEqual(
      expect.arrayContaining([
        "3 rows in Orders",
        "2 rows in Customers",
        "Starts empty: Ideas. Example rows stay in the draft.",
      ]),
    );
    const version = await b.owner.call(b.id, "draft.apply", { note: "Go" });
    expect(version).toMatchObject({ number: 1, note: "Go" });
    const total = async (table: string) => (await b.owner.data(b.id, "live", { op: "list", table })).total;
    expect([await total("orders"), await total("customers"), await total("ideas")]).toEqual([3, 2, 0]);
    await expect(b.owner.call(b.id, "draft.apply", {})).rejects.toThrow("nothing to apply");
  });

  it("restores an old version without losing rows", async () => {
    const b = await business();
    await withJobs(b);
    await b.owner.data(b.id, "live", { op: "add", table: "jobs", values: { title: "Kept", price: 9 } });
    await play(b.owner, b.live, b.id, [
      { tool: "remove", args: { kind: "field", id: "price", table: "jobs" } },
      { text: "ok" },
    ]);
    await b.owner.call(b.id, "draft.apply", {});
    const first = b.live.snapshot?.versions.at(-1)?.id as string;
    await b.owner.call(b.id, "versions.restore", { id: first });
    await b.owner.call(b.id, "draft.apply", {});
    expect((await b.owner.data(b.id, "live", { op: "list", table: "jobs" })).rows[0]?.price).toBe(9);
    const snapshot = await b.live.until((l) => l.snapshot?.liveVersion === 3 && l.snapshot);
    expect(snapshot.live.tables[0]?.fields.find((f) => f.id === "price")?.hidden).toBeFalsy();
  });
});
