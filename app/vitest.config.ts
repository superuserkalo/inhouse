import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { fakeModel } from "./test/worker/fake-model.ts";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      remoteBindings: false,
      miniflare: {
        bindings: { DEMO: "on", APP_SECRET: "test-secret" },
        // Nothing in the tests reaches the internet.
        async outboundService(request: Request) {
          const url = new URL(request.url);
          if (url.host === "model.example.com") return fakeModel(request);
          if (url.host === "api.example.com")
            return Response.json({
              path: url.pathname,
              method: request.method,
              key: request.headers.get("x-key"),
            });
          if (url.host === "shop.example.com")
            return new Response(
              '<html lang="en"><head><title>Velo Fix</title><meta name="theme-color" content="#123456"></head><body><script>nope()</script><h1>Bike repairs</h1><p>Open Monday</p><a href="/prices">Prices</a></body></html>',
              { headers: { "content-type": "text/html" } },
            );
          return new Response("Not found", { status: 404 });
        },
      },
    }),
  ],
  test: {
    include: ["test/worker/**/*.test.ts"],
    teardownTimeout: 1500,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // CommonJS packages have to be bundled first to load in the Workers runtime.
    deps: { optimizer: { ssr: { enabled: true, include: ["cron-parser"] } } },
  },
});
