import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { runBot } from "./worker.mjs";

const file =
  process.env.HERMES_BOT_ENV ||
  fileURLToPath(new URL("../../../../.env", import.meta.url));
try {
  loadEnvFile(file);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());
try {
  await runBot(process.env, { signal: controller.signal });
} catch {
  console.error(
    "Hermes bot startup failed. Check the Sepolia wallet, contract, RPC, and status port.",
  );
  process.exitCode = 1;
}
