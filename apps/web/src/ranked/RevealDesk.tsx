import { useEffect, useRef, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import {
  useAccount,
  useBlock,
  usePublicClient,
  useReadContract,
  useReadContracts,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import { getAccount } from "wagmi/actions";
import {
  BaseError,
  ContractFunctionRevertedError,
  erc20Abi,
  formatUnits,
  isAddress,
  isAddressEqual,
  parseEventLogs,
  zeroAddress,
  zeroHash,
  type Hex,
} from "viem";
import { hermesRankedEscrowAbi } from "@hermes/shared/ranked-escrow-abi";
import {
  decodeRankedScore,
  RANKED_CHAIN_ID,
  WEEKLY_STATUS,
} from "@hermes/shared/ranked";
import { walletConfig } from "../providers";
import { publicError } from "../session";
import { RankedHeading } from "./RankedHeading";

const token = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
const decimals = 6;
const price = 1_000_000n;
const status = {
  unknown: 0,
  pending: 1,
  accepted: 2,
  declined: 3,
  refunded: 4,
} as const;
const consent =
  "Acceptance gives the buyer permanent access to this snapshot. The buyer can share the score after decrypting it.";
const lookup = { refetchInterval: 5_000 };

class RevealFlowError extends Error {}

function revealError(error: unknown) {
  if (error instanceof RevealFlowError) return error.message;
  if (error instanceof BaseError) {
    const revert = error.walk(
      (cause) => cause instanceof ContractFunctionRevertedError,
    );
    if (revert instanceof ContractFunctionRevertedError) {
      switch (revert.data?.errorName) {
        case "RevealExpired":
        case "RevealNotPending":
        case "RevealNotRefundable":
          return "The request state changed. Review the latest status before taking another action.";
        case "CompetitionNotSettled":
          return "The snapshot's competition must close and finalize before opening escrow.";
        case "ERC20InsufficientAllowance":
          return "Approve 1 Sepolia demo USDC before opening escrow.";
      }
    }
  }
  const fallback = publicError(error);
  return fallback.includes("the match")
    ? "Could not complete the reveal action. Review the latest request and try again."
    : fallback;
}

function onchainId(value: string | null) {
  return value && /^[1-9]\d{0,77}$/.test(value) && BigInt(value) < 2n ** 256n
    ? BigInt(value)
    : undefined;
}

function requestUrl(address: Hex, requestId: bigint) {
  return `/ranked?reveal&contract=${address}&request=${requestId}`;
}

function localTimeInput(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function timeLabel(seconds: bigint) {
  const date = new Date(Number(seconds) * 1_000);
  return Number.isFinite(date.getTime())
    ? `${date.toISOString().slice(0, 19).replace("T", " ")} UTC`
    : `${seconds} (Unix seconds)`;
}

export function RevealDesk({ address }: { address: Hex }) {
  const params = new URLSearchParams(location.search);
  const snapshotId = onchainId(params.get("snapshot"));
  const linkedContract = params.get("contract");
  const wrongDeployment =
    !!linkedContract &&
    (!isAddress(linkedContract) || !isAddressEqual(linkedContract, address));
  const [requestId, setRequestId] = useState(() =>
    onchainId(params.get("request")),
  );
  const [expiryInput, setExpiryInput] = useState(() =>
    localTimeInput(new Date(Date.now() + 86_400_000)),
  );
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [transaction, setTransaction] = useState<Hex>();
  const [revealed, setRevealed] = useState<{
    buyer: Hex;
    handle: Hex;
    value: number;
  }>();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const scope = useRef<AbortController | null>(null);
  const { address: wallet, chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const rpc = usePublicClient({ chainId: RANKED_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const sdk = useZamaSDK();

  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    setRevealed(undefined);
    setMessage("");
    setError("");
    setTransaction(undefined);
    setBusy(false);
    locked.current = false;
    return () => controller.abort();
  }, [wallet, chainId]);

  const contract = {
    address,
    abi: hermesRankedEscrowAbi,
    chainId: RANKED_CHAIN_ID,
  } as const;
  const tokenContract = {
    address: token,
    abi: erc20Abi,
    chainId: RANKED_CHAIN_ID,
  } as const;
  const configuration = useReadContracts({
    contracts: [
      { ...contract, functionName: "demoToken" },
      { ...contract, functionName: "DEMO_TOKEN_DECIMALS" },
      { ...contract, functionName: "REVEAL_PRICE" },
    ],
    allowFailure: false,
    query: { enabled: !wrongDeployment },
  });
  const validToken =
    !!configuration.data &&
    isAddressEqual(configuration.data[0], token) &&
    configuration.data[1] === decimals &&
    configuration.data[2] === price;
  const now = useBlock({
    chainId: RANKED_CHAIN_ID,
    query: { ...lookup, enabled: !wrongDeployment },
  });
  const timestamp = now.isError ? undefined : now.data?.timestamp;
  const canSign = !!wallet && chainId === RANKED_CHAIN_ID;
  const canRead = validToken && !configuration.isError && !wrongDeployment;
  const compose = canRead && !!snapshotId && !requestId;
  const snapshot = useReadContract({
    ...contract,
    functionName: "getRun",
    args: [snapshotId ?? 0n],
    query: { ...lookup, enabled: compose },
  });
  const run = snapshot.data;
  const challengeId = run?.challengeId ?? 0n;
  const weekId = run?.weekId ?? 0n;
  const challenge = useReadContract({
    ...contract,
    functionName: "getChallenge",
    args: [challengeId],
    query: { enabled: compose && challengeId !== 0n },
  });
  const challengeResult = useReadContract({
    ...contract,
    functionName: "getChallengeResult",
    args: [challengeId],
    query: { ...lookup, enabled: compose && challengeId !== 0n },
  });
  const week = useReadContract({
    ...contract,
    functionName: "getWeek",
    args: [weekId],
    query: { ...lookup, enabled: compose && weekId !== 0n },
  });
  const read = useReadContract({
    ...contract,
    functionName: "getRevealRequest",
    args: [requestId ?? 0n],
    query: { ...lookup, enabled: canRead && !!requestId },
  });
  const allowance = useReadContract({
    ...tokenContract,
    functionName: "allowance",
    args: [wallet ?? zeroAddress, address],
    query: { ...lookup, enabled: compose && canSign },
  });
  const balance = useReadContract({
    ...tokenContract,
    functionName: "balanceOf",
    args: [wallet ?? zeroAddress],
    query: { ...lookup, enabled: compose && canSign },
  });

  const cutoff =
    weekId !== 0n
      ? week.data?.submissionDeadline
      : challenge.data?.submissionDeadline;
  const finalized =
    weekId !== 0n
      ? week.data?.status === WEEKLY_STATUS.finalized
      : challengeResult.data?.[0].status === 3;
  const owner = run?.pilot;
  const scored =
    !!owner && owner !== zeroAddress && run.scoreHandle !== zeroHash;
  const eligible =
    scored &&
    finalized &&
    cutoff !== undefined &&
    timestamp !== undefined &&
    timestamp >= cutoff &&
    !snapshot.isError &&
    !challenge.isError &&
    !challengeResult.isError &&
    !week.isError;
  const expiresSeconds = Math.floor(new Date(expiryInput).getTime() / 1_000);
  const proposedExpiry = Number.isSafeInteger(expiresSeconds)
    ? BigInt(expiresSeconds)
    : 0n;
  const mayPay =
    eligible &&
    canSign &&
    !!owner &&
    !isAddressEqual(owner, wallet) &&
    !balance.isError &&
    !allowance.isError &&
    allowance.data !== undefined &&
    (balance.data ?? 0n) >= price;
  const approved = (allowance.data ?? 0n) >= price;
  const request = read.data;
  const known =
    !!request &&
    request.status !== status.unknown &&
    request.price === price &&
    !read.isError;
  const pending = request?.status === status.pending;
  const expired =
    pending && timestamp !== undefined && request.expiresAt <= timestamp;
  const beforeExpiry =
    pending && timestamp !== undefined && timestamp < request.expiresAt;
  const requestOwner =
    !!wallet && !!request && isAddressEqual(wallet, request.owner);
  const requestBuyer =
    !!wallet && !!request && isAddressEqual(wallet, request.buyer);
  const refundable = request?.status === status.declined || expired;
  const mayReveal =
    known && canSign && requestBuyer && request.status === status.accepted;
  const value =
    mayReveal &&
    revealed?.buyer === wallet &&
    revealed?.handle === request.scoreHandle
      ? revealed?.value
      : undefined;
  let statusLabel = "Pending owner consent";
  if (request?.status === status.accepted)
    statusLabel = "Accepted · access granted";
  if (request?.status === status.declined)
    statusLabel = "Declined · refundable";
  if (request?.status === status.refunded) statusLabel = "Refunded";
  if (expired) statusLabel = "Expired · refundable";

  async function act(
    operation: (
      account: Hex,
      check: () => void,
      signal: AbortSignal,
    ) => Promise<void>,
  ) {
    const signal = scope.current?.signal;
    if (!signal || locked.current || !wallet || !canSign) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    setTransaction(undefined);
    function check() {
      const connected = getAccount(walletConfig);
      if (
        signal?.aborted ||
        connected.chainId !== RANKED_CHAIN_ID ||
        !connected.address ||
        !wallet ||
        !isAddressEqual(connected.address, wallet)
      )
        throw new RevealFlowError(
          "The wallet or network changed. Reconnect and review the request.",
        );
    }
    try {
      check();
      await operation(wallet, check, signal);
    } catch (cause) {
      if (!signal.aborted) {
        setMessage("");
        setError(revealError(cause));
      }
    } finally {
      if (!signal.aborted) {
        locked.current = false;
        setBusy(false);
      }
    }
  }

  async function submit(send: () => Promise<Hex>, check: () => void) {
    if (!rpc) throw new RevealFlowError("Sepolia is unavailable. Try again.");
    check();
    setMessage("Confirm the transaction in your wallet…");
    const hash = await send();
    check();
    setTransaction(hash);
    setMessage("Waiting for Sepolia confirmation…");
    const receipt = await rpc
      .waitForTransactionReceipt({ hash, confirmations: 2 })
      .catch(() => {
        throw new RevealFlowError(
          "The transaction was submitted. Check the Sepolia receipt before retrying.",
        );
      });
    check();
    setTransaction(receipt.transactionHash ?? hash);
    if (receipt.status !== "success")
      throw new RevealFlowError(
        "The transaction reverted. Review the latest request state and try again.",
      );
    setMessage("Transaction confirmed.");
    return receipt;
  }

  function approve() {
    if (!rpc || !mayPay || approved) return;
    void act(async (account, check) => {
      const { request: approval } = await rpc.simulateContract({
        ...tokenContract,
        account,
        functionName: "approve",
        args: [address, price],
      });
      await submit(
        () => writeContractAsync({ ...approval, chainId: RANKED_CHAIN_ID }),
        check,
      );
      await allowance.refetch();
    });
  }

  function open() {
    if (
      !rpc ||
      !snapshotId ||
      !mayPay ||
      !approved ||
      timestamp === undefined ||
      proposedExpiry <= timestamp
    )
      return;
    void act(async (account, check) => {
      const { request: payment } = await rpc.simulateContract({
        ...contract,
        account,
        functionName: "openReveal",
        args: [snapshotId, proposedExpiry],
      });
      const receipt = await submit(
        () => writeContractAsync({ ...payment, chainId: RANKED_CHAIN_ID }),
        check,
      );
      const [event] = parseEventLogs({
        abi: hermesRankedEscrowAbi,
        eventName: "RevealOpened",
        logs: receipt.logs.filter((log) =>
          isAddressEqual(log.address, address),
        ),
      });
      if (
        !event ||
        event.args.snapshotId !== snapshotId ||
        !isAddressEqual(event.args.buyer, account)
      )
        throw new RevealFlowError(
          "The request confirmed, but its ID could not be read. Use the transaction receipt to find the request ID.",
        );
      history.replaceState(
        history.state,
        "",
        requestUrl(address, event.args.requestId),
      );
      setRequestId(event.args.requestId);
    });
  }

  function settle(
    functionName: "acceptReveal" | "declineReveal" | "refundReveal",
  ) {
    if (
      !rpc ||
      !requestId ||
      !known ||
      (functionName === "refundReveal"
        ? !requestBuyer || !refundable
        : !requestOwner || !beforeExpiry)
    )
      return;
    void act(async (account, check) => {
      const { request: settlement } = await rpc.simulateContract({
        ...contract,
        account,
        functionName,
        args: [requestId],
      });
      await submit(
        () => writeContractAsync({ ...settlement, chainId: RANKED_CHAIN_ID }),
        check,
      );
      await read.refetch();
    });
  }

  function reveal() {
    if (!mayReveal) return;
    void act(async (account, check, signal) => {
      setMessage("Authorizing private score access…");
      const handle = request.scoreHandle;
      const values = await sdk.decryption.decryptValues(
        [{ encryptedValue: handle, contractAddress: address }],
        { signal },
      );
      check();
      setRevealed({
        buyer: account,
        handle,
        value: decodeRankedScore(values[handle]),
      });
      setMessage("");
    });
  }

  async function copyRequest(id: bigint) {
    try {
      await navigator.clipboard.writeText(
        new URL(requestUrl(address, id), location.origin).href,
      );
      setMessage("Request link copied.");
    } catch {
      setError("Copy the request link from your address bar.");
    }
  }

  return (
    <div className="ranked-lobby">
      <nav className="ranked-modes" aria-label="Ranked competition">
        <a href="/ranked">Human challenges</a>
        <a href="/ranked?week=latest">Weekly leaderboard</a>
        <a href="/ranked?reveal" aria-current="page">
          Score reveals
        </a>
      </nav>
      <RankedHeading title="Score reveals">
        <ConnectButton />
      </RankedHeading>
      {wallet && !canSign && (
        <button
          type="button"
          onClick={() =>
            void switchChainAsync({ chainId: RANKED_CHAIN_ID }).catch((cause) =>
              setError(publicError(cause)),
            )
          }
        >
          Switch to Sepolia
        </button>
      )}
      {wrongDeployment ? (
        <p role="alert">This reveal link is for a different deployment.</p>
      ) : configuration.isError || (configuration.data && !validToken) ? (
        <p role="alert">
          Could not verify the Sepolia demo USDC configuration.
        </p>
      ) : !canRead ? (
        <p role="status">Reading the escrow configuration from Sepolia…</p>
      ) : (
        <>
          <div className="ranked-grid reveal-lookups">
            {(
              [
                ["snapshot", "Snapshot ID", "Find snapshot"],
                ["request", "Request ID", "Find request"],
              ] as const
            ).map(([name, label, action]) => (
              <form key={name} action="/ranked" className="ranked-panel">
                <input type="hidden" name="reveal" value="1" />
                <input type="hidden" name="contract" value={address} />
                <label htmlFor={`reveal-${name}`}>{label}</label>
                <input
                  id={`reveal-${name}`}
                  name={name}
                  inputMode="numeric"
                  pattern="[1-9][0-9]{0,77}"
                  required
                  defaultValue={
                    name === "snapshot"
                      ? snapshotId?.toString()
                      : requestId?.toString()
                  }
                />
                <button type="submit">{action}</button>
              </form>
            ))}
          </div>
          {((params.has("snapshot") && !snapshotId) ||
            (params.has("request") && !requestId)) && (
            <p role="alert">Enter a valid on-chain snapshot or request ID.</p>
          )}
          {compose && (
            <section className="ranked-panel" aria-labelledby="reveal-snapshot">
              <h2 id="reveal-snapshot">Snapshot {snapshotId.toString()}</h2>
              {snapshot.isError ? (
                <p role="alert">Could not read the snapshot from Sepolia.</p>
              ) : !run ? (
                <p role="status">Reading snapshot…</p>
              ) : !scored ? (
                <p>No encrypted score was recorded for this snapshot.</p>
              ) : (
                <>
                  <dl className="ranked-deadlines reveal-facts">
                    <div>
                      <dt>Owner</dt>
                      <dd>{owner}</dd>
                    </div>
                    <div>
                      <dt>Buyer</dt>
                      <dd>{wallet ?? "Connect a wallet"}</dd>
                    </div>
                    <div>
                      <dt>Price</dt>
                      <dd>1 Sepolia demo USDC</dd>
                    </div>
                    <div>
                      <dt>Request expiry</dt>
                      <dd>
                        {proposedExpiry > 0n
                          ? timeLabel(proposedExpiry)
                          : "Choose a date"}
                      </dd>
                    </div>
                  </dl>
                  <p>{consent}</p>
                  {!eligible && (
                    <p>
                      Requests open after the competition closes and its result
                      is verified.
                    </p>
                  )}
                  {wallet && isAddressEqual(owner, wallet) && (
                    <p>You own this snapshot. Share this page with a buyer.</p>
                  )}
                  <label htmlFor="reveal-expiry">
                    Choose expiry in local time
                  </label>
                  <input
                    id="reveal-expiry"
                    type="datetime-local"
                    value={expiryInput}
                    onChange={(event) => setExpiryInput(event.target.value)}
                  />
                  {canSign &&
                    balance.data !== undefined &&
                    balance.data < price && (
                      <p>
                        This wallet needs 1 Sepolia demo USDC to open a request.
                      </p>
                    )}
                  {!approved && (
                    <button
                      type="button"
                      disabled={
                        busy ||
                        !mayPay ||
                        timestamp === undefined ||
                        proposedExpiry <= timestamp
                      }
                      onClick={approve}
                    >
                      Approve 1 demo USDC
                    </button>
                  )}
                  <button
                    type="button"
                    className="arcade-primary"
                    disabled={
                      busy ||
                      !mayPay ||
                      !approved ||
                      timestamp === undefined ||
                      proposedExpiry <= timestamp
                    }
                    onClick={open}
                  >
                    Open reveal request
                  </button>
                </>
              )}
            </section>
          )}
          {requestId && (
            <section className="ranked-panel" aria-labelledby="reveal-request">
              <h2 id="reveal-request">Request {requestId.toString()}</h2>
              {read.isError ? (
                <p role="alert">
                  Could not read the reveal request from Sepolia.
                </p>
              ) : !request ? (
                <p role="status">Reading request…</p>
              ) : !known ? (
                <p>No reveal request was found at this ID.</p>
              ) : (
                <>
                  <dl className="ranked-deadlines reveal-facts">
                    <div>
                      <dt>Snapshot</dt>
                      <dd>{request.snapshotId.toString()}</dd>
                    </div>
                    <div>
                      <dt>Owner</dt>
                      <dd>{request.owner}</dd>
                    </div>
                    <div>
                      <dt>Buyer</dt>
                      <dd>{request.buyer}</dd>
                    </div>
                    <div>
                      <dt>Price</dt>
                      <dd>
                        {formatUnits(request.price, decimals)} Sepolia demo USDC
                      </dd>
                    </div>
                    <div>
                      <dt>Expiry</dt>
                      <dd>{timeLabel(request.expiresAt)}</dd>
                    </div>
                    <div>
                      <dt>State</dt>
                      <dd>{statusLabel}</dd>
                    </div>
                  </dl>
                  <p>{consent}</p>
                  <button
                    type="button"
                    onClick={() => void copyRequest(requestId)}
                  >
                    Copy request link
                  </button>
                  {canSign && requestOwner && beforeExpiry && (
                    <>
                      <button
                        type="button"
                        className="arcade-primary"
                        disabled={busy}
                        onClick={() => settle("acceptReveal")}
                      >
                        Accept and grant access
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => settle("declineReveal")}
                      >
                        Decline request
                      </button>
                    </>
                  )}
                  {canSign && requestBuyer && refundable && (
                    <button
                      type="button"
                      className="arcade-primary"
                      disabled={busy}
                      onClick={() => settle("refundReveal")}
                    >
                      Claim refund
                    </button>
                  )}
                  {mayReveal &&
                    (value === undefined ? (
                      <button type="button" disabled={busy} onClick={reveal}>
                        Reveal purchased score
                      </button>
                    ) : (
                      <div className="ranked-private-score">
                        <p>
                          Purchased score{" "}
                          <strong>{value.toLocaleString("en-US")}</strong>
                        </p>
                        <button
                          type="button"
                          onClick={() => setRevealed(undefined)}
                        >
                          Hide score
                        </button>
                      </div>
                    ))}
                </>
              )}
            </section>
          )}
        </>
      )}
      {now.isError && (
        <p role="alert">Could not read the current Sepolia block time.</p>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {transaction && (
        <a
          href={`https://sepolia.etherscan.io/tx/${transaction}`}
          target="_blank"
          rel="noreferrer"
        >
          View transaction on Sepolia
        </a>
      )}
    </div>
  );
}
