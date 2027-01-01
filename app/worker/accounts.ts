import { DurableObject } from "cloudflare:workers";
import type { Actor, Me, Member, Role, User, WorkspaceSummary } from "../shared/types.ts";
import { DEFAULT_COLOR, snake } from "./blueprint.ts";
import { checkPassword, hashPassword, randomToken, sha256, shortId } from "./crypto.ts";
import { attempt, type Outcome, Problem } from "./errors.ts";

const DAY = 86_400_000;
const SESSION_DAYS = 30;

type UserRecord = { id: string; name: string; email: string; password: string; guest: number };

/** Everyone who can sign in to this installation and which businesses they belong to. */
export class Accounts extends DurableObject<Env> {
  private sql = this.ctx.storage.sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, guest INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, color TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS members (workspace_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, joined_at INTEGER NOT NULL, PRIMARY KEY (workspace_id, user_id));
      CREATE TABLE IF NOT EXISTS links (token TEXT PRIMARY KEY, kind TEXT NOT NULL, workspace_id TEXT, role TEXT, user_id TEXT, created_by TEXT NOT NULL, expires_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS attempts (key TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS attempts_key ON attempts (key, at);
    `);
  }

  async me(session: string | null): Promise<Me> {
    const user = await this.userFor(session);
    return {
      user,
      workspaces: user ? this.workspacesOf(user.id) : [],
      signups:
        this.env.SIGNUPS === "closed" || (this.hasUsers() && this.env.SIGNUPS !== "open")
          ? "invite"
          : this.hasUsers()
            ? "open"
            : "first",
      demo: this.env.DEMO === "on",
    };
  }

  signup(input: { name: string; email: string; password: string; invite?: string; ip: string }) {
    return attempt(async () => {
      const email = input.email.trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Problem("Enter a valid email address.");
      if (!input.name.trim()) throw new Problem("Enter your name.");
      if (this.env.SIGNUPS === "closed")
        throw new Problem("This installation does not accept accounts.", 403);
      checkStrength(input.password);
      this.limit(`signup:${input.ip}`, 10, DAY / 24);
      const invite = input.invite ? await this.link(input.invite, "invite") : null;
      if (!invite && this.hasUsers() && this.env.SIGNUPS !== "open")
        throw new Problem("You need an invite link to create an account here.", 403);
      if (this.sql.exec("SELECT 1 FROM users WHERE email = ?", email).toArray().length)
        throw new Problem("There is already an account with this email. Sign in instead.", 409);
      const id = shortId(16);
      this.sql.exec(
        "INSERT INTO users (id, name, email, password, created_at) VALUES (?, ?, ?, ?, ?)",
        id,
        input.name.trim().slice(0, 80),
        email,
        hashPassword(input.password),
        Date.now(),
      );
      if (invite) this.join(invite, id);
      return this.startSession(id);
    });
  }

  login(input: { email: string; password: string; ip: string }) {
    return attempt(async () => {
      const email = input.email.trim().toLowerCase();
      this.limit(`login:${email}`, 10, 15 * 60_000);
      this.limit(`login-ip:${input.ip}`, 50, 15 * 60_000);
      const user = this.sql
        .exec<UserRecord>("SELECT * FROM users WHERE email = ? AND guest = 0", email)
        .toArray()[0];
      // Hash either way, so the time taken does not reveal which emails have accounts.
      const correct = user
        ? checkPassword(input.password, user.password)
        : Boolean(hashPassword(input.password)) && false;
      if (!user || !correct) throw new Problem("That email and password do not match.", 401);
      this.sql.exec("DELETE FROM attempts WHERE key = ?", `login:${email}`);
      return this.startSession(user.id);
    });
  }

  async logout(session: string | null): Promise<void> {
    if (session) this.sql.exec("DELETE FROM sessions WHERE token = ?", await sha256(session));
  }

  reset(token: string, password: string) {
    return attempt(async () => {
      checkStrength(password);
      const link = await this.link(token, "reset");
      const userId = link.user_id as string;
      // Things may have changed since the link was made, so the same checks run again.
      const issuer = this.role(link.workspace_id as string, link.created_by);
      if (issuer !== "owner" && issuer !== "admin")
        throw new Problem("This link is no longer valid. Ask for a new one.", 403);
      this.checkMayReset(link.workspace_id as string, issuer, userId);
      this.sql.exec("UPDATE users SET password = ? WHERE id = ?", hashPassword(password), userId);
      this.sql.exec("DELETE FROM sessions WHERE user_id = ?", userId);
      this.sql.exec("DELETE FROM links WHERE token = ?", link.token);
      return this.startSession(userId);
    });
  }

  invite(token: string) {
    return attempt(async () => {
      const link = await this.link(token, "invite");
      const workspace = this.workspace(link.workspace_id as string);
      if (!workspace) throw new Problem("This business no longer exists.", 404);
      return { workspace: workspace.name, role: link.role as Role };
    });
  }

  acceptInvite(session: string | null, token: string) {
    return attempt(async () => {
      const user = await this.requireUser(session);
      if (user.guest) throw new Problem("Sign out of the demo first, then open this link again.", 403);
      this.join(await this.link(token, "invite"), user.id);
    });
  }

  createWorkspace(session: string | null, name: string): Promise<Outcome<WorkspaceSummary & { user: User }>> {
    return attempt(async () => {
      const user = await this.requireUser(session);
      if (user.guest) throw new Problem("The demo has one business. Deploy your own copy to add more.", 403);
      if (this.env.SIGNUPS !== "open" && user.id !== this.ownerId())
        throw new Problem("Only the person who owns this installation can add a business.", 403);
      return { ...this.insertWorkspace(user.id, name, "owner"), user };
    });
  }

  startDemo(ip: string) {
    return attempt(async () => {
      if (this.env.DEMO !== "on") throw new Problem("There is no demo here.", 404);
      this.limit(`demo:${ip}`, 6, DAY / 24);
      this.limit("demo", 1000, DAY);
      this.removeOldGuests();
      const id = shortId(16);
      this.sql.exec(
        "INSERT INTO users (id, name, email, password, guest, created_at) VALUES (?, 'You', ?, '', 1, ?)",
        id,
        `${id}@guest`,
        Date.now(),
      );
      return {
        session: await this.startSession(id, 1),
        userId: id,
        workspace: this.insertWorkspace(id, "Demo", "guest"),
      };
    });
  }

  /** Who this session is inside a workspace, or null when they do not belong to it. */
  async actor(session: string | null, workspaceId: string): Promise<Actor | null> {
    const user = await this.userFor(session);
    if (!user) return null;
    const role = this.role(workspaceId, user.id);
    return role && { userId: user.id, name: user.name, role };
  }

  /** The same person as they are now, or null when they no longer belong to the business. */
  refresh(workspaceId: string, actor: Actor): Actor | null {
    const role = this.role(workspaceId, actor.userId);
    return role && { ...actor, role };
  }

  workspaceBySlug(slug: string): string | null {
    return (
      this.sql.exec<{ id: string }>("SELECT id FROM workspaces WHERE slug = ?", slug).toArray()[0]?.id ?? null
    );
  }

  describeWorkspace(id: string, name: string, color: string): void {
    this.sql.exec("UPDATE workspaces SET name = ?, color = ? WHERE id = ?", name, color, id);
  }

  removeWorkspace(id: string): void {
    for (const table of ["members", "links"])
      this.sql.exec(`DELETE FROM ${table} WHERE workspace_id = ?`, id);
    this.sql.exec("DELETE FROM workspaces WHERE id = ?", id);
  }

  members(workspaceId: string): Member[] {
    return this.sql
      .exec<{ id: string; name: string; email: string; role: Role; joined_at: number }>(
        "SELECT u.id, u.name, u.email, m.role, m.joined_at FROM members m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? ORDER BY m.joined_at",
        workspaceId,
      )
      .toArray()
      .map((m) => ({ userId: m.id, name: m.name, email: m.email, role: m.role, joinedAt: m.joined_at }));
  }

  async createInvite(workspaceId: string, by: Actor, role: "admin" | "member"): Promise<string> {
    return this.createLink({ kind: "invite", workspaceId, role, by, days: 7 });
  }

  setRole(workspaceId: string, by: Actor, userId: string, role: "admin" | "member") {
    return attempt(() => {
      this.checkManages(workspaceId, by.role, userId);
      this.sql.exec(
        "UPDATE members SET role = ? WHERE workspace_id = ? AND user_id = ?",
        role,
        workspaceId,
        userId,
      );
      if (role === "member") this.revokeLinks(workspaceId, userId);
    });
  }

  removeMember(workspaceId: string, by: Actor, userId: string) {
    return attempt(() => {
      this.checkManages(workspaceId, by.role, userId);
      this.sql.exec("DELETE FROM members WHERE workspace_id = ? AND user_id = ?", workspaceId, userId);
      this.revokeLinks(workspaceId, userId);
    });
  }

  createReset(workspaceId: string, by: Actor, userId: string) {
    return attempt(() => {
      this.checkMayReset(workspaceId, by.role, userId);
      return this.createLink({ kind: "reset", workspaceId, userId, by, days: 1 });
    });
  }

  /** Encrypts saved API keys when no APP_SECRET is set. */
  fallbackSecret(): string {
    const existing = this.ctx.storage.kv.get<string>("secret");
    if (existing) return existing;
    const secret = randomToken();
    this.ctx.storage.kv.put("secret", secret);
    return secret;
  }

  /** A reset link signs in as that person everywhere, so they may not belong to any other business. */
  private checkMayReset(workspaceId: string, by: Actor["role"], userId: string): void {
    this.checkManages(workspaceId, by, userId);
    const elsewhere = this.sql
      .exec("SELECT 1 FROM members WHERE user_id = ? AND workspace_id <> ?", userId, workspaceId)
      .toArray().length;
    if (elsewhere)
      throw new Problem(
        "This person also belongs to another business here, so only they can change their password.",
        403,
      );
  }

  /** Invites and resets made by someone stop working when they lose the right to make them. */
  private revokeLinks(workspaceId: string, userId: string): void {
    this.sql.exec(
      "DELETE FROM links WHERE workspace_id = ? AND (created_by = ? OR user_id = ?)",
      workspaceId,
      userId,
      userId,
    );
  }

  private checkManages(workspaceId: string, by: Actor["role"], userId: string): void {
    const role = this.role(workspaceId, userId);
    if (!role) throw new Problem("This person is not on the team.", 404);
    if (role === "owner") throw new Problem("The owner cannot be changed.", 403);
    if (role === "admin" && by !== "owner") throw new Problem("Only the owner can change an admin.", 403);
  }

  private insertWorkspace(userId: string, name: string, role: Role): WorkspaceSummary {
    const id = shortId(16);
    const slug = `${snake(name, "b").replaceAll("_", "-")}-${shortId(6)}`;
    const color = DEFAULT_COLOR;
    this.sql.exec("INSERT INTO workspaces VALUES (?, ?, ?, ?, ?)", id, slug, name, color, Date.now());
    this.sql.exec("INSERT INTO members VALUES (?, ?, ?, ?)", id, userId, role, Date.now());
    return { id, slug, name, color, role };
  }

  private workspacesOf(userId: string): WorkspaceSummary[] {
    return this.sql
      .exec<{ id: string; slug: string; name: string; color: string; role: Role }>(
        "SELECT w.id, w.slug, w.name, w.color, m.role FROM members m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = ? ORDER BY w.created_at",
        userId,
      )
      .toArray();
  }

  private workspace(id: string) {
    return this.sql.exec<{ name: string }>("SELECT name FROM workspaces WHERE id = ?", id).toArray()[0];
  }

  private role(workspaceId: string, userId: string): Role | null {
    return (
      this.sql
        .exec<{ role: Role }>(
          "SELECT role FROM members WHERE workspace_id = ? AND user_id = ?",
          workspaceId,
          userId,
        )
        .toArray()[0]?.role ?? null
    );
  }

  private hasUsers = () => this.sql.exec("SELECT 1 FROM users WHERE guest = 0 LIMIT 1").toArray().length > 0;

  private ownerId(): string | undefined {
    return this.sql
      .exec<{ id: string }>("SELECT id FROM users WHERE guest = 0 ORDER BY created_at, rowid LIMIT 1")
      .toArray()[0]?.id;
  }

  private async userFor(session: string | null): Promise<User | null> {
    if (!session) return null;
    const user = this.sql
      .exec<UserRecord>(
        "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?",
        await sha256(session),
        Date.now(),
      )
      .toArray()[0];
    return user
      ? { id: user.id, name: user.name, email: user.guest ? "" : user.email, guest: Boolean(user.guest) }
      : null;
  }

  private async requireUser(session: string | null): Promise<User> {
    const user = await this.userFor(session);
    if (!user) throw new Problem("Sign in first.", 401);
    return user;
  }

  private async startSession(userId: string, days = SESSION_DAYS): Promise<{ token: string; days: number }> {
    const token = randomToken();
    this.sql.exec("DELETE FROM sessions WHERE expires_at < ?", Date.now());
    this.sql.exec(
      "INSERT INTO sessions VALUES (?, ?, ?)",
      await sha256(token),
      userId,
      Date.now() + days * DAY,
    );
    return { token, days };
  }

  private async createLink(link: {
    kind: "invite" | "reset";
    workspaceId: string;
    role?: string;
    userId?: string;
    by: Actor;
    days: number;
  }) {
    const token = randomToken();
    this.sql.exec(
      "INSERT INTO links VALUES (?, ?, ?, ?, ?, ?, ?)",
      await sha256(token),
      link.kind,
      link.workspaceId,
      link.role ?? null,
      link.userId ?? null,
      link.by.userId,
      Date.now() + link.days * DAY,
    );
    return token;
  }

  private async link(token: string, kind: "invite" | "reset") {
    const link = this.sql
      .exec<{
        token: string;
        workspace_id: string;
        role: string | null;
        user_id: string | null;
        created_by: string;
      }>(
        "SELECT * FROM links WHERE token = ? AND kind = ? AND expires_at > ?",
        await sha256(token),
        kind,
        Date.now(),
      )
      .toArray()[0];
    if (!link) throw new Problem("This link has expired or was already used. Ask for a new one.", 404);
    return link;
  }

  private join(
    link: { token: string; workspace_id: string | null; role: string | null },
    userId: string,
  ): void {
    this.sql.exec(
      "INSERT OR IGNORE INTO members VALUES (?, ?, ?, ?)",
      link.workspace_id,
      userId,
      link.role,
      Date.now(),
    );
    this.sql.exec("DELETE FROM links WHERE token = ?", link.token);
  }

  private limit(key: string, most: number, windowMs: number): void {
    const since = Date.now() - windowMs;
    this.sql.exec("DELETE FROM attempts WHERE at < ?", Date.now() - DAY);
    const count = this.sql
      .exec<{ n: number }>("SELECT count(*) AS n FROM attempts WHERE key = ? AND at > ?", key, since)
      .one().n;
    if (count >= most) throw new Problem("Too many tries. Wait a few minutes and try again.", 429);
    this.sql.exec("INSERT INTO attempts VALUES (?, ?)", key, Date.now());
  }

  private removeOldGuests(): void {
    const old = this.sql
      .exec<{ id: string }>("SELECT id FROM users WHERE guest = 1 AND created_at < ?", Date.now() - DAY)
      .toArray();
    for (const { id } of old) {
      for (const { id: workspace, role } of this.workspacesOf(id))
        if (role === "guest") this.removeWorkspace(workspace);
      this.sql.exec("DELETE FROM members WHERE user_id = ?", id);
      this.sql.exec("DELETE FROM sessions WHERE user_id = ?", id);
      this.sql.exec("DELETE FROM users WHERE id = ?", id);
    }
  }
}

function checkStrength(password: string): void {
  if (password.length < 10) throw new Problem("Use a password with at least 10 characters.");
  if (password.length > 200) throw new Problem("Use a password with at most 200 characters.");
}
