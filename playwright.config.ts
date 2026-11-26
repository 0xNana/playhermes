import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 4175);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PLAYWRIGHT_PORT must be a valid TCP port.");
}
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL || "chromium",
    ...devices["Desktop Chrome"],
  },
  webServer: {
    command: `pnpm --filter @hermes/web exec vite --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    env: {
      VITE_RANKED_CONTRACT_ADDRESS: "",
      VITE_STAKED_RANKED_CONTRACT_ADDRESS: "",
      VITE_RANKED_ESCROW_CONTRACT_ADDRESS: "",
      VITE_RANKED_SHOP_CONTRACT_ADDRESS: "",
      VITE_RANKED_CONFIDENTIAL_SHOP_CONTRACT_ADDRESS: "",
      VITE_RANKED_STAKES_ENABLED: "",
      RANKED_PROXY_TARGET: "",
    },
    reuseExistingServer: false,
    timeout: 120000,
  },
});
