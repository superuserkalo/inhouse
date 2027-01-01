import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "test",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { channel: "chrome", headless: true, trace: "retain-on-failure" },
  projects: [
    { name: "frame", testMatch: "frame.spec.ts", use: { baseURL: "http://localhost:5191" } },
    { name: "ui", testMatch: "ui.spec.ts", use: { baseURL: "http://localhost:5192" } },
  ],
  webServer: [
    {
      command: "npx vite --config frame/dev/vite.config.mjs",
      url: "http://localhost:5191/frame/kit.js",
      reuseExistingServer: !process.env.CI,
    },
    {
      // The built app with its own state, open sign-ups and no connection to outside services.
      command:
        "rm -rf .wrangler/e2e && npm run build && npx wrangler dev -c dist/inhouse/wrangler.json --port 5192 --local --persist-to .wrangler/e2e --var SIGNUPS:open",
      url: "http://localhost:5192/api/me",
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
