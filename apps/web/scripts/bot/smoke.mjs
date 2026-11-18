import { loadEnvFile } from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseEventLogs, isAddressEqual, formatEther } from "viem";
import { hermesGameAbi } from "@hermes/shared/abi";
import { distance } from "@hermes/shared/rules";
import { connectBot } from "./chain.mjs";
import { chooseAction } from "./strategy.mjs";
import { runBot } from "./worker.mjs";

const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());
let stage = "configuration";
let human;
let botRun;
let bot;
let matchId;
try {
  loadEnvFile(fileURLToPath(new URL("../../.env.local", import.meta.url)));
  const env = {
    ...process.env,
    GAME_ADDRESS: process.env.VITE_GAME_ADDRESS,
    SEPOLIA_RPC_URL:
      process.env.VITE_SEPOLIA_RPC_URL || process.env.SEPOLIA_RPC_URL,
    HERMES_BOT_FROM_BLOCK: process.env.VITE_DEPLOYMENT_BLOCK,
    HERMES_BOT_RELAYER_URL: process.env.VITE_RELAYER_URL,
    HERMES_BOT_RESERVE_ETH: "0",
  };
  const botEnv = { ...env, HERMES_BOT_PRIVATE_KEY: process.env.PLAYER_TWO };
  human = connectBot({
    ...env,
    HERMES_BOT_PRIVATE_KEY: process.env.PLAYER_ONE,
  });
  bot = connectBot(botEnv);
  if (isAddressEqual(human.bot.address, bot.bot.address))
    throw new Error("Use distinct test wallets");

  stage = "Sepolia preflight";
  const [chainId, turn, humanBalance, botBalance, humanBudget, botBudget] =
    await Promise.all([
      human.publicClient.getChainId(),
      human.read("TURN_SECONDS"),
      human.publicClient.getBalance({ address: human.bot.address }),
      human.publicClient.getBalance({ address: bot.bot.address }),
      human.budget(),
      bot.budget(),
    ]);
  if (chainId !== 11155111 || turn !== 180n)
    throw new Error("Wrong deployment");
  console.log("Sepolia bot preflight", {
    game: human.contract,
    human: human.bot.address,
    bot: bot.bot.address,
    humanBalance: formatEther(humanBalance),
    botBalance: formatEther(botBalance),
    gasBudget: !!humanBudget && !!botBudget,
  });
  const resume = process.argv.find((arg) => /^--resume=[1-9]\d*$/.test(arg));
  if (process.argv.includes("--run") || resume) {
    if (!humanBudget || !botBudget)
      throw new Error("Test wallets need gas within configured fee cap");
    async function send(name, args) {
      stage = name;
      let hash;
      for (let attempt = 0; !hash && attempt < 9; attempt++) {
        hash = await human.write(name, args);
        if (!hash) await delay(2500, undefined, { signal: controller.signal });
      }
      if (!hash) throw new Error("Wallet not ready");
      const receipt = await human.publicClient.waitForTransactionReceipt({
        hash,
        timeout: 75_000,
      });
      if (receipt.status !== "success") throw new Error("Action reverted");
      return receipt;
    }
    let fromBlock;
    if (resume) {
      matchId = BigInt(resume.slice("--resume=".length));
      const [match, block] = await Promise.all([
        human.read("getMatch", [matchId]),
        human.publicClient.getBlock(),
      ]);
      if (
        !isAddressEqual(match.invited, bot.bot.address) ||
        !isAddressEqual(match.pilots[0], human.bot.address) ||
        match.status > 2 ||
        block.timestamp > match.deadline
      )
        throw new Error("Only a live smoke match can resume");
      fromBlock = block.number > 1500n ? block.number - 1500n : 0n;
    } else {
      const receipt = await send("createMatch", [0, bot.bot.address]);
      const created = parseEventLogs({
        abi: hermesGameAbi,
        logs: receipt.logs,
        eventName: "MatchCreated",
      })[0];
      matchId = created.args.matchId;
      fromBlock = receipt.blockNumber;
    }
    console.log("BOT_SMOKE_MATCH", String(matchId));
    let workerError;
    botRun = runBot(botEnv, {
      isolatedMatch: matchId,
      signal: controller.signal,
    }).catch((error) => {
      workerError = error;
    });
    stage = "human encryption";
    if (!(await human.read("getMatch", [matchId])).aircraft[0].ready)
      await send("submitLoadout", [
        matchId,
        ...(await human.encrypt([0, 0, 0, 8, 8, 8])),
      ]);
    let primary = 8;
    let secondary = 8;
    let verifiedBotTurn = false;
    let lastScanHandle;
    let lastHumanTurn;
    let launched = false;
    if (resume) {
      const actions = await human.publicClient.getLogs({
        address: human.contract,
        event: hermesGameAbi.find((entry) => entry.name === "Action"),
        args: { matchId },
        fromBlock,
      });
      for (const { args } of actions) {
        if (args.pilot === 1) verifiedBotTurn = true;
        else {
          lastHumanTurn = args.turn;
          if (args.kind === 2) primary--;
          if (args.kind === 3) secondary--;
        }
      }
    }
    const stop = Date.now() + 1_200_000;
    while (!controller.signal.aborted && Date.now() < stop) {
      stage = "reading bot match";
      if (workerError) throw workerError;
      const match = await human.read("getMatch", [matchId]);
      if (match.status === 4) throw new Error("Match was cancelled");
      if (match.status === 3) {
        if (!verifiedBotTurn || BigInt(match.winner) === 0n)
          throw new Error("Expected a decisive match and a bot action");
        const ended = await human.publicClient.getLogs({
          address: human.contract,
          event: hermesGameAbi.find((entry) => entry.name === "MatchEnded"),
          args: { matchId },
          fromBlock,
        });
        if (ended.at(-1)?.args.reason !== 0)
          throw new Error("Expected a combat win");
        console.log("BOT_SMOKE_VERIFIED", {
          matchId: String(matchId),
          turn: match.turn,
          winner: match.winner,
          settlement: ended.at(-1)?.transactionHash,
        });
        break;
      }
      if (
        !launched &&
        match.status === 0 &&
        match.aircraft.every((aircraft) => aircraft.ready)
      ) {
        await send("startMatch", [matchId]);
        launched = true;
      }
      if (
        match.status === 1 &&
        match.activePilot === 0 &&
        match.turn !== lastHumanTurn
      ) {
        verifiedBotTurn ||= match.turn >= 3;
        const [own, rival] = match.aircraft;
        const state = await human.read("getPrivateState", [matchId, 0]);
        // Use primary first for a repeatable smoke, then exercise the lock path if it runs out.
        const scan =
          primary === 0 && lastScanHandle === state.scanQuality ? 1 : 0;
        const [action, args] = chooseAction({
          own,
          rival,
          turn: match.turn + 1,
          intel: { primary, secondary: primary > 0 ? 0 : secondary, scan },
        });
        if (action === "engage") {
          if (args[0]) secondary--;
          else primary--;
        }
        await send(action, [matchId, ...args]);
        lastHumanTurn = match.turn;
        if (action === "scan" && distance(own, rival) <= 6) {
          const scanned = await human.read("getPrivateState", [matchId, 0]);
          lastScanHandle = scanned.scanQuality;
        }
      }
      await delay(3000, undefined, { signal: controller.signal });
    }
    if (Date.now() >= stop || controller.signal.aborted)
      throw new Error("Smoke deadline reached");
  }
} catch (error) {
  console.error(
    "Bot smoke failed",
    stage,
    matchId ? String(matchId) : "",
    error?.name || "Error",
  );
  process.exitCode = 1;
} finally {
  controller.abort();
  await botRun;
  human?.close();
  bot?.close();
}
process.exit(process.exitCode ?? 0);
