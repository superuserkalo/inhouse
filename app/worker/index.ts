import { type Context, Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { Actor, Method } from "../shared/types.ts";
import demo from "../templates/demo.json";
import { canBuild } from "./access.ts";
import { firstIssue } from "./blueprint.ts";
import { Problem, settle } from "./errors.ts";
import { dataSchema } from "./methods.ts";
import { workspaceStub } from "./workspace.ts";

export { Accounts } from "./accounts.ts";
export { Data } from "./data.ts";
export { Workspace } from "./workspace.ts";

type App = { Bindings: Env };
type Ctx = Context<App>;

const COOKIE = "inhouse";
const api = new Hono<App>();

const accounts = (c: Ctx) => c.env.ACCOUNTS.getByName("main");
const session = (c: Ctx) => getCookie(c, COOKIE) ?? null;
const ip = (c: Ctx) => c.req.header("cf-connecting-ip") ?? "local";
const origin = (c: Ctx) => new URL(c.req.url).origin;

function remember(c: Ctx, { token, days }: { token: string; days: number }): void {
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: origin(c).startsWith("https:"),
    sameSite: "Lax",
    path: "/",
    maxAge: days * 86_400,
  });
}

async function read<T>(c: Ctx, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new Problem(firstIssue(parsed.error));
  return parsed.data;
}

async function member(c: Ctx): Promise<Actor> {
  const actor = await accounts(c).actor(session(c), c.req.param("id") as string);
  if (!actor) throw new Problem("You do not have access to this business, or you are signed out.", 401);
  return actor;
}

// Changes and sockets are only accepted from this site. Screens have the origin "null", so they never pass.
api.use(async (c, next) => {
  const changes = c.req.method !== "GET" && c.req.method !== "HEAD";
  const socket = c.req.header("upgrade")?.toLowerCase() === "websocket";
  if ((changes || socket) && c.req.header("origin") !== origin(c)) throw new Problem("Wrong origin.", 403);
  await next();
  if (!socket) c.header("cache-control", "no-store");
});

api.get("/me", async (c) => c.json(await accounts(c).me(session(c))));

const account = z.object({ email: z.string().max(200), password: z.string().max(1000) });

api.post("/signup", async (c) => {
  const input = await read(
    c,
    account.extend({ name: z.string().max(200), invite: z.string().max(200).optional() }),
  );
  const started = settle(await accounts(c).signup({ ...input, ip: ip(c) }));
  remember(c, started);
  return c.json(await accounts(c).me(started.token));
});

api.post("/login", async (c) => {
  const started = settle(await accounts(c).login({ ...(await read(c, account)), ip: ip(c) }));
  remember(c, started);
  return c.json(await accounts(c).me(started.token));
});

api.post("/logout", async (c) => {
  await accounts(c).logout(session(c));
  remember(c, { token: "", days: 0 });
  return c.json(await accounts(c).me(null));
});

api.post("/reset", async (c) => {
  const { token, password } = await read(
    c,
    z.object({ token: z.string().max(200), password: z.string().max(1000) }),
  );
  const started = settle(await accounts(c).reset(token, password));
  remember(c, started);
  return c.json(await accounts(c).me(started.token));
});

api.get("/invite/:token", async (c) => c.json(settle(await accounts(c).invite(c.req.param("token")))));

api.post("/invite", async (c) => {
  const { token } = await read(c, z.object({ token: z.string().max(200) }));
  settle(await accounts(c).acceptInvite(session(c), token));
  return c.json(await accounts(c).me(session(c)));
});

api.post("/demo", async (c) => {
  const started = settle(await accounts(c).startDemo(ip(c)));
  const { id, slug } = started.workspace;
  const workspace = await workspaceStub(c.env, id);
  await workspace.setup({ id, slug, demo: true }, {});
  await workspace.seed(demo as Parameters<typeof workspace.seed>[0], started.userId);
  await accounts(c).describeWorkspace(id, demo.blueprint.app.name, demo.blueprint.app.color);
  remember(c, started.session);
  return c.json(await accounts(c).me(started.session.token));
});

api.post("/workspaces", async (c) => {
  const { name } = await read(c, z.object({ name: z.string().trim().max(60).optional() }));
  const { user: _, ...created } = settle(
    await accounts(c).createWorkspace(session(c), name || "My business"),
  );
  const place = c.req.raw.cf;
  const workspace = await workspaceStub(c.env, created.id);
  await workspace.setup(
    { id: created.id, slug: created.slug, demo: false },
    {
      name: created.name,
      timezone: typeof place?.timezone === "string" ? place.timezone : "UTC",
      currency: currencyOf(String(place?.country ?? "")),
    },
  );
  return c.json(created);
});

api.get("/w/:id/socket", async (c) => {
  const actor = await member(c);
  const request = new Request(c.req.raw);
  request.headers.set("x-inhouse-actor", JSON.stringify(actor));
  return (await workspaceStub(c.env, c.req.param("id"))).fetch(request);
});

api.post("/w/:id/call", async (c) => {
  const actor = await member(c);
  const { method, args } = await read(c, z.object({ method: z.string().max(40), args: z.unknown() }));
  const workspace = await workspaceStub(c.env, c.req.param("id"));
  return c.json(settle(await workspace.call(method as Method, args, actor, origin(c))) as object | null);
});

api.post("/w/:id/data", async (c) => {
  const actor = await member(c);
  const { target, request } = await read(
    c,
    z.object({ target: z.enum(["draft", "live"]), request: dataSchema }),
  );
  const workspace = await workspaceStub(c.env, c.req.param("id"));
  return c.json(settle(await workspace.runData(actor, target, request)) as object | null);
});

async function publicWorkspace(c: Ctx) {
  const id = await accounts(c).workspaceBySlug(c.req.param("slug") as string);
  if (!id) throw new Problem("There is no public page here.", 404);
  return workspaceStub(c.env, id);
}

api.get("/p/:slug", async (c) => c.json(settle(await (await publicWorkspace(c)).publicApp())));

api.post("/p/:slug/data", async (c) => {
  const { request } = await read(c, z.object({ request: dataSchema }));
  return c.json(settle(await (await publicWorkspace(c)).publicData(ip(c), request)) as object | null);
});

api.notFound((c) => c.json({ error: "Not found." }, 404));

const app = new Hono<App>();
app.route("/api", api);

app.onError((error, c) => {
  if (error instanceof Problem) return c.json({ error: error.message }, error.status);
  console.error(error);
  return c.json({ error: "Something went wrong on our side. Try again." }, 500);
});

// Screens: a page with its own opaque origin and no network. See docs/security.md.
app.get("/frame/", (c) => {
  const own = origin(c);
  c.header(
    "content-security-policy",
    [
      "sandbox allow-scripts allow-forms allow-downloads",
      "default-src 'none'",
      `script-src ${own} 'unsafe-eval'`,
      `style-src ${own} 'unsafe-inline'`,
      `font-src ${own}`,
      "img-src data: blob:",
      "form-action 'none'",
      "base-uri 'none'",
    ].join("; "),
  );
  return c.html(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Screen</title><link rel="stylesheet" href="/frame/kit.css"></head><body><div id="root"></div><script src="/frame/kit.js" crossorigin></script></body></html>',
  );
});

app.get("/frame/*", async (c) => {
  const asset = await c.env.ASSETS.fetch(c.req.raw);
  const response = new Response(asset.body, asset);
  response.headers.set("access-control-allow-origin", "*");
  return response;
});

// Browsers fetch the manifest and icons without cookies. They only reveal the name, colour and icon.
app.get("/a/:id/manifest.webmanifest", async (c) => {
  const id = c.req.param("id");
  const { name, color, icon } = await (await workspaceStub(c.env, id)).installable();
  const icons = icon
    ? [192, 512].map((size) => ({
        src: `/a/${id}/icon-${size}.png`,
        sizes: `${size}x${size}`,
        type: "image/png",
        purpose: "any",
      }))
    : [{ src: "/favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }];
  return c.json(
    {
      id: `/a/${id}`,
      name,
      short_name: name,
      start_url: `/a/${id}`,
      scope: `/a/${id}`,
      display: "standalone",
      background_color: color,
      theme_color: color,
      icons,
    },
    200,
    { "content-type": "application/manifest+json" },
  );
});

app.get("/a/:id/:file{icon-(192|512)\\.png}", async (c) => {
  const { icon } = await (await workspaceStub(c.env, c.req.param("id"))).installable();
  const data = c.req.param("file").includes("512") ? icon?.png512 : icon?.png192;
  if (!data) return c.notFound();
  return c.body(
    Uint8Array.from(atob(data.split(",")[1] ?? ""), (x) => x.charCodeAt(0)),
    200,
    {
      "content-type": "image/png",
      "cache-control": "private, max-age=3600",
    },
  );
});

// Where an outside service sends the browser back to after signing in to an MCP server.
app.get("/mcp/:id/callback", async (c) => {
  if (!canBuild(await member(c))) throw new Problem("Ask an admin to do this.", 403);
  // Sockets trust `x-inhouse-actor`, so a browser must never be able to send either through here.
  if (c.req.header("upgrade")) throw new Problem("Not a page.", 400);
  const request = new Request(c.req.raw);
  request.headers.delete("x-inhouse-actor");
  return (await workspaceStub(c.env, c.req.param("id"))).fetch(request);
});

app.get("*", async (c) => {
  const asset = await c.env.ASSETS.fetch(c.req.raw);
  const page = new Response(asset.body, asset);
  const headers = pageHeaders(new URL(c.req.url));
  for (const [name, value] of Object.entries(headers)) page.headers.set(name, value);
  return page;
});

export default app;

/** `frame-src 'self'` also stops a screen from leaving by navigating its frame to another site. */
function pageHeaders({ host, pathname }: URL): Record<string, string> {
  // Public screens may be embedded in the business's own website.
  const embeddable = pathname.startsWith("/p/");
  const policy = [
    "default-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    `connect-src 'self' wss://${host}`,
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    `frame-ancestors ${embeddable ? "*" : "'none'"}`,
  ].join("; ");
  return {
    "x-content-type-options": "nosniff",
    "referrer-policy": "same-origin",
    // The development server injects inline scripts, which this policy would block.
    ...(import.meta.env.MODE === "development" ? {} : { "content-security-policy": policy }),
  };
}

const EURO = new Set("AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK".split(" "));
const CURRENCIES: Record<string, string> = {
  US: "USD",
  GB: "GBP",
  CH: "CHF",
  CA: "CAD",
  AU: "AUD",
  NZ: "NZD",
  JP: "JPY",
  IN: "INR",
  SE: "SEK",
  NO: "NOK",
  DK: "DKK",
  PL: "PLN",
  CZ: "CZK",
  HU: "HUF",
  RO: "RON",
  TR: "TRY",
  BR: "BRL",
  MX: "MXN",
  ZA: "ZAR",
  SG: "SGD",
};
const currencyOf = (country: string) => (EURO.has(country) ? "EUR" : (CURRENCIES[country] ?? "USD"));
