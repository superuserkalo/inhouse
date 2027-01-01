import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // Keeps `next dev` from writing its own AGENTS.md into this folder.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The docs live next to this folder, so the repository is the root.
  turbopack: { root: path.join(import.meta.dirname, "..") },
  outputFileTracingRoot: path.join(import.meta.dirname, ".."),
  async rewrites() {
    return [{ source: "/docs/:slug.md", destination: "/docs-raw/:slug" }];
  },
};

export default config;
