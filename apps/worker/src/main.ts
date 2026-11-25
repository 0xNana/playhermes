import { getAddress, isAddress } from "viem";
import { createRankedChain } from "./chain.ts";
import { processNext } from "./jobs.ts";
import { createRankedServer } from "./server.ts";
import { Store } from "./store.ts";
import type { Hex } from "@hermes/shared/ranked";

function configured(name: string) {
  const value = process.env[name];
  if (!value) throw new Error("Missing ranked configuration");
  return value;
}

function key(name: string): Hex {
  const value = configured(name);
  if (!/^0x[0-9a-fA-F]{64}$/.test(value))
    throw new Error("Invalid service signer configuration");
  return value as Hex;
}

async function main() {
  const rawAddress = configured("RANKED_CONTRACT_ADDRESS");
  if (!isAddress(rawAddress))
    throw new Error("Invalid ranked contract configuration");
  const address = getAddress(rawAddress);
  const configuredOrigin = configured("RANKED_ORIGIN");
  const url = new URL(configuredOrigin);
  const loopback = ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname);
  if (
    url.origin !== configuredOrigin ||
    (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))
  ) {
    throw new Error("Ranked origin must be the exact HTTPS game origin");
  }
  const confirmations = Number(process.env.RANKED_CONFIRMATIONS ?? 2);
  const port = Number(process.env.RANKED_PORT ?? 8789);
  if (
    !Number.isInteger(confirmations) ||
    confirmations < 2 ||
    confirmations > 32 ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw new Error("Invalid ranked service configuration");
  const chain = createRankedChain({
    address,
    confirmations,
    stakesEnabled: process.env.RANKED_STAKES_ENABLED === "true",
    rpc: configured("RANKED_SEPOLIA_RPC_URL"),
    startKey: key("RANKED_RELAYER_KEY"),
    scoreKey: key("RANKED_SCORE_SUBMITTER_KEY"),
  });
  await chain.checkDeployment();
  const store = new Store(
    configured("RANKED_DATABASE_URL"),
    `${chain.config.chainId}:${address.toLowerCase()}`,
  );
  await store.initialize(process.env.RANKED_DATABASE_SCHEMA);
  const server = createRankedServer({ origin: url.origin, store, chain });
  let stopped = false;
  let work: Promise<void> = Promise.resolve();
  const timer = setInterval(() => {
    if (stopped) return;
    stopped = true;
    work = processNext(store, chain)
      .catch(() => console.error("Ranked queue temporarily unavailable"))
      .finally(() => {
        stopped = false;
      });
  }, 1200);
  const retention = setInterval(() => {
    void store
      .prune()
      .catch(() =>
        console.error("Ranked retention sweep temporarily unavailable"),
      );
  }, 60_000);
  server.listen(port, process.env.RANKED_BIND_ADDRESS ?? "127.0.0.1", () => {
    console.log("Ranked API and durable queue ready");
  });
  function stop() {
    clearInterval(timer);
    clearInterval(retention);
    server.close(() => {
      void work.finally(async () => {
        chain.close();
        await store.pool.end();
      });
    });
  }
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

void main().catch(() => {
  console.error(
    "Unable to start ranked service. Check explicit configuration and deployment roles.",
  );
  process.exitCode = 1;
});
