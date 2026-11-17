import { useCallback, useEffect, useRef, useState } from "react";
import {
  useAccount,
  usePublicClient,
  useReadContract,
  useWatchContractEvent,
  useWriteContract,
} from "wagmi";
import { getAccount } from "wagmi/actions";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { decodeEventLog, zeroAddress, type Hex, type Address } from "viem";
import {
  cipherSkiesAbi,
  CHAIN_ID,
  type Loadout,
  type Position,
} from "@cipherskies/shared";
import { CONFIG_ERROR, DEPLOYMENT_BLOCK, GAME_ADDRESS } from "./config";
import { walletConfig } from "./providers";
import { publicError } from "./session";

type WriteAction =
  | { functionName: "createMatch"; args: readonly [number, Address] }
  | { functionName: "joinMatch"; args: readonly [bigint, number] }
  | {
      functionName: "submitLoadout";
      args: readonly [bigint, readonly [Hex, Hex, Hex, Hex, Hex, Hex], Hex];
    }
  | {
      functionName: "startMatch" | "scan" | "forfeitTimedOutMatch";
      args: readonly [bigint];
    }
  | {
      functionName: "move";
      args: readonly [bigint, number, number, number, number];
    }
  | { functionName: "engage"; args: readonly [bigint, boolean] }
  | { functionName: "claimWin"; args: readonly [bigint, number, number, Hex] };
export type Progress = {
  phase:
    | "idle"
    | "encrypting"
    | "authorizing"
    | "simulating"
    | "wallet"
    | "confirming"
    | "decrypting"
    | "success"
    | "error";
  label: string;
  hash?: Hex;
};
export function useGame(matchId?: bigint) {
  const { address, chainId } = useAccount();
  const client = usePublicClient({ chainId: CHAIN_ID });
  const sdk = useZamaSDK();
  const queryClient = useQueryClient();
  const writer = useWriteContract();
  const alive = useRef(true);
  const busy = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const [progress, setProgress] = useState<Progress>({
    phase: "idle",
    label: "",
  });
  const [privateValues, setPrivateValues] = useState<{
    handles: readonly Hex[];
    values: number[];
  }>();
  const deployment = useQuery({
    queryKey: ["deployment", GAME_ADDRESS],
    enabled: !!GAME_ADDRESS,
    queryFn: async () => {
      const code = await client!.getCode({ address: GAME_ADDRESS! });
      if (!code || code === "0x") throw new Error("Contract not deployed");
      // Interface/version sentinel prevents enabling a random address as the game.
      const budget = await client!.readContract({
        address: GAME_ADDRESS!,
        abi: cipherSkiesAbi,
        functionName: "BUDGET",
      });
      if (budget !== 24) throw new Error("Unexpected game contract");
      const turnSeconds = await client!.readContract({
        address: GAME_ADDRESS!,
        abi: cipherSkiesAbi,
        functionName: "TURN_SECONDS",
      });
      if (turnSeconds !== 180n) throw new Error("Unexpected game version");
      return true;
    },
    staleTime: 60_000,
  });
  const match = useReadContract({
    address: GAME_ADDRESS,
    abi: cipherSkiesAbi,
    functionName: "getMatch",
    args: [matchId ?? 0n],
    chainId: CHAIN_ID,
    query: {
      enabled: !!matchId && deployment.data === true,
      refetchInterval: 4000,
    },
  });
  const pilot =
    match.data?.pilots.findIndex(
      (p) => p.toLowerCase() === address?.toLowerCase(),
    ) ?? -1;
  const ownState = useReadContract({
    address: GAME_ADDRESS,
    abi: cipherSkiesAbi,
    functionName: "getPrivateState",
    args: [matchId ?? 0n, Math.max(pilot, 0)],
    chainId: CHAIN_ID,
    query: {
      enabled: !!matchId && pilot >= 0 && !!match.data?.aircraft[pilot]?.ready,
      refetchInterval: 4000,
    },
  });
  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries();
  }, [queryClient]);
  useWatchContractEvent({
    address: GAME_ADDRESS,
    abi: cipherSkiesAbi,
    chainId: CHAIN_ID,
    enabled: !!GAME_ADDRESS,
    onLogs: () => {
      void refresh();
    },
    pollingInterval: 4000,
  });
  const logs = useQuery({
    queryKey: [
      "flight-log",
      GAME_ADDRESS,
      matchId?.toString(),
      match.data?.turn,
      match.data?.status,
    ],
    enabled: !!GAME_ADDRESS && !!matchId && deployment.data === true,
    queryFn: async () => {
      const head = await client!.getBlockNumber();
      const recent = head > 2000n ? head - 2000n : 0n;
      const events = await client!.getContractEvents({
        address: GAME_ADDRESS!,
        abi: cipherSkiesAbi,
        eventName: "Action",
        args: { matchId: matchId! },
        fromBlock:
          DEPLOYMENT_BLOCK && DEPLOYMENT_BLOCK > recent
            ? DEPLOYMENT_BLOCK
            : recent,
        toBlock: head,
      });
      return events.slice(-30).reverse();
    },
  });
  const permitted =
    !!address && chainId === CHAIN_ID && deployment.data === true;
  const pending = !["idle", "success", "error"].includes(progress.phase);
  const report = (phase: Progress["phase"], label: string, hash?: Hex) => {
    if (alive.current) setProgress({ phase, label, hash });
  };
  function assertSession() {
    const current = getAccount(walletConfig);
    if (
      !alive.current ||
      current.address?.toLowerCase() !== address?.toLowerCase() ||
      current.chainId !== CHAIN_ID
    )
      throw new Error("Wallet or network changed");
  }
  async function run<T>(
    label: string,
    fn: () => Promise<T>,
  ): Promise<T | undefined> {
    if (busy.current) return;
    busy.current = true;
    try {
      if (!permitted)
        throw new Error(
          "Connect wallet on correct network with deployed contract",
        );
      assertSession();
      const result = await fn();
      assertSession();
      report("success", label);
      await refresh();
      return result;
    } catch (error) {
      report("error", publicError(error));
      return undefined;
    } finally {
      busy.current = false;
    }
  }
  async function send(action: WriteAction, fhe = false) {
    assertSession();
    // FHE randomness cannot run under eth_call. All FHE-mutating actions use explicit gas;
    // ordinary lifecycle actions are simulated before a signature is requested.
    if (!fhe) {
      report("simulating", "Checking action against current chain state");
      await client!.simulateContract<
        typeof cipherSkiesAbi,
        WriteAction["functionName"],
        WriteAction["args"],
        undefined,
        Address
      >({
        address: GAME_ADDRESS!,
        abi: cipherSkiesAbi,
        account: address!,
        ...action,
      });
    }
    assertSession();
    report("wallet", "Confirm transaction in your wallet");
    const hash = await writer.writeContractAsync<
      typeof cipherSkiesAbi,
      WriteAction["functionName"],
      WriteAction["args"],
      typeof CHAIN_ID
    >({
      address: GAME_ADDRESS!,
      abi: cipherSkiesAbi,
      chainId: CHAIN_ID,
      ...action,
      ...(fhe ? { gas: 8_000_000n } : {}),
    });
    report(
      "confirming",
      "Transaction submitted · waiting for confirmation",
      hash,
    );
    const receipt = await client!.waitForTransactionReceipt({
      hash,
      confirmations: 1,
      timeout: 180_000,
    });
    if (receipt.status !== "success") throw new Error("Transaction reverted");
    assertSession();
    return receipt;
  }
  function act(action: WriteAction, label: string, fhe = false) {
    return run(label, () => send(action, fhe));
  }
  async function create(classId: number, invited: Address = zeroAddress) {
    return run("Airspace created. Invite your opponent.", async () => {
      const receipt = await send({
        functionName: "createMatch",
        args: [classId, invited],
      });
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== GAME_ADDRESS!.toLowerCase()) continue;
        try {
          const event = decodeEventLog({
            abi: cipherSkiesAbi,
            eventName: "MatchCreated",
            data: log.data,
            topics: log.topics,
          });
          return event.args.matchId;
        } catch {
          /* unrelated event */
        }
      }
      throw new Error("Confirmed transaction did not contain match ID");
    });
  }
  function commit(values: Loadout) {
    return run(
      "Loadout encrypted and committed. Ready for launch.",
      async () => {
        report(
          "encrypting",
          "Encrypting six capabilities and generating input proof",
        );
        const encrypted = await sdk.encrypt({
          values: values.map((value) => ({
            type: "euint8" as const,
            value: BigInt(value),
          })),
          contractAddress: GAME_ADDRESS!,
          userAddress: address!,
        });
        assertSession();
        if (encrypted.encryptedValues.length !== 6)
          throw new Error("Unexpected encryption result");
        return send(
          {
            functionName: "submitLoadout",
            args: [
              matchId!,
              encrypted.encryptedValues as readonly [
                Hex,
                Hex,
                Hex,
                Hex,
                Hex,
                Hex,
              ],
              encrypted.inputProof,
            ],
          },
          true,
        );
      },
    );
  }
  function decrypt() {
    return run("Private telemetry unlocked for this wallet.", async () => {
      if (!ownState.data) throw new Error("Private state not available");
      const s = ownState.data;
      const handles = [
        s.hp,
        s.armor,
        s.stealth,
        s.ecm,
        s.power,
        s.primaryAmmo,
        s.secondaryAmmo,
        s.scanQuality,
        s.lastHit,
      ];
      report("authorizing", "Authorize private decryption in your wallet");
      const data = await sdk.decryption.decryptValues(
        handles.map((encryptedValue) => ({
          encryptedValue,
          contractAddress: GAME_ADDRESS!,
        })),
      );
      assertSession();
      const values = handles.map((h) => Number(data[h]));
      if (values.some((v) => !Number.isFinite(v)))
        throw new Error("Incomplete decrypted state");
      setPrivateValues({ handles, values });
    });
  }
  function settle() {
    return run("KMS proof verified onchain.", async () => {
      const current = match.data;
      if (!current || current.status !== 2)
        throw new Error("No pending result");
      report(
        "decrypting",
        "Fetching the public result and KMS signature proof",
      );
      const proof = await sdk.decryption.decryptPublicValues([current.result]);
      assertSession();
      const result = Number(proof.clearValues[current.result]);
      return send({
        functionName: "claimWin",
        args: [matchId!, current.pendingTurn, result, proof.decryptionProof],
      });
    });
  }
  // Stale handles cannot be presented as current intelligence.
  const s = ownState.data;
  const currentHandles = s
    ? [
        s.hp,
        s.armor,
        s.stealth,
        s.ecm,
        s.power,
        s.primaryAmmo,
        s.secondaryAmmo,
        s.scanQuality,
        s.lastHit,
      ]
    : [];
  const intel =
    privateValues &&
    privateValues.handles.every((h, i) => h === currentHandles[i])
      ? privateValues.values
      : undefined;
  useEffect(() => {
    setPrivateValues(undefined);
  }, [matchId]);
  return {
    address,
    chainId,
    match,
    ownState,
    pilot,
    progress,
    pending,
    permitted,
    deployment,
    logs,
    intel,
    refresh,
    create,
    commit,
    decrypt,
    settle,
    issue:
      CONFIG_ERROR ||
      (!GAME_ADDRESS
        ? "Sepolia deployment is not configured. Real multiplayer stays locked until a verified contract address is supplied."
        : deployment.isError
          ? "Could not verify the game contract. Check the address and RPC, then retry."
          : undefined),
    join: (classId: number) =>
      act(
        { functionName: "joinMatch", args: [matchId!, classId] },
        "Joined the airspace.",
      ),
    start: () =>
      act(
        { functionName: "startMatch", args: [matchId!] },
        "Both pilots are airborne.",
      ),
    move: (p: Position) =>
      act(
        {
          functionName: "move",
          args: [matchId!, p.x, p.y, p.altitude, p.facing],
        },
        "Maneuver confirmed.",
        true,
      ),
    scan: () =>
      act(
        { functionName: "scan", args: [matchId!] },
        "Scan computed. Decrypt private intel to inspect it.",
        true,
      ),
    engage: (secondary: boolean) =>
      act(
        { functionName: "engage", args: [matchId!, secondary] },
        "Shot computed. Verify its result to continue.",
        true,
      ),
    timeout: () =>
      act(
        { functionName: "forfeitTimedOutMatch", args: [matchId!] },
        "Timeout resolved onchain.",
      ),
  };
}
export type GameController = ReturnType<typeof useGame>;
