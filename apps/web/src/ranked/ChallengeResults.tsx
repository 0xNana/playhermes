import { useEffect, useRef, useState } from "react";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import {
  useAccount,
  usePublicClient,
  useReadContract,
  useWriteContract,
} from "wagmi";
import { getAccount } from "wagmi/actions";
import { zeroAddress, zeroHash, type Hex } from "viem";
import { shortAddress } from "@hermes/shared";
import { hermesRankedAbi } from "@hermes/shared/ranked-abi";
import { decodeRankedScore, RANKED_CHAIN_ID } from "@hermes/shared/ranked";
import { walletConfig } from "../providers";
import { publicError } from "../session";

const statusCode = {
  unknown: 0,
  open: 1,
  awaitingProof: 2,
  finalized: 3,
  expired: 4,
} as const;

export function ChallengeResults({
  address,
  challengeId,
  confirmations,
}: {
  address: Hex;
  challengeId: bigint;
  confirmations: number;
}) {
  const rpc = usePublicClient({ chainId: RANKED_CHAIN_ID });
  const { address: wallet, chainId } = useAccount();
  const sdk = useZamaSDK();
  const { writeContractAsync } = useWriteContract();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState<{ handle: Hex; value: number }>();
  const scope = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    return () => controller.abort();
  }, []);

  const contract = {
    address,
    abi: hermesRankedAbi,
    chainId: RANKED_CHAIN_ID,
  } as const;
  const challenge = useReadContract({
    ...contract,
    functionName: "getChallenge",
    args: [challengeId],
  });
  const resultQuery = useReadContract({
    ...contract,
    functionName: "getChallengeResult",
    args: [challengeId],
    query: { refetchInterval: 5_000 },
  });
  const canSign = !!wallet && chainId === RANKED_CHAIN_ID;
  const runIdQuery = useReadContract({
    ...contract,
    functionName: "runByChallenge",
    args: [challengeId, wallet ?? zeroAddress],
    query: { enabled: canSign, refetchInterval: 5_000 },
  });
  const runId = runIdQuery.data ?? 0n;
  const run = useReadContract({
    ...contract,
    functionName: "getRun",
    args: [runId],
    query: { enabled: canSign && runId !== 0n, refetchInterval: 5_000 },
  });
  const ownedRun = run.data;
  const ownHandle =
    canSign &&
    ownedRun?.pilot.toLowerCase() === wallet?.toLowerCase() &&
    ownedRun?.challengeId === challengeId &&
    ownedRun.scoreHandle !== zeroHash
      ? ownedRun.scoreHandle
      : undefined;
  const revealedScore =
    ownHandle && revealed?.handle === ownHandle ? revealed.value : undefined;

  function assertWallet(signal: AbortSignal) {
    const current = getAccount(walletConfig);
    if (
      signal.aborted ||
      !wallet ||
      current.address?.toLowerCase() !== wallet.toLowerCase() ||
      current.chainId !== RANKED_CHAIN_ID
    ) {
      throw new Error("Pilot wallet or network changed");
    }
  }

  async function action(
    label: string,
    fn: (signal: AbortSignal) => Promise<void>,
  ) {
    const signal = scope.current?.signal;
    if (!signal || busy) return;
    setError("");
    setBusy(label);
    try {
      assertWallet(signal);
      await fn(signal);
    } catch (cause) {
      if (!signal.aborted) setError(publicError(cause));
    } finally {
      if (!signal.aborted) setBusy("");
    }
  }

  async function reveal(signal: AbortSignal) {
    if (!ownHandle) return;
    const values = await sdk.decryption.decryptValues(
      [{ encryptedValue: ownHandle, contractAddress: address }],
      { signal },
    );
    assertWallet(signal);
    setRevealed({
      handle: ownHandle,
      value: decodeRankedScore(values[ownHandle]),
    });
  }

  const [result, creatorRecorded, invitedRecorded] = resultQuery.data ?? [];

  async function publish(signal: AbortSignal) {
    if (!result || result.status !== statusCode.awaitingProof || !rpc) return;
    const { outcomeHandle, contextHandle } = result;
    const proof = await sdk.decryption.decryptPublicValues(
      [outcomeHandle, contextHandle],
      { signal },
    );
    assertWallet(signal);
    const [current] = await rpc.readContract({
      address,
      abi: hermesRankedAbi,
      functionName: "getChallengeResult",
      args: [challengeId],
    });
    assertWallet(signal);
    if (current.status !== statusCode.awaitingProof) {
      await resultQuery.refetch();
      return;
    }
    setBusy("Confirm the result transaction in your wallet…");
    const hash = await writeContractAsync({
      ...contract,
      functionName: "finalizeChallenge",
      args: [challengeId, proof.abiEncodedClearValues, proof.decryptionProof],
    });
    if (!signal.aborted) setBusy("Waiting for Sepolia confirmation…");
    const receipt = await rpc.waitForTransactionReceipt({
      hash,
      confirmations,
    });
    if (receipt.status !== "success")
      throw new Error("Challenge result transaction reverted");
    if (!signal.aborted) await resultQuery.refetch();
  }

  if (challenge.isError || resultQuery.isError) {
    return (
      <section className="ranked-panel">
        <h2>Challenge result</h2>
        <p role="alert">Could not read this challenge from Sepolia.</p>
      </section>
    );
  }
  if (!result || !challenge.data) {
    return (
      <section className="ranked-panel">
        <h2>Challenge result</h2>
        <p role="status">Loading duel results…</p>
      </section>
    );
  }
  if (result.status === statusCode.unknown) {
    return (
      <section className="ranked-panel">
        <h2>Challenge result</h2>
        <p>
          Duel {challengeId.toString()} wasn’t found. Check your invite link.
        </p>
      </section>
    );
  }

  const { creator, invited, entryDeadline, submissionDeadline } =
    challenge.data;
  const hostWon = result.outcome === 1;
  const winner = hostWon ? creator : invited;
  const pilot = wallet?.toLowerCase();
  const isParticipant =
    pilot === creator.toLowerCase() || pilot === invited.toLowerCase();
  const outcome =
    result.outcome === 0
      ? "Verified draw"
      : isParticipant
        ? pilot === winner.toLowerCase()
          ? "You won"
          : "You lost"
        : "Verified winner";
  return (
    <section className="ranked-panel" aria-labelledby="challenge-result">
      <h2 id="challenge-result">Duel {challengeId.toString()} results</h2>
      <ul className="ranked-history">
        <li>
          <span>
            Host pilot · <span title={creator}>{shortAddress(creator)}</span>
          </span>
          <strong>{creatorRecorded ? "Score in" : "Waiting for score"}</strong>
        </li>
        <li>
          <span>
            Invited pilot · <span title={invited}>{shortAddress(invited)}</span>
          </span>
          <strong>{invitedRecorded ? "Score in" : "Waiting for score"}</strong>
        </li>
      </ul>
      {result.status === statusCode.open && (
        <dl className="ranked-deadlines">
          <div>
            <dt>Entries close</dt>
            <dd>{new Date(Number(entryDeadline) * 1000).toLocaleString()}</dd>
          </div>
          <div>
            <dt>Scores due</dt>
            <dd>
              {new Date(Number(submissionDeadline) * 1000).toLocaleString()}
            </dd>
          </div>
        </dl>
      )}
      {result.status === statusCode.awaitingProof && (
        <>
          <p>
            Both scores are in. Publish the verified winner or draw. The exact
            scores stay private.
          </p>
          {canSign ? (
            <button
              className="arcade-primary"
              disabled={!!busy}
              onClick={() =>
                void action("Preparing the verified result…", publish)
              }
            >
              Publish verified result
            </button>
          ) : (
            <p>Connect a Sepolia wallet to publish the result.</p>
          )}
        </>
      )}
      {result.status === statusCode.finalized && (
        <p role="status">
          <strong>{outcome}</strong>
          {result.outcome !== 0 && (
            <>
              {" · "}
              {hostWon ? "Host pilot wins" : "Invited pilot wins"} ·{" "}
              <span title={winner}>{shortAddress(winner)}</span>
            </>
          )}
        </p>
      )}
      {result.status === statusCode.expired && (
        <p role="status">Challenge expired before both scores were recorded.</p>
      )}
      {ownHandle &&
        (revealedScore === undefined ? (
          <button
            className="arcade-secondary"
            disabled={!!busy}
            onClick={() =>
              void action("Authorizing your private score…", reveal)
            }
          >
            Reveal my score
          </button>
        ) : (
          <div className="ranked-private-score">
            <p>
              Your score{" "}
              <strong>{revealedScore.toLocaleString("en-US")}</strong>
            </p>
            <button
              className="arcade-secondary"
              onClick={() => setRevealed(undefined)}
            >
              Hide score
            </button>
          </div>
        ))}
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
