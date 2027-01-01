// Shows the kit's example screens the way the app does: the built kit, in the same sandbox, under the same rules.
//   npx vite --config frame/dev/vite.config.mjs
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { build, defineConfig } from "vite";

const app = path.resolve(import.meta.dirname, "../..");
const out = path.join(app, "node_modules/.tmp/frame-dev");
const types = { ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };

// Without `crossorigin` the browser hides what went wrong, because the frame has an origin of its own.
const shell = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/frame/kit.css"></head><body><div id="root"></div><script src="/frame/kit.js" crossorigin></script></body></html>`;

const policy = (origin) =>
  [
    "default-src 'none'",
    `script-src ${origin} 'unsafe-eval'`,
    `style-src ${origin} 'unsafe-inline'`,
    "img-src data: blob:",
    `font-src ${origin}`,
    "connect-src 'none'",
  ].join("; ");

function runSql({ tables, sql, params }) {
  const db = new DatabaseSync(":memory:");
  const quote = (name) => `"${name.replaceAll('"', '""')}"`;
  // ATTACH and VACUUM INTO could write files.
  if (!/^\s*(select|with)\b/i.test(sql) || /\b(attach|vacuum)\b/i.test(sql))
    throw new Error("only SELECT works here");
  for (const { id, rows, columns } of tables) {
    db.exec(`create table ${quote(id)} (${columns.map(quote).join(", ")})`);
    const insert = db.prepare(`insert into ${quote(id)} values (${columns.map(() => "?").join(", ")})`);
    for (const row of rows)
      insert.run(...columns.map((c) => (typeof row[c] === "boolean" ? Number(row[c]) : (row[c] ?? null))));
  }
  return db.prepare(sql).all(...params);
}

const frame = {
  name: "frame-dev",
  async configureServer(server) {
    // The dev server sets this to "development", and the kit ships with production React.
    process.env.NODE_ENV = "production";
    const watching = await build({
      mode: "production",
      configFile: path.join(app, "vite.frame.config.ts"),
      root: app,
      logLevel: "error",
      build: { outDir: out, emptyOutDir: true, watch: process.env.CI ? null : {} },
    });
    if (watching.on) {
      await new Promise((resolve) => watching.on("event", (event) => event.code === "END" && resolve()));
      watching.on("event", (event) => event.code === "END" && server.ws.send({ type: "full-reload" }));
    }
    server.middlewares.use("/frame", async (req, res) => {
      const name = path.basename((req.url ?? "/").split("?")[0]);
      const file = path.join(out, name);
      if (!name || !(await stat(file).catch(() => null))?.isFile()) {
        res.setHeader("content-type", "text/html");
        res.setHeader("content-security-policy", policy(`http://${req.headers.host}`));
        return res.end(shell);
      }
      res.setHeader("content-type", types[path.extname(name)] ?? "application/octet-stream");
      // Fonts are fetched with CORS, and the frame's origin is "null".
      res.setHeader("access-control-allow-origin", "*");
      createReadStream(file).pipe(res);
    });
    server.middlewares.use("/sql", (req, res) => {
      // Other websites open in the same browser must not reach this.
      if (req.method !== "POST" || req.headers.origin !== `http://${req.headers.host}`) {
        res.statusCode = 403;
        return res.end();
      }
      let body = "";
      req.on("data", (part) => {
        body += part;
      });
      req.on("end", () => {
        res.setHeader("content-type", "application/json");
        try {
          res.end(JSON.stringify({ rows: runSql(JSON.parse(body)) }));
        } catch (error) {
          res.end(JSON.stringify({ error: `The query failed: ${error.message}` }));
        }
      });
    });
  },
};

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: path.join(app, "node_modules/.vite-frame-dev"),
  plugins: [frame],
  resolve: { alias: { "@shared": path.join(app, "shared") } },
  server: { port: 5191, strictPort: true, fs: { allow: [app] } },
});
