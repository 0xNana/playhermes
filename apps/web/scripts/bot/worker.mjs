import { randomInt } from "node:crypto";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { isAddressEqual, zeroAddress } from "viem";
import { hermesGameAbi } from "@hermes/shared/abi";
import { distance } from "@hermes/shared/rules";
import { connectBot } from "./chain.mjs";
import { chooseAction, chooseLoadout, conservativeIntel } from "./strategy.mjs";

const matchCreated = hermesGameAbi.find(
  (item) => item.type === "event" && item.name === "MatchCreated",
);
export async function runBot(
  env,
  { isolatedMatch, previewPilot, signal } = {},
) {
  const chain = connectBot(env);
  const candidates = new Set(isolatedMatch ? [isolatedMatch] : []);
  let cursor = chain.fromBlock;
  let claimedId;
  let previewMatch;
  const previewDeadline = Date.now() + 30 * 60_000;
  let config;
  let prepared;
  let health = { state: "offline", updatedAt: 0 };
  let phase = "preflight";
  const port = Number(env.HERMES_BOT_STATUS_PORT || 4180);
  const server = createServer((req, res) => {
    if (req.method !== "GET" || req.url !== "/status") {
      res.writeHead(404).end();
      return;
    }
    res
      .writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
        "Cross-Origin-Resource-Policy": "cross-origin",
      })
      .end(
        JSON.stringify({
          bot: chain.bot.address,
          game: chain.contract,
          chainId: 11155111,
          state:
            Date.now() - health.updatedAt > 60_000 ? "offline" : health.state,
        }),
      );
  });
  function report(state) {
    health = { state, updatedAt: Date.now() };
  }
  try {
    const [chainId, turn, cap] = await Promise.all([
      chain.publicClient.getChainId(),
      chain.read("TURN_SECONDS"),
      chain.read("MAX_TURNS"),
    ]);
    if (chainId !== 11155111 || turn !== 180n || cap !== 32)
      throw new Error("Unexpected Sepolia deployment");
    if (previewPilot) {
      if (isAddressEqual(previewPilot, chain.bot.address))
        throw new Error("Preview requires two different wallets");
      cursor = (await chain.publicClient.getBlockNumber()) + 1n;
    }
    if (isolatedMatch) {
      const match = await chain.read("getMatch", [isolatedMatch]);
      if (!isAddressEqual(match.invited, chain.bot.address))
        throw new Error("Isolated match is reserved for a different pilot");
    } else {
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, env.HERMES_BOT_STATUS_HOST || "127.0.0.1", resolve);
      });
    }
    console.log(
      "Hermes bot ready",
      chain.bot.address,
      chain.contract,
      isolatedMatch ? `match ${isolatedMatch}` : `status port ${port}`,
    );

    async function discover(lastBlock) {
      if (isolatedMatch || cursor > lastBlock) return;
      // Sweep the full configured range again after restart, including active matches.
      const toBlock = cursor + 399n < lastBlock ? cursor + 399n : lastBlock;
      const logs = await chain.publicClient.getLogs({
        address: chain.contract,
        event: matchCreated,
        ...(previewPilot ? { args: { creator: previewPilot } } : {}),
        fromBlock: cursor,
        toBlock,
        strict: true,
      });
      for (const { args } of logs)
        if (
          (!previewMatch || args.matchId === previewMatch) &&
          (!previewPilot || isAddressEqual(args.creator, previewPilot)) &&
          isAddressEqual(args.invited, chain.bot.address)
        )
          candidates.add(args.matchId);
      cursor = toBlock + 1n;
    }

    async function chooseMatch(now, blockNumber) {
      let joined;
      let waiting;
      if (claimedId && candidates.has(claimedId)) {
        const match = await chain.read("getMatch", [claimedId], blockNumber);
        if (
          isAddressEqual(match.invited, chain.bot.address) &&
          isAddressEqual(match.pilots[1], chain.bot.address) &&
          match.status < 3 &&
          (match.status !== 0 || now <= match.deadline)
        )
          return { id: claimedId, match };
      }
      for (const id of candidates) {
        const match = await chain.read("getMatch", [id], blockNumber);
        if (
          !isAddressEqual(match.invited, chain.bot.address) ||
          match.status >= 3 ||
          (match.status === 0 && now > match.deadline)
        ) {
          candidates.delete(id);
          continue;
        }
        if (isAddressEqual(match.pilots[1], chain.bot.address)) {
          joined ??= { id, match };
        } else if (
          match.status === 0 &&
          isAddressEqual(match.pilots[1], zeroAddress) &&
          match.aircraft[0].ready &&
          match.deadline - now > 45n
        ) {
          waiting ??= { id, match };
        }
      }
      return joined ?? waiting;
    }

    async function play(id, match, now) {
      if (now > match.deadline) {
        phase = "timeout";
        if (match.status !== 0) await chain.write("forfeitTimedOutMatch", [id]);
        return;
      }
      if (match.status === 0) {
        if (match.aircraft[1].ready) return; // The human pilot explicitly launches.
        if (!config) {
          const classId = isAddressEqual(match.pilots[1], zeroAddress)
            ? randomInt(2)
            : match.aircraft[1].classId;
          config = { classId, loadout: chooseLoadout(classId) };
        }
        if (isAddressEqual(match.pilots[1], zeroAddress)) {
          phase = "join";
          await chain.write("joinMatch", [id, config.classId]);
        } else {
          phase = "loadout";
          prepared ??= await chain.encrypt(config.loadout);
          await chain.write("submitLoadout", [id, ...prepared]);
        }
        return;
      }
      if (match.status === 2) {
        phase = "proof settlement";
        await chain.settle(id, match);
        return;
      }
      if (match.activePilot !== 1) return;

      const [rival, own] = match.aircraft;
      let intel = conservativeIntel(match.turn);
      if (distance(own, rival) <= 6 && match.deadline - now > 55n) {
        phase = "private intel";
        try {
          intel = await chain.intel(id);
        } catch {
          console.warn(
            "Bot intel unavailable; using public geometry and its own guaranteed ammo.",
          );
        }
      }
      const current = await chain.read("getMatch", [id]);
      if (
        current.status !== 1 ||
        current.activePilot !== 1 ||
        current.turn !== match.turn
      )
        return;
      const [action, args] = chooseAction({
        own,
        rival,
        turn: match.turn,
        intel,
      });
      phase = action;
      await chain.write(action, [id, ...args]);
    }

    while (!signal?.aborted) {
      if (previewPilot && !previewMatch && Date.now() >= previewDeadline)
        return;
      try {
        phase = "chain check";
        const block = await chain.publicClient.getBlock({ blockTag: "latest" });
        if (BigInt(Math.floor(Date.now() / 1000)) - block.timestamp > 120n)
          throw new Error("Stale RPC head");
        // Allow one confirmation before discovery to reduce short reorg issues.
        await discover(block.number - 1n);
        if (!(await chain.ready(block.number)) || !(await chain.budget())) {
          report(claimedId ? "busy" : "offline");
        } else if (!isolatedMatch && cursor <= block.number - 1n) {
          report("offline");
          continue;
        } else {
          const selected = await chooseMatch(block.timestamp, block.number);
          const singleMatch = isolatedMatch || previewMatch;
          if (singleMatch && !candidates.has(singleMatch)) {
            console.log("Bot match ended", String(singleMatch));
            return;
          }
          if (selected?.id !== claimedId) {
            claimedId = selected?.id;
            config = prepared = undefined;
          }
          if (selected) {
            report("busy");
            if (previewPilot && !previewMatch) {
              previewMatch = selected.id;
              candidates.clear();
              candidates.add(previewMatch);
            }
            await play(selected.id, selected.match, block.timestamp);
          } else {
            report("available");
          }
        }
      } catch (error) {
        report(claimedId ? "busy" : "offline");
        // SDK and RPC error bodies can include requests with credentials or private inputs.
        console.warn("Bot will retry", phase, error?.name || "Error");
      }
      await delay(3500, undefined, { signal }).catch((error) => {
        if (error.name !== "AbortError") throw error;
      });
    }
  } finally {
    server.close();
    chain.close();
  }
}
