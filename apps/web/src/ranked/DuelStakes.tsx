import { useEffect, useRef, useState } from "react";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import {
  useAccount,
  usePublicClient,
  useReadContract,
  useWriteContract,
} from "wagmi";
import { getAccount } from "wagmi/actions";
import {
  encodeAbiParameters,
  formatUnits,
  isAddressEqual,
  parseEventLogs,
  parseUnits,
  zeroAddress,
  zeroHash,
  type Hex,
} from "viem";
import { RANKED_CHAIN_ID } from "@hermes/shared/ranked";
import { hermesStakedRankedAbi } from "@hermes/shared/staked-ranked-abi";
import { hermesDuelStakesAbi } from "@hermes/shared/duel-stakes-abi";
import { duelStakeTokenAbi } from "@hermes/shared/duel-stake-token-abi";
import { walletConfig } from "../providers";
import { publicError } from "../session";

const testnetToken = "0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639";
const limit = ((1n << 64n) - 1n) / 2n;
const funding = { empty: 0, pending: 1, funded: 2, incorrect: 3 } as const;
const dispositions = {
  open: 0,
  refund: 1,
  draw: 2,
  host: 3,
  guest: 4,
} as const;
const fundingLabels = [
  "Waiting for stake",
  "Awaiting verification",
  "Funded",
  "Incorrect deposit",
] as const;
const stakeEvents = {
  fund: "DepositPending",
  confirmDeposit: "DepositChecked",
  claim: "PayoutPending",
  confirmPayout: "PayoutChecked",
} as const;
type StakeAction = keyof typeof stakeEvents;

export function parseDuelStake(value: string, decimals: number) {
  if (value.length > 80 || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return;
  if ((value.split(".")[1]?.length ?? 0) > decimals) return;
  const amount = parseUnits(value, decimals);
  if (amount > 0n && amount <= limit) return amount;
}

export function useDuelStakes(
  address: Hex,
  duelId: bigint | undefined,
  enabled: boolean,
) {
  const escrowRead = useReadContract({
    address,
    abi: hermesStakedRankedAbi,
    functionName: "duelStakes",
    chainId: RANKED_CHAIN_ID,
    query: { enabled },
  });
  const escrow = enabled ? escrowRead.data : undefined;
  const escrowContract = {
    address: escrow,
    abi: hermesDuelStakesAbi,
    chainId: RANKED_CHAIN_ID,
  } as const;
  const token = useReadContract({
    ...escrowContract,
    functionName: "token",
    query: { enabled: Boolean(escrow) },
  });
  const decimals = useReadContract({
    ...escrowContract,
    functionName: "tokenDecimals",
    query: { enabled: Boolean(escrow) },
  });
  const details = useReadContract({
    ...escrowContract,
    functionName: "getStake",
    args: [duelId ?? 0n],
    query: { enabled: Boolean(escrow && duelId), refetchInterval: 5_000 },
  });
  const verified =
    escrow &&
    token.data &&
    isAddressEqual(token.data, testnetToken) &&
    decimals.data !== undefined;
  const value = details.data;
  return {
    escrow: verified ? escrow : undefined,
    decimals: verified ? decimals.data : undefined,
    details: value,
    canEnter:
      !enabled ||
      Boolean(
        verified &&
        value &&
        (value.amount === 0n ||
          (value.fundingOpen &&
            value.hostFunding === funding.funded &&
            value.guestFunding === funding.funded)),
      ),
    error:
      escrowRead.isError ||
      token.isError ||
      decimals.isError ||
      details.isError ||
      Boolean(token.data && !isAddressEqual(token.data, testnetToken)),
    refetch: details.refetch,
  };
}

type StakeDetails = NonNullable<ReturnType<typeof useDuelStakes>["details"]>;

export function DuelStakePanel({
  escrow,
  duelId,
  details,
  decimals,
  confirmations,
  onUpdate,
}: {
  escrow: Hex;
  duelId: bigint;
  details: StakeDetails;
  decimals: number;
  confirmations: number;
  onUpdate: () => Promise<unknown>;
}) {
  const { address: wallet, chainId } = useAccount();
  const sdk = useZamaSDK();
  const client = usePublicClient({ chainId: RANKED_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [awaitingUpdate, setAwaitingUpdate] = useState<string>();
  const [emptyDeposit, setEmptyDeposit] = useState(false);
  const active = useRef<AbortController | null>(null);
  const isHost = Boolean(wallet && isAddressEqual(wallet, details.host));
  const isPilot = Boolean(
    isHost || (wallet && isAddressEqual(wallet, details.guest)),
  );
  const escrowContract = {
    address: escrow,
    abi: hermesDuelStakesAbi,
    chainId: RANKED_CHAIN_ID,
  } as const;
  const mine = useReadContract({
    ...escrowContract,
    functionName: "getDeposit",
    args: [duelId, wallet ?? zeroAddress],
    query: { enabled: isPilot, refetchInterval: 5_000 },
  });
  const deposit = mine.data;
  const depositState = deposit
    ? `${deposit.funding}:${deposit.fundingProof}:${deposit.payoutProof}:${deposit.paid}`
    : undefined;
  const syncing =
    awaitingUpdate !== undefined && depositState === awaitingUpdate;
  const ownFunding = isHost ? details.hostFunding : details.guestFunding;
  const canSign = isPilot && chainId === RANKED_CHAIN_ID && Boolean(client);
  const open = details.outcome === dispositions.open;
  const won =
    isPilot &&
    details.outcome === (isHost ? dispositions.host : dispositions.guest);
  const refund =
    details.outcome === dispositions.draw ||
    details.outcome === dispositions.refund ||
    deposit?.funding === funding.incorrect;
  const canClaim =
    deposit &&
    deposit.funding !== funding.empty &&
    !deposit.paid &&
    (won || refund);

  useEffect(() => {
    setPending(false);
    setError("");
    setAwaitingUpdate(undefined);
    setEmptyDeposit(false);
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [duelId, escrow, wallet, chainId]);

  useEffect(() => {
    if (awaitingUpdate && depositState && depositState !== awaitingUpdate)
      setAwaitingUpdate(undefined);
  }, [awaitingUpdate, depositState]);

  function assertWallet(signal: AbortSignal, expected: Hex) {
    const current = getAccount(walletConfig);
    if (
      signal.aborted ||
      !current.address ||
      !isAddressEqual(current.address, expected) ||
      current.chainId !== RANKED_CHAIN_ID
    )
      throw new Error("Pilot wallet or network changed.");
  }

  async function transact(kind: StakeAction, handle?: Hex) {
    if (
      !canSign ||
      !wallet ||
      !client ||
      !depositState ||
      syncing ||
      active.current
    )
      return;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setPending(true);
    setError("");
    setEmptyDeposit(false);
    try {
      assertWallet(signal, wallet);
      let hash: Hex;
      if (kind === "fund") {
        const input = await sdk.encrypt(
          {
            values: [{ value: details.amount, type: "euint64" }],
            contractAddress: testnetToken,
            userAddress: wallet,
          },
          { signal },
        );
        assertWallet(signal, wallet);
        hash = await writeContractAsync({
          address: testnetToken,
          abi: duelStakeTokenAbi,
          functionName: "confidentialTransferAndCall",
          args: [
            escrow,
            input.encryptedValues[0],
            input.inputProof,
            encodeAbiParameters([{ type: "uint256" }], [duelId]),
          ],
          account: wallet,
          chainId: RANKED_CHAIN_ID,
        });
      } else if (kind === "claim") {
        hash = await writeContractAsync({
          ...escrowContract,
          functionName: "claim",
          args: [duelId],
          account: wallet,
        });
      } else {
        if (!handle || handle === zeroHash)
          throw new Error("The proof is no longer pending.");
        const proof = await sdk.decryption.decryptPublicValues([handle], {
          signal,
        });
        assertWallet(signal, wallet);
        hash = await writeContractAsync({
          ...escrowContract,
          functionName:
            kind === "confirmDeposit" ? "verifyDeposit" : "verifyPayout",
          args: [
            duelId,
            wallet,
            proof.abiEncodedClearValues,
            proof.decryptionProof,
          ],
          account: wallet,
        });
      }
      let cancelled = false;
      const receipt = await client.waitForTransactionReceipt({
        hash,
        confirmations,
        onReplaced: ({ reason }) => {
          cancelled = reason !== "repriced";
        },
      });
      if (cancelled || receipt.status !== "success")
        throw new Error("The stake transaction did not settle.");
      assertWallet(signal, wallet);
      const change = parseEventLogs({
        abi: hermesDuelStakesAbi,
        eventName: stakeEvents[kind],
        logs: receipt.logs.filter((log) => isAddressEqual(log.address, escrow)),
      }).find(
        (event) =>
          event.args.duelId === duelId &&
          isAddressEqual(event.args.pilot, wallet),
      );
      if (!change) {
        setError(
          "Sepolia confirmed the transaction without a matching stake update. Check your duel and wallet before retrying.",
        );
      } else {
        setAwaitingUpdate(depositState);
        setEmptyDeposit(
          change.eventName === "DepositChecked" &&
            change.args.funding === funding.empty,
        );
      }
      await Promise.all([mine.refetch(), onUpdate()]);
    } catch (reason) {
      if (!signal.aborted) setError(publicError(reason));
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPending(false);
      }
    }
  }

  let nextAction:
    | { kind: StakeAction; label: string; handle?: Hex }
    | undefined;
  if (canSign && !pending && !syncing && deposit) {
    if (deposit.payoutProof !== zeroHash) {
      nextAction = {
        kind: "confirmPayout",
        label: "Verify transfer",
        handle: deposit.payoutProof,
      };
    } else if (canClaim) {
      nextAction = {
        kind: "claim",
        label: won ? "Claim prize" : "Claim refund",
      };
    } else if (details.fundingOpen && open && ownFunding === deposit.funding) {
      if (deposit.funding === funding.empty) {
        nextAction = {
          kind: "fund",
          label: emptyDeposit ? "Retry deposit" : "Accept and deposit stake",
        };
      } else if (deposit.funding === funding.pending) {
        nextAction = {
          kind: "confirmDeposit",
          label: "Verify deposit",
          handle: deposit.fundingProof,
        };
      }
    }
  }

  const prize = formatUnits(details.amount * 2n, decimals);
  return (
    <section className="ranked-panel" aria-labelledby="duel-stake-heading">
      <h2 id="duel-stake-heading">Duel stake</h2>
      <p>
        {formatUnits(details.amount, decimals)} testnet cUSDC per pilot ·{" "}
        {prize} to the winner
      </p>
      <ul className="ranked-history">
        <li>
          <span>Host pilot</span>
          <strong>{fundingLabels[details.hostFunding]}</strong>
        </li>
        <li>
          <span>Invited pilot</span>
          <strong>{fundingLabels[details.guestFunding]}</strong>
        </li>
      </ul>
      <p>
        Both stakes must clear before takeoff. Draws, missing scores, and
        results that miss the proof deadline are refundable.
      </p>
      <p>
        Stake deadline{" "}
        {new Date(Number(details.entryDeadline) * 1_000).toLocaleString()} ·
        Proof deadline{" "}
        {new Date(Number(details.proofDeadline) * 1_000).toLocaleString()}
      </p>
      {details.outcome === dispositions.refund && (
        <p>The duel expired. Deposited stakes can be refunded.</p>
      )}
      {details.outcome === dispositions.draw && (
        <p>Draw verified. Both pilots can reclaim their stakes.</p>
      )}
      {won && <p>You won. Your prize is ready to claim.</p>}
      {deposit?.paid && <p role="status">Transfer verified.</p>}
      {pending && (
        <p role="status">
          Check your wallet and wait for Sepolia confirmation.
        </p>
      )}
      {!pending && syncing && (
        <p role="status">Transaction confirmed. Updating your stake status…</p>
      )}
      {!pending &&
        !syncing &&
        isPilot &&
        open &&
        deposit?.funding === funding.funded && (
          <p role="status">
            {details.hostFunding === funding.funded &&
            details.guestFunding === funding.funded
              ? "Both stakes are verified."
              : "Your stake is verified. Waiting for the other pilot."}
          </p>
        )}
      {emptyDeposit && (
        <p role="alert">
          No cUSDC reached this duel. Check that your Sepolia wallet holds
          enough cUSDC (Mock) before retrying.{" "}
          <a href="https://playground.chriswilder.xyz/">Get testnet cUSDC</a>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {mine.isError && (
        <p role="alert">Could not check your stake. Refresh to try again.</p>
      )}
      {nextAction && (
        <button
          type="button"
          onClick={() => void transact(nextAction.kind, nextAction.handle)}
        >
          {nextAction.label}
        </button>
      )}
    </section>
  );
}
