import { beforeAll, describe, expect, it } from "vitest";
import type { Me } from "../../shared/types.ts";
import { business, Client, join, ownerClient } from "./client.ts";

describe("accounts", () => {
  let owner: Client;
  beforeAll(async () => {
    owner = await ownerClient();
  });

  it("lets only the first person sign up without an invite", async () => {
    await expect(new Client().signup("stranger@example.com")).rejects.toThrow("You need an invite link");
  });

  it("refuses a wrong password and says nothing about which part was wrong", async () => {
    const wrong = new Client().json("/api/login", { email: "owner@example.com", password: "nope nope nope" });
    const unknown = new Client().json("/api/login", { email: "who@example.com", password: "nope nope nope" });
    await expect(wrong).rejects.toThrow("That email and password do not match.");
    await expect(unknown).rejects.toThrow("That email and password do not match.");
  });

  it("refuses changes from another site and from a screen", async () => {
    for (const origin of ["https://evil.example", "null"]) {
      const response = await owner.request("/api/workspaces", { name: "X" }, { origin });
      expect(response.status).toBe(403);
    }
  });

  it("signs out", async () => {
    const client = await ownerClient();
    await client.json("/api/logout", {});
    expect((await client.json<Me>("/api/me")).user).toBeNull();
  });

  it("uses an invite once, with its role", async () => {
    const { id } = await business();
    const { url } = await owner.call(id, "members.invite", { role: "member" });
    const token = url.split("/join/")[1];
    expect(await new Client().json(`/api/invite/${token}`)).toMatchObject({ role: "member" });
    const member = new Client();
    await member.signup("mia@example.com", token);
    await expect(new Client().signup("second@example.com", token)).rejects.toThrow(
      "expired or was already used",
    );
    await expect(member.json("/api/workspaces", { name: "Mine" })).rejects.toThrow(
      "Only the person who owns",
    );
  });

  it("keeps businesses apart", async () => {
    const a = await business();
    const b = await business();
    const member = await join(a.owner, a.id, "member", "ned@example.com");
    await expect(member.data(b.id, "live", { op: "sql", sql: "SELECT 1" })).rejects.toThrow(
      "do not have access",
    );
    await expect(member.socket(b.id)).rejects.toThrow("401");
  });

  it("protects admins and owners from each other", async () => {
    const { id } = await business();
    const admin = await join(owner, id, "admin", "ada@example.com");
    const members = await admin.call(id, "members.list", {});
    const userId = (role: string) => members.find((m) => m.role === role)?.userId as string;
    await expect(admin.call(id, "members.remove", { userId: userId("owner") })).rejects.toThrow(
      "owner cannot be changed",
    );
    await expect(admin.call(id, "members.invite", { role: "admin" })).rejects.toThrow("Only the owner");
    await expect(admin.call(id, "workspace.remove", { confirmName: "x" })).rejects.toThrow("Only the owner");
    const { url } = await owner.call(id, "members.reset", { userId: userId("admin") });
    const fresh = new Client();
    await fresh.json("/api/reset", { token: url.split("/reset/")[1], password: "a new password" });
    await expect(admin.call(id, "members.list", {})).rejects.toThrow("signed out");
  });

  it("gives every demo visitor their own business without the assistant", async () => {
    const guest = new Client();
    const me = await guest.json<Me>("/api/demo", {});
    expect(me.user?.guest).toBe(true);
    const id = me.workspaces[0]?.id as string;
    const live = await guest.socket(id);
    const snapshot = await live.until((l) => l.snapshot);
    expect(snapshot.ai.ready).toBe(false);
    expect(snapshot.live.screens.length).toBeGreaterThan(2);
    expect(snapshot.threads).toMatchObject([{ createdBy: me.user?.id }]);
    const { rows } = await guest.data(id, "live", {
      op: "sql",
      sql: "SELECT CAST(julianday('now') - julianday(min(created_at)) AS INTEGER) AS oldest FROM repairs",
    });
    // Ten to twelve, depending on the time of day.
    expect(Math.abs((rows[0]?.oldest as number) - 11)).toBeLessThanOrEqual(1);
    await expect(guest.call(id, "model.save", { provider: "cloudflare", model: "x" })).rejects.toThrow(
      "switched off in the demo",
    );
  });
});
