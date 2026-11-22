import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  formatEther,
  http,
  isAddress,
  zeroAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { ZamaSDK, MemoryStorage } from "@zama-fhe/sdk";
import { createConfig } from "@zama-fhe/sdk/viem";
import { node } from "@zama-fhe/sdk/node";
import { sepolia as fheSepolia } from "@zama-fhe/sdk/chains";

loadEnvFile(fileURLToPath(new URL("../.env.local", import.meta.url)));
const address = process.env.VITE_GAME_ADDRESS;
const rpc =
  process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
if (!address || !isAddress(address)) throw new Error("Invalid game address");
const keys = [process.env.PLAYER_ONE, process.env.PLAYER_TWO];
if (keys.some((key) => !/^0x[0-9a-fA-F]{64}$/.test(key || "")))
  throw new Error(
    "PLAYER_ONE and PLAYER_TWO must be private keys in ignored apps/web/.env.local",
  );
const accounts = keys.map((key) => privateKeyToAccount(key));
if (accounts[0].address === accounts[1].address)
  throw new Error("Use two distinct pilots");
const publicClient = createPublicClient({
  chain: sepolia,
  transport: http(rpc),
});
const chain = { ...fheSepolia, network: rpc };
const abi = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL(
        "../../../packages/contracts/artifacts/contracts/HermesTacticalGame.sol/HermesTacticalGame.json",
        import.meta.url,
      ),
    ),
    "utf8",
  ),
).abi;
const sdks = accounts.map((account) => {
  const walletClient = createWalletClient({
    account,
    chain: sepolia,
    transport: http(rpc),
  });
  const sdk = new ZamaSDK(
    createConfig({
      chains: [chain],
      publicClient,
      walletClient,
      relayers: { [sepolia.id]: node({ timeout: 300_000 }) },
      storage: new MemoryStorage(),
      permitStorage: new MemoryStorage(),
      telemetry: false,
    }),
  );
  return { walletClient, sdk };
});
let stage = "preflight";
const resumeArg = process.argv.find((arg) => arg.startsWith("--resume="));
let matchId = resumeArg
  ? BigInt(resumeArg.slice("--resume=".length))
  : undefined;
const run = process.argv.includes("--run") || !!resumeArg;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function send(pilot, functionName, args) {
  stage = functionName;
  const hash = await sdks[pilot].walletClient.writeContract({
    address,
    abi,
    functionName,
    args,
    gas: 8_000_000n,
  });
  console.log(functionName, "submitted", hash);
  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
    confirmations: 1,
    timeout: 300_000,
  });
  if (receipt.status !== "success") throw new Error("Transaction reverted");
  console.log(
    functionName,
    "confirmed",
    receipt.blockNumber.toString(),
    "gas",
    receipt.gasUsed.toString(),
  );
  return receipt;
}
async function readMatch() {
  return publicClient.readContract({
    address,
    abi,
    functionName: "getMatch",
    args: [matchId],
  });
}
async function settle(expected) {
  stage = "public KMS decryption";
  let pending;
  for (let attempt = 1; attempt <= 12; attempt++) {
    pending = await readMatch();
    if (pending.status === 2) break;
    console.log("Waiting for pending result state", attempt);
    await wait(5_000);
  }
  if (pending?.status !== 2) throw new Error("No pending result");
  let proof;
  for (let attempt = 1; attempt <= 24; attempt++) {
    try {
      proof = await sdks[0].sdk.decryption.decryptPublicValues([
        pending.result,
      ]);
      break;
    } catch {
      console.log("KMS result pending, retry", attempt);
      await wait(10_000);
    }
  }
  if (!proof) throw new Error("KMS proof unavailable");
  const result = Number(proof.clearValues[pending.result]);
  if (result !== expected) throw new Error("Unexpected public combat result");
  await send(0, "claimWin", [
    matchId,
    pending.pendingTurn,
    result,
    proof.decryptionProof,
  ]);
  return result;
}
try {
  if ((await publicClient.getChainId()) !== sepolia.id)
    throw new Error("Wrong chain");
  const code = await publicClient.getCode({ address });
  if (!code || code === "0x") throw new Error("No contract code");
  const turnSeconds = await publicClient.readContract({
    address,
    abi,
    functionName: "TURN_SECONDS",
  });
  if (turnSeconds !== 180n) throw new Error("Wrong contract version");
  const balances = await Promise.all(
    accounts.map((account) =>
      publicClient.getBalance({ address: account.address }),
    ),
  );
  const fees = await publicClient.estimateFeesPerGas();
  console.log("Sepolia preflight", {
    contract: address,
    pilots: accounts.map((account, i) => ({
      address: account.address,
      balance: formatEther(balances[i]),
    })),
    maxFeeGwei: Number(fees.maxFeePerGas ?? 0n) / 1e9,
  });
  if (!resumeArg) {
    stage = "SDK encryption";
    const encrypted = await sdks[0].sdk.encrypt({
      values: [4, 4, 4, 4, 4, 4].map((value) => ({
        type: "euint8",
        value: BigInt(value),
      })),
      contractAddress: address,
      userAddress: accounts[0].address,
    });
    if (encrypted.encryptedValues.length !== 6 || !encrypted.inputProof)
      throw new Error("Incomplete encryption result");
    console.log("Official Zama SDK encryption and input proof succeeded");
  }
  if (run) {
    let scannerState;
    if (!resumeArg) {
      const created = await send(0, "createMatch", [0, zeroAddress]);
      const createdEvent = created.logs
        .filter((log) => log.address.toLowerCase() === address.toLowerCase())
        .map((log) => {
          try {
            return decodeEventLog({ abi, data: log.data, topics: log.topics });
          } catch {
            return undefined;
          }
        })
        .find((event) => event?.eventName === "MatchCreated");
      if (!createdEvent) throw new Error("MatchCreated event missing");
      matchId = createdEvent.args.matchId;
      console.log("LIVE_MATCH_ID", matchId.toString());
      await send(1, "joinMatch", [matchId, 1]);
      const loadouts = [
        [0, 0, 0, 8, 8, 8],
        [0, 0, 0, 0, 0, 0],
      ];
      for (let pilot = 0; pilot < 2; pilot++) {
        stage = `encrypt loadout ${pilot}`;
        const encryptedLoadout = await sdks[pilot].sdk.encrypt({
          values: loadouts[pilot].map((value) => ({
            type: "euint8",
            value: BigInt(value),
          })),
          contractAddress: address,
          userAddress: accounts[pilot].address,
        });
        await send(pilot, "submitLoadout", [
          matchId,
          encryptedLoadout.encryptedValues,
          encryptedLoadout.inputProof,
        ]);
      }
      await send(0, "startMatch", [matchId]);
      await send(0, "move", [matchId, 3, 5, 1, 1]);
      await send(1, "move", [matchId, 8, 6, 1, 3]);
      await send(0, "move", [matchId, 4, 5, 1, 1]);
      await send(1, "move", [matchId, 7, 6, 1, 3]);
      await send(0, "scan", [matchId]);
      scannerState = await publicClient.readContract({
        address,
        abi,
        functionName: "getPrivateState",
        args: [matchId, 0],
      });
      await send(1, "scan", [matchId]);
      await send(0, "engage", [matchId, true]);
      await settle(0);
    } else {
      console.log("Resuming match", matchId.toString());
      await settle(0);
    }
    await send(1, "scan", [matchId]);
    await send(0, "engage", [matchId, false]);
    await settle(1);
    const finished = await readMatch();
    if (
      finished.status !== 3 ||
      finished.winner.toLowerCase() !== accounts[0].address.toLowerCase()
    )
      throw new Error("Match did not finish with verified winner");
    stage = "private ACL checks";
    const firstState = await publicClient.readContract({
      address,
      abi,
      functionName: "getPrivateState",
      args: [matchId, 0],
    });
    const secondState = await publicClient.readContract({
      address,
      abi,
      functionName: "getPrivateState",
      args: [matchId, 1],
    });
    const scanHandle = scannerState?.scanQuality ?? secondState.scanQuality;
    const scanPilot = scannerState ? 0 : 1;
    const scannerIntel = await sdks[scanPilot].sdk.decryption.decryptValues([
      { encryptedValue: scanHandle, contractAddress: address },
    ]);
    const winnerAmmo = await sdks[0].sdk.decryption.decryptValues([
      { encryptedValue: firstState.primaryAmmo, contractAddress: address },
    ]);
    const loserHealth = await sdks[1].sdk.decryption.decryptValues([
      { encryptedValue: secondState.hp, contractAddress: address },
    ]);
    if (
      Number(scannerIntel[scanHandle]) !== 2 ||
      Number(winnerAmmo[firstState.primaryAmmo]) !== 7 ||
      Number(loserHealth[secondState.hp]) !== 0
    )
      throw new Error("Private post-match state mismatch");
    let denied = false;
    try {
      await sdks[1].sdk.decryption.decryptValues([
        { encryptedValue: firstState.power, contractAddress: address },
      ]);
    } catch {
      denied = true;
    }
    if (!denied)
      throw new Error("Opponent ACL unexpectedly allowed decryption");
    console.log("LIVE_MATCH_VERIFIED", {
      matchId: matchId.toString(),
      winner: finished.winner,
      turn: finished.turn,
      privateIntel: "verified",
      opponentACL: "denied",
    });
  }
} catch (error) {
  console.error(
    "Live match failed at",
    stage,
    "match",
    matchId?.toString() ?? "not created",
    "with",
    error instanceof Error ? error.name : "unknown error",
  );
  process.exitCode = 1;
} finally {
  for (const { sdk } of sdks) sdk.terminate();
  process.exit(process.exitCode ?? 0);
}
