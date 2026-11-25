import { createRequire } from "node:module";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import mdx from "@mdx-js/rollup";
const rankedWorker = process.env.RANKED_PROXY_TARGET;
const require = createRequire(import.meta.url);
export default defineConfig({
  plugins: [mdx(), react(), tailwindcss()],
  resolve: {
    // The MDX sources sit outside the web package and use its React runtime.
    alias: {
      "react/jsx-runtime": require.resolve("react/jsx-runtime"),
      "react/jsx-dev-runtime": require.resolve("react/jsx-dev-runtime"),
    },
  },
  server: {
    port: 5173,
    ...(rankedWorker && {
      proxy: {
        "/api/ranked": rankedWorker,
        "/api/staked-ranked": rankedWorker,
      },
    }),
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
