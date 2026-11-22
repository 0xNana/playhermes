import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
const rankedWorker = process.env.RANKED_PROXY_TARGET;
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    ...(rankedWorker && { proxy: { "/api/ranked": rankedWorker } }),
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "credentialless",
    },
  },
  preview: { port: 4173 },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
  build: { target: "es2022" },
});
