import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Builds the screen runtime into public/frame as one classic script and one stylesheet.
// It is a classic script because the frame has an opaque origin.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  publicDir: false,
  resolve: { alias: { "@shared": new URL("./shared", import.meta.url).pathname } },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: "public/frame",
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: {
      entry: "frame/main.tsx",
      name: "InhouseFrame",
      formats: ["iife"],
      fileName: () => "kit.js",
      cssFileName: "kit",
    },
  },
});
