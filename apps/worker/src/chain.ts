import { MemoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { sepolia as zamaSepolia } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";
import { hermesRankedAbi } from "@hermes/shared/ranked-abi";
import { hermesStakedRankedAbi } from "@hermes/shared/staked-ranked-abi";
import { hermesDuelStakesAbi } from "@hermes/shared/duel-stakes-abi";
import {
  RANKED_RULESET_NAME,
  WEEKLY_CAPACITY,
  type Hex,
  type RankedConfig,
} from "@hermes/shared/ranked";
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  http,
  keccak256,
  stringToHex,
  TransactionReceiptNotFoundError,
  zeroAddress,
  zeroHash,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import type { JobRow, StartPayload } from "./store.ts";

export function createRankedChain(options: {
  address: Hex;
  rpc: string;
  startKey: Hex;
  scoreKey: Hex;
  confirmations: number;
  stakesEnabled?: boolean;
}) {
  const { address, rpc, confirmations } = options;
  let stakeEscrow: Hex | undefined;
  const abi = hermesRankedAbi;
  const startSigner = privateKeyToAccount(options.startKey);
  const scoreSigner = privateKeyToAccount(options.scoreKey);
  const publicClient = createPublicClient({
    chain: sepolia,
    transport: http(rpc),
    cacheTime: 0,
  });
  const startWallet = createWalletClient({
    account: startSigner,
    chain: sepolia,
    transport: http(rpc),
  });
  const scoreWallet = createWalletClient({
    account: scoreSigner,
    chain: sepolia,
    transport: http(rpc),
  });
  const sdk = new ZamaSDK(
    createConfig({
      chains: [{ ...zamaSepolia, network: rpc }],
      publicClient,
      walletClient: scoreWallet,
      relayers: { [sepolia.id]: node({ timeout: 45_000 }) },
      storage: new MemoryStorage(),
      permitStorage: new MemoryStorage(),
      telemetry: false,
    }),
  );
  const config: RankedConfig = {
    contract: address,
    chainId: sepolia.id,
    confirmations,
    relayer: startSigner.address,
    ruleset: keccak256(stringToHex(RANKED_RULESET_NAME)),
  };

  const reader = { address, abi } as const;
  const getRun = (id: bigint, blockNumber?: bigint) =>
    publicClient.readContract({
      ...reader,
      functionName: "getRun",
      args: [id],
      blockNumber,
    });
  const getChallenge = (id: bigint, blockNumber?: bigint) =>
    publicClient.readContract({
      ...reader,
      functionName: "getChallenge",
      args: [id],
      blockNumber,
    });
  const getWeek = (id: bigint, blockNumber?: bigint) =>
    publicClient.readContract({
      ...reader,
      functionName: "getWeek",
      args: [id],
      blockNumber,
    });
  const weeklyRegistered = async (
    id: bigint,
    pilot: Hex,
    blockNumber?: bigint,
  ) => {
    const [, , registered] = await publicClient.readContract({
      ...reader,
      functionName: "getWeeklyBest",
      args: [id, pilot],
      blockNumber,
    });
    return registered;
  };
  const wallet = (kind: JobRow["kind"]) =>
    kind === "start" ? startWallet : scoreWallet;

  async function sign(kind: JobRow["kind"], data: Hex) {
    const client = wallet(kind);
    const request = await client.prepareTransactionRequest({
      to: address,
      data,
    });
    const raw = await client.signTransaction(request);
    return { raw, hash: keccak256(raw), nonce: request.nonce };
  }

  return {
    config,
    async checkDeployment() {
      if ((await publicClient.getChainId()) !== sepolia.id)
        throw new Error("Wrong ranked RPC chain");
      const [relayer, submitter, ruleset, weeklyCapacity] = await Promise.all([
        publicClient.readContract({ ...reader, functionName: "relayer" }),
        publicClient.readContract({
          ...reader,
          functionName: "scoreSubmitter",
        }),
        publicClient.readContract({ ...reader, functionName: "RULESET" }),
        publicClient.readContract({
          ...reader,
          functionName: "WEEKLY_CAPACITY",
        }),
      ]);
      if (
        relayer.toLowerCase() !== startSigner.address.toLowerCase() ||
        submitter.toLowerCase() !== scoreSigner.address.toLowerCase() ||
        ruleset !== config.ruleset ||
        weeklyCapacity !== WEEKLY_CAPACITY
      ) {
        throw new Error("Wrong ranked deployment or service roles");
      }
      if (options.stakesEnabled) {
        stakeEscrow = await publicClient.readContract({
          address,
          abi: hermesStakedRankedAbi,
          functionName: "duelStakes",
        });
        const ranked = await publicClient.readContract({
          address: stakeEscrow,
          abi: hermesDuelStakesAbi,
          functionName: "ranked",
        });
        if (ranked.toLowerCase() !== address.toLowerCase()) {
          throw new Error("Wrong duel stake escrow deployment");
        }
      }
    },
    async head() {
      const latest = await publicClient.getBlock({ blockTag: "latest" });
      const finalizedNumber = latest.number - BigInt(confirmations - 1);
      const finalized =
        confirmations === 1
          ? latest
          : await publicClient.getBlock({ blockNumber: finalizedNumber });
      return {
        latest: { number: latest.number, time: Number(latest.timestamp) },
        finalized: {
          number: finalized.number,
          time: Number(finalized.timestamp),
        },
      };
    },
    getRun,
    getChallenge,
    async duelFundingReady(duelId: bigint, blockNumber: bigint) {
      if (!options.stakesEnabled) return true;
      if (!stakeEscrow) throw new Error("Duel stake escrow is unverified");
      const stake = await publicClient.readContract({
        address: stakeEscrow,
        abi: hermesDuelStakesAbi,
        functionName: "getStake",
        args: [duelId],
        blockNumber,
      });
      return (
        stake.amount === 0n ||
        (stake.hostFunding === 2 && stake.guestFunding === 2)
      );
    },
    getWeek,
    weeklyRegistered,
    async sessionAttempts(pilot: Hex, nonce: Hex, blockNumber: bigint) {
      const [, attempts] = await publicClient.readContract({
        ...reader,
        functionName: "sessionUsage",
        args: [pilot, nonce],
        blockNumber,
      });
      return attempts;
    },
    async completed(job: JobRow, blockNumber: bigint) {
      const id =
        job.kind === "start"
          ? await publicClient.readContract({
              ...reader,
              functionName: "runByRequest",
              args: [job.pilot, job.id.slice(-66) as Hex],
              blockNumber,
            })
          : BigInt(job.run_id!);
      if (id === 0n) return undefined;
      const run = await getRun(id, blockNumber);
      if (
        run.pilot === zeroAddress ||
        run.pilot.toLowerCase() !== job.pilot.toLowerCase() ||
        run.challengeId.toString() !== job.challenge_id ||
        run.weekId.toString() !== (job.week_id ?? "0") ||
        (job.kind === "score" && run.scoreHandle === zeroHash)
      )
        return undefined;
      return {
        id: id.toString(),
        seed: run.seed,
        deadline: Number(run.deadline),
      };
    },
    signStart(job: JobRow, payload: StartPayload) {
      return sign(
        "start",
        encodeFunctionData({
          abi,
          functionName: job.week_id ? "startWeeklyRun" : "startRun",
          args: [
            BigInt(job.week_id ?? job.challenge_id),
            payload.requestId,
            { ...payload.permit, expiresAt: BigInt(payload.permit.expiresAt) },
            payload.signature,
          ],
        }),
      );
    },
    async signScore(runId: bigint, score: number) {
      // Proofs are bound to this contract and the wallet that sends recordScore.
      const encrypted = await sdk.encrypt({
        values: [{ type: "euint16", value: BigInt(score) }],
        contractAddress: address,
        userAddress: scoreSigner.address,
      });
      const [handle] = encrypted.encryptedValues;
      if (
        !handle ||
        encrypted.encryptedValues.length !== 1 ||
        !encrypted.inputProof
      ) {
        throw new Error("Incomplete encrypted score");
      }
      return sign(
        "score",
        encodeFunctionData({
          abi,
          functionName: "recordScore",
          args: [runId, handle, encrypted.inputProof],
        }),
      );
    },
    broadcast(kind: JobRow["kind"], raw: Hex) {
      return wallet(kind).sendRawTransaction({
        serializedTransaction: raw as `0x02${string}`,
      });
    },
    async receipt(hash: Hex) {
      try {
        return await publicClient.getTransactionReceipt({ hash });
      } catch (error) {
        if (error instanceof TransactionReceiptNotFoundError) return null;
        throw error;
      }
    },
    nonce(kind: JobRow["kind"], blockNumber: bigint) {
      return publicClient.getTransactionCount({
        address: wallet(kind).account.address,
        blockNumber,
      });
    },
    close() {
      sdk.terminate();
    },
  };
}

export type RankedChain = ReturnType<typeof createRankedChain>;
