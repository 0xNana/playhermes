import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { privateKeyToAccount } from "viem/accounts";
import { runBot } from "./worker.mjs";

const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());
try {
  const preview = process.argv.includes("--preview");
  const file = preview
    ? fileURLToPath(new URL("../../.env.local", import.meta.url))
    : process.env.HERMES_BOT_ENV ||
      fileURLToPath(new URL("../../../../.env", import.meta.url));
  try {
    loadEnvFile(file);
  } catch (error) {
    if (preview || error.code !== "ENOENT") throw error;
  }
  const env = preview
    ? {
        ...process.env,
        GAME_ADDRESS: process.env.VITE_GAME_ADDRESS,
        SEPOLIA_RPC_URL:
          process.env.VITE_SEPOLIA_RPC_URL || process.env.SEPOLIA_RPC_URL,
        HERMES_BOT_PRIVATE_KEY: process.env.PLAYER_TWO,
        HERMES_BOT_FROM_BLOCK: process.env.VITE_DEPLOYMENT_BLOCK,
        HERMES_BOT_RELAYER_URL: process.env.VITE_RELAYER_URL,
        HERMES_BOT_STATUS_HOST: "127.0.0.1",
      }
    : process.env;
  const previewPilot = preview
    ? privateKeyToAccount(process.env.PLAYER_ONE).address
    : undefined;
  if (previewPilot) console.log("Preview human pilot", previewPilot);
  await runBot(env, { previewPilot, signal: controller.signal });
} catch {
  console.error(
    "Hermes bot startup failed. Check the Sepolia wallet, contract, RPC, and status port.",
  );
  process.exitCode = 1;
}
process.exit(process.exitCode ?? 0);
