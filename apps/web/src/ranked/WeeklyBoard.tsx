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
import {
  decodeRankedScore,
  RANKED_CHAIN_ID,
  WEEKLY_CAPACITY,
  WEEKLY_STATUS,
} from "@hermes/shared/ranked";
import { walletConfig } from "../providers";
import { publicError } from "../session";

export function WeeklyBoard({
  address,
  weekId,
  confirmations,
}: {
  address: Hex;
  weekId: bigint;
  confirmations: number;
}) {
  const { address: wallet, chainId } = useAccount();
  const rpc = usePublicClient({ chainId: RANKED_CHAIN_ID });
  const sdk = useZamaSDK();
  const { writeContractAsync } = useWriteContract();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState<{ handle: Hex; value: number }>();
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => operation.current?.abort(), []);

  const contract = {
    address,
    abi: hermesRankedAbi,
    chainId: RANKED_CHAIN_ID,
  } as const;
  const board = useReadContract({
    ...contract,
    functionName: "getWeek",
    args: [weekId],
    query: { refetchInterval: 5_000 },
  });
  const canSign = !!wallet && chainId === RANKED_CHAIN_ID;
  const best = useReadContract({
    ...contract,
    functionName: "getWeeklyBest",
    args: [weekId, wallet ?? zeroAddress],
    query: { enabled: canSign, refetchInterval: 5_000 },
  });
  const handle =
    canSign && best.data?.[0] !== zeroHash ? best.data?.[0] : undefined;
  const privateValue =
    handle && revealed?.handle === handle ? revealed.value : undefined;
  const view = board.data;

  function assertPilot(signal: AbortSignal) {
    const current = getAccount(walletConfig);
    if (
      signal.aborted ||
      !wallet ||
      current.chainId !== RANKED_CHAIN_ID ||
      current.address?.toLowerCase() !== wallet.toLowerCase()
    )
      throw new Error("Wallet or network changed");
  }

  async function act(
    label: string,
    fn: (signal: AbortSignal) => Promise<void>,
  ) {
    if (busy) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(label);
    setError("");
    try {
      assertPilot(controller.signal);
      await fn(controller.signal);
    } catch (cause) {
      if (!controller.signal.aborted) setError(publicError(cause));
    } finally {
      if (!controller.signal.aborted) setBusy("");
    }
  }

  async function confirm(hash: Hex, signal: AbortSignal) {
    if (!rpc) return;
    if (!signal.aborted) setBusy("Waiting for Sepolia confirmation…");
    const receipt = await rpc.waitForTransactionReceipt({
      hash,
      confirmations,
    });
    if (receipt.status !== "success")
      throw new Error("Weekly transaction reverted");
    if (!signal.aborted) await board.refetch();
  }

  async function rank(signal: AbortSignal) {
    if (!view || view.status !== WEEKLY_STATUS.ranking || !rpc) return;
    const hash = await writeContractAsync({
      ...contract,
      functionName: "advanceWeek",
      args: [weekId, view.cursor],
    });
    await confirm(hash, signal);
  }

  async function publish(signal: AbortSignal) {
    if (view?.status !== WEEKLY_STATUS.awaitingProof || !rpc) return;
    const handles = await rpc.readContract({
      address,
      abi: hermesRankedAbi,
      functionName: "weeklyProofHandles",
      args: [weekId],
    });
    const proof = await sdk.decryption.decryptPublicValues([...handles], {
      signal,
    });
    assertPilot(signal);
    const latest = await rpc.readContract({
      address,
      abi: hermesRankedAbi,
      functionName: "getWeek",
      args: [weekId],
    });
    assertPilot(signal);
    if (latest.status !== WEEKLY_STATUS.awaitingProof) {
      await board.refetch();
      return;
    }
    setBusy("Confirm the podium transaction in your wallet…");
    const hash = await writeContractAsync({
      ...contract,
      functionName: "finalizeWeek",
      args: [weekId, proof.abiEncodedClearValues, proof.decryptionProof],
    });
    await confirm(hash, signal);
  }

  async function reveal(signal: AbortSignal) {
    if (!handle) return;
    const values = await sdk.decryption.decryptValues(
      [{ encryptedValue: handle, contractAddress: address }],
      { signal },
    );
    assertPilot(signal);
    setRevealed({ handle, value: decodeRankedScore(values[handle]) });
  }

  if (board.isError)
    return <p role="alert">Could not read this week from Sepolia.</p>;
  if (!view)
    return <p role="status">Reading the weekly leaderboard from Sepolia…</p>;
  if (view.status === WEEKLY_STATUS.unknown)
    return <p>No board for week {weekId.toString()} on this deployment.</p>;

  const winners = view.podium.filter((pilot) => pilot !== zeroAddress);
  const placement =
    winners.findIndex(
      (pilot) => pilot.toLowerCase() === wallet?.toLowerCase(),
    ) + 1;
  return (
    <section className="ranked-panel" aria-labelledby="weekly-board">
      <h2 id="weekly-board">Week {weekId.toString()}</h2>
      <dl className="ranked-deadlines">
        <div>
          <dt>Entry cutoff</dt>
          <dd>
            {new Date(Number(view.entryDeadline) * 1000).toLocaleString()}
          </dd>
        </div>
        <div>
          <dt>Score cutoff</dt>
          <dd>
            {new Date(Number(view.submissionDeadline) * 1000).toLocaleString()}
          </dd>
        </div>
        <div>
          <dt>Participants</dt>
          <dd>
            {view.participants} / {WEEKLY_CAPACITY}
          </dd>
        </div>
        <div>
          <dt>Pilots scored</dt>
          <dd>{view.scored}</dd>
        </div>
      </dl>
      {view.status === WEEKLY_STATUS.open && (
        <p>
          Entries are open. Weekly standings are published after the score
          cutoff.
        </p>
      )}
      {view.status === WEEKLY_STATUS.grace && (
        <p>
          Entries are closed. Already committed flights can still record scores
          before their deadlines.
        </p>
      )}
      {view.status === WEEKLY_STATUS.ranking && (
        <>
          <p role="status">
            Ranking progress · {view.cursor} / {view.participants} roster slots
            processed
          </p>
          {canSign ? (
            <button
              className="arcade-secondary"
              disabled={!!busy}
              onClick={() =>
                void act("Confirm the ranking step in your wallet…", rank)
              }
            >
              Process next ranking step
            </button>
          ) : (
            <p>Connect a Sepolia wallet to advance settlement.</p>
          )}
        </>
      )}
      {view.status === WEEKLY_STATUS.awaitingProof && (
        <>
          <p>
            The roster is frozen. The podium is ready for proof verification.
          </p>
          {canSign ? (
            <button
              className="arcade-primary"
              disabled={!!busy}
              onClick={() =>
                void act("Requesting the ordered Zama proof…", publish)
              }
            >
              Publish verified podium
            </button>
          ) : (
            <p>Connect a Sepolia wallet to publish the podium.</p>
          )}
        </>
      )}
      {view.status === WEEKLY_STATUS.finalized && (
        <>
          <h3>Verified Top 3</h3>
          {winners.length ? (
            <ol className="ranked-podium">
              {winners.map((pilot) => (
                <li key={pilot}>
                  <span title={pilot}>{shortAddress(pilot)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p>No eligible scores were recorded this week.</p>
          )}
          {canSign && best.data?.[1] && best.data[1] !== 0n ? (
            <p>
              {placement
                ? `Your place · ${placement}`
                : "You finished outside the Top 3."}
            </p>
          ) : null}
        </>
      )}
      {handle &&
        (privateValue === undefined ? (
          <button
            className="arcade-secondary"
            disabled={!!busy}
            onClick={() => void act("Authorizing your weekly best…", reveal)}
          >
            Reveal my weekly best
          </button>
        ) : (
          <div className="ranked-private-score">
            <p>
              Your weekly best{" "}
              <strong>{privateValue.toLocaleString("en-US")}</strong>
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
