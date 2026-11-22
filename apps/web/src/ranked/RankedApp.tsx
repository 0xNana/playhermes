import { useCallback, useEffect, useRef, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import {
  useAccount,
  usePublicClient,
  useReadContract,
  useSignTypedData,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import { getAccount } from "wagmi/actions";
import {
  bytesToHex,
  decodeEventLog,
  getAddress,
  isAddress,
  keccak256,
  stringToHex,
  zeroHash,
} from "viem";
import { hermesRankedAbi } from "@hermes/shared/ranked-abi";
import { hermesCosmeticShopAbi } from "@hermes/shared/cosmetic-shop-abi";
import {
  RANKED_API_PATH,
  RANKED_CHAIN_ID,
  RANKED_RULESET_NAME,
  rankedTypedData,
  type Hex,
  type RankedJob,
  type RankedPermit,
  type RankedStatus,
} from "@hermes/shared/ranked";
import { MISSION_SECONDS } from "@hermes/simulation";
import { Providers, walletConfig } from "../providers";
import { FlightStage } from "../arcade/ArcadePractice";
import { FlightHeader } from "../arcade/FlightHeader";
import { ChallengeResults } from "./ChallengeResults";
import { CosmeticShop } from "./CosmeticShop";
import { cosmeticShopAddress, liveries } from "./cosmetics";
import { RevealDesk } from "./RevealDesk";
import { RankedHeading } from "./RankedHeading";
import { WeeklyBoard } from "./WeeklyBoard";
import "./ranked.css";

const configured = import.meta.env.VITE_RANKED_CONTRACT_ADDRESS;
const contract =
  configured && isAddress(configured) ? getAddress(configured) : null;
const configuredEscrow = import.meta.env.VITE_RANKED_ESCROW_CONTRACT_ADDRESS;
const escrow =
  configuredEscrow && isAddress(configuredEscrow)
    ? getAddress(configuredEscrow)
    : null;
const ruleset = keccak256(stringToHex(RANKED_RULESET_NAME));
const weekly = new URLSearchParams(location.search).has("week");
const validChallenge = (value: string) =>
  /^[1-9][0-9]{0,77}$/.test(value) && BigInt(value) < 1n << 256n;
const equal = (first?: string | null, second?: string | null) =>
  Boolean(first && second && first.toLowerCase() === second.toLowerCase());

async function api<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(RANKED_API_PATH + path, {
      method: body ? "POST" : "GET",
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new Error("Unable to reach the ranked service. Try again.");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result)
    throw new Error(result?.error?.message ?? "Ranked service unavailable.");
  return result as T;
}

function inviteFor(challenge: string, address: Hex) {
  const url = new URL("/ranked", location.origin);
  url.searchParams.set("challenge", challenge);
  url.searchParams.set("chain", String(RANKED_CHAIN_ID));
  url.searchParams.set("contract", address);
  return url.toString();
}

function JobHistory({ jobs }: { jobs: RankedJob[] }) {
  if (!jobs.length) return null;
  const labels = {
    pending: "Awaiting chain confirmation",
    retrying: "Retrying",
    confirmed: "Confirmed",
    failed: "Failed",
    expired: "Expired",
  };
  return (
    <section className="ranked-panel" aria-labelledby="ranked-jobs">
      <h2 id="ranked-jobs">Your ranked jobs</h2>
      <ul className="ranked-history">
        {jobs.map((job) => (
          <li key={job.id}>
            <span>
              {job.kind === "start" ? "Commitment" : "Encrypted score"} ·{" "}
              {job.weekId
                ? `Week ${job.weekId}`
                : `Challenge ${job.challengeId}`}
              {job.runId ? ` · Run ${job.runId}` : ""}
            </span>
            <strong>
              {job.status === "confirmed" && job.kind === "score"
                ? "Score recorded on Sepolia"
                : labels[job.status]}
            </strong>
            {job.error && <small>{job.error}</small>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RankedLobby({ address }: { address: Hex }) {
  const inviteQuery = new URLSearchParams(location.search);
  const initialChallenge = inviteQuery.get("challenge") ?? "";
  const initialWeek = inviteQuery.get("week") ?? "";
  const account = useAccount();
  const equipment = useReadContract({
    address: cosmeticShopAddress,
    abi: hermesCosmeticShopAbi,
    functionName: "equippedCosmetic",
    args: account.address ? [account.address] : undefined,
    chainId: RANKED_CHAIN_ID,
    query: {
      enabled: Boolean(
        cosmeticShopAddress &&
        account.address &&
        account.chainId === RANKED_CHAIN_ID,
      ),
      refetchOnMount: "always",
    },
  });
  const publicClient = usePublicClient({ chainId: RANKED_CHAIN_ID });
  const { switchChainAsync } = useSwitchChain();
  const { signTypedDataAsync } = useSignTypedData();
  const { writeContractAsync } = useWriteContract();
  const [status, setStatus] = useState<
    RankedStatus & { competitionQuery: string }
  >();
  const [networkMessage, setNetworkMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [permit, setPermit] = useState<RankedPermit>();
  const [invite, setInvite] = useState("");
  const [challenge, setChallenge] = useState(
    validChallenge(initialChallenge) ? initialChallenge : "",
  );
  const currentWeek = useReadContract({
    address,
    abi: hermesRankedAbi,
    functionName: "currentWeek",
    chainId: RANKED_CHAIN_ID,
    query: { enabled: weekly, refetchInterval: 15_000 },
  });
  const [weekChoice, setWeekChoice] = useState(
    validChallenge(initialWeek) ? initialWeek : "",
  );
  const currentWeekId = currentWeek.data?.toString();
  const week = weekChoice || currentWeekId;
  const competitionId = weekly ? (week ?? "") : challenge;
  const competitionQuery = validChallenge(competitionId)
    ? `?${weekly ? "weekId" : "challengeId"}=${competitionId}`
    : "";
  const [selected, setSelected] = useState<RankedJob & { paint?: number }>();
  const [replay, setReplay] = useState<{ runId: string; frames: Hex }>();
  const [delivery, setDelivery] = useState<"pending" | "accepted" | "retry">();
  const [used, setUsed] = useState<string[]>([]);
  const sequence = useRef(0);
  const requests = useRef(new Map<string, Hex>());

  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const next = await api<RankedStatus>(`/status${competitionQuery}`);
      if (request !== sequence.current) return;
      if (
        !equal(next.config.contract, address) ||
        next.config.chainId !== RANKED_CHAIN_ID ||
        next.config.ruleset !== ruleset
      ) {
        throw new Error(
          "The ranked service does not match this game deployment.",
        );
      }
      setStatus({ ...next, competitionQuery });
      setNetworkMessage("");
    } catch (reason) {
      if (request === sequence.current)
        setNetworkMessage((reason as Error).message);
    }
  }, [address, competitionQuery]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 3_500);
    return () => {
      sequence.current++;
      clearInterval(timer);
    };
  }, [refresh]);

  function sameWallet() {
    const current = getAccount(walletConfig);
    return (
      equal(account.address, current.address) &&
      current.chainId === RANKED_CHAIN_ID
    );
  }

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (reason) {
      const label =
        reason instanceof Error && "shortMessage" in reason
          ? String(reason.shortMessage)
          : (reason as Error).message;
      setError(label || "Ranked action failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const myStatus = equal(account.address, status?.pilot) ? status : undefined;
  const currentStatus = status?.competitionQuery === competitionQuery;
  const jobs = currentStatus ? (myStatus?.jobs ?? []) : [];
  const validSession = (myStatus?.expiresAt ?? 0) > Date.now() / 1_000;
  const rightNetwork = account.chainId === RANKED_CHAIN_ID;
  const operational = currentStatus && !networkMessage && rightNetwork;
  const inviteMismatch =
    challenge &&
    challenge === inviteQuery.get("challenge") &&
    ((inviteQuery.has("chain") &&
      inviteQuery.get("chain") !== String(RANKED_CHAIN_ID)) ||
      (inviteQuery.has("contract") &&
        !equal(inviteQuery.get("contract"), address)));

  async function prepare() {
    if (!sameWallet()) throw new Error("Connect your Sepolia wallet.");
    const draft = await api<RankedPermit>("/session/prepare", {
      pilot: account.address,
    });
    if (
      !sameWallet() ||
      !equal(draft.pilot, account.address) ||
      !equal(draft.relayer, status?.config.relayer) ||
      draft.ruleset !== ruleset
    ) {
      throw new Error(
        "Ranked session details changed. Prepare a fresh authorization.",
      );
    }
    setPermit(draft);
  }

  async function authorize() {
    if (!permit || !sameWallet())
      throw new Error("Prepare a fresh ranked session.");
    const signature = await signTypedDataAsync(
      rankedTypedData(RANKED_CHAIN_ID, address, permit),
    );
    if (!sameWallet()) throw new Error("The connected wallet changed.");
    await api("/session", { signature });
    setPermit(undefined);
    await refresh();
  }

  async function createChallenge() {
    if (
      !publicClient ||
      !sameWallet() ||
      !isAddress(invite) ||
      equal(invite, account.address)
    ) {
      throw new Error("Enter a different pilot’s Ethereum address.");
    }
    const hash = await writeContractAsync({
      address,
      abi: hermesRankedAbi,
      functionName: "createChallenge",
      args: [getAddress(invite)],
      chainId: RANKED_CHAIN_ID,
    });
    const receipt = await publicClient.waitForTransactionReceipt({
      hash,
      confirmations: status?.config.confirmations ?? 2,
    });
    if (receipt.status !== "success" || !sameWallet())
      throw new Error("Challenge creation could not be confirmed.");
    for (const log of receipt.logs) {
      if (!equal(log.address, address)) continue;
      try {
        const event = decodeEventLog({
          abi: hermesRankedAbi,
          eventName: "ChallengeCreated",
          data: log.data,
          topics: log.topics,
        });
        const id = event.args.challengeId.toString();
        history.replaceState(history.state, "", inviteFor(id, address));
        setChallenge(id);
        setInvite("");
        return;
      } catch {
        /* Other events in the receipt have a different signature. */
      }
    }
    throw new Error("Confirmed challenge ID unavailable.");
  }

  async function queueStart() {
    if (
      !sameWallet() ||
      (weekly ? !week || week !== currentWeekId : !validChallenge(challenge))
    ) {
      throw new Error("Choose an open ranked competition.");
    }
    const target = weekly ? `week:${week}` : `challenge:${challenge}`;
    const previousRequest = requests.current.get(target);
    const previousJob =
      previousRequest && starts.find((job) => job.id.endsWith(previousRequest));
    if (
      previousJob &&
      (previousJob.status === "expired" ||
        previousJob.status === "failed" ||
        (weekly && previousJob.status === "confirmed"))
    )
      requests.current.delete(target);
    const requestId =
      requests.current.get(target) ??
      bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
    requests.current.set(target, requestId);
    await api<RankedJob>("/starts", {
      pilot: account.address,
      ...(weekly ? { weekId: week } : { challengeId: challenge }),
      requestId,
    });
    await refresh();
  }

  async function play(job: RankedJob) {
    if (!publicClient || !sameWallet() || !job.runId || job.seed === null)
      throw new Error("Confirmed run unavailable.");
    const latest = await publicClient.getBlockNumber();
    const mostRecentConfirmed =
      latest - BigInt((status?.config.confirmations ?? 2) - 1);
    const run = await publicClient.readContract({
      address,
      abi: hermesRankedAbi,
      functionName: "getRun",
      args: [BigInt(job.runId)],
      blockNumber: mostRecentConfirmed,
    });
    if (
      !sameWallet() ||
      !equal(run.pilot, account.address) ||
      run.challengeId.toString() !== job.challengeId ||
      run.weekId.toString() !== (job.weekId ?? "0") ||
      run.seed !== job.seed ||
      run.ruleset !== ruleset ||
      run.scoreHandle !== zeroHash ||
      Number(run.deadline) <= Date.now() / 1_000 + MISSION_SECONDS + 10
    ) {
      throw new Error("The commitment is unavailable or too close to expiry.");
    }
    setUsed((current) => [...current, job.runId!]);
    setSelected({ ...job, paint: liveries[equipment.data ?? 0]?.paint });
  }

  const sendReplay = useCallback(
    async (pending: { runId: string; frames: Hex }) => {
      setDelivery("pending");
      setError("");
      try {
        const current = getAccount(walletConfig);
        if (
          !equal(current.address, account.address) ||
          current.chainId !== RANKED_CHAIN_ID
        ) {
          throw new Error(
            "Reconnect the pilot’s Sepolia wallet to submit the replay.",
          );
        }
        await api<RankedJob>(`/runs/${pending.runId}/score`, {
          pilot: account.address,
          frames: pending.frames.slice(2),
        });
        setReplay(undefined);
        setDelivery("accepted");
        await refresh();
      } catch (reason) {
        setDelivery("retry");
        setError((reason as Error).message);
      }
    },
    [account.address, refresh],
  );

  const onReplay = useCallback(
    (frames: Uint8Array) => {
      if (!selected?.runId) return;
      const pending = { runId: selected.runId, frames: bytesToHex(frames) };
      setReplay(pending);
      void sendReplay(pending);
    },
    [selected, sendReplay],
  );

  const starts = jobs.filter(
    (job) =>
      job.kind === "start" &&
      (weekly
        ? !!week && job.weekId === week
        : !job.weekId && job.challengeId === challenge),
  );
  const scoreFor = (job: RankedJob) =>
    jobs.find(
      (score) =>
        score.kind === "score" && !!job.runId && score.runId === job.runId,
    );
  const start = starts.find(
    (job) =>
      job.status === "confirmed" &&
      (!weekly ||
        (!scoreFor(job) &&
          !used.includes(job.runId ?? "") &&
          job.deadline > Date.now() / 1_000 + MISSION_SECONDS + 10)),
  );
  const activeStart = starts.some(
    (job) => job.status === "pending" || job.status === "retrying",
  );
  const score = start ? scoreFor(start) : undefined;
  const back = () => {
    setDelivery(undefined);
    setSelected(undefined);
    setReplay(undefined);
    setError("");
  };

  if (selected && selected.seed !== null) {
    return (
      <>
        <FlightStage
          key={selected.runId}
          launch={1}
          seed={selected.seed}
          paint={selected.paint}
          onReplay={onReplay}
          onLaunch={back}
        />
        {delivery && (
          <section className="ranked-panel ranked-delivery">
            <p role="status">
              {delivery === "pending"
                ? "Uploading the recorded inputs…"
                : delivery === "accepted"
                  ? "Replay queued. You can return to the lobby while the verifier and Sepolia finish."
                  : "The replay has not been accepted yet."}
            </p>
            {error && <p role="alert">{error}</p>}
            {replay && delivery === "retry" && (
              <>
                <button
                  className="arcade-primary"
                  onClick={() => void sendReplay(replay)}
                >
                  Retry upload
                </button>
                <button className="arcade-secondary" onClick={back}>
                  Discard replay and return
                </button>
              </>
            )}
            {delivery === "accepted" && (
              <button className="arcade-primary" onClick={back}>
                Back to ranked lobby
              </button>
            )}
          </section>
        )}
      </>
    );
  }

  return (
    <div className="ranked-lobby">
      <nav className="ranked-modes" aria-label="Ranked competition">
        <a href="/ranked" aria-current={!weekly ? "page" : undefined}>
          Human challenges
        </a>
        <a
          href="/ranked?week=latest"
          aria-current={weekly ? "page" : undefined}
        >
          Weekly leaderboard
        </a>
        {escrow && <a href="/ranked?reveal">Score reveals</a>}
        {cosmeticShopAddress && <a href="/ranked?shop">Livery shop</a>}
      </nav>
      <RankedHeading title={weekly ? "Weekly leaderboard" : "Ranked flight"}>
        <p>
          {weekly
            ? "Fly this week’s mission and record an encrypted personal best."
            : "Commit your run on Sepolia, then fly the same mission as your invited pilot."}
        </p>
        <ConnectButton />
      </RankedHeading>
      {networkMessage && <p role="alert">{networkMessage}</p>}
      {error && <p role="alert">{error}</p>}
      {!weekly && inviteMismatch ? (
        <p role="alert">This invite is for a different deployment.</p>
      ) : null}
      {account.address && !rightNetwork && (
        <button
          onClick={() =>
            void act(async () => {
              await switchChainAsync({ chainId: RANKED_CHAIN_ID });
            })
          }
        >
          Switch to Sepolia
        </button>
      )}
      {account.address && rightNetwork && !permit && (
        <button
          className="arcade-primary"
          disabled={!operational || busy}
          onClick={() => void act(prepare)}
        >
          {validSession
            ? "Review a new ranked session"
            : "Review ranked authorization"}
        </button>
      )}
      {permit && (
        <section className="ranked-panel">
          <h2>Authorize ranked starts</h2>
          <p>
            Permit the service relayer to start up to {permit.maxAttempts}{" "}
            Strait Run attempts for this wallet before{" "}
            {new Date(permit.expiresAt * 1000).toLocaleTimeString()}.
          </p>
          <details>
            <summary>Authorization details</summary>
            <p>Sepolia contract {address}</p>
            <p>Relayer {permit.relayer}</p>
            <p>Pilot {permit.pilot}</p>
          </details>
          <button
            className="arcade-primary"
            disabled={busy}
            onClick={() => void act(authorize)}
          >
            Sign ranked session
          </button>
        </section>
      )}
      {weekly ? (
        <section className="ranked-panel">
          <h2>Fly a weekly run</h2>
          <label htmlFor="ranked-week-id">Week ID</label>
          <input
            id="ranked-week-id"
            value={week ?? ""}
            inputMode="numeric"
            onChange={(event) => setWeekChoice(event.target.value)}
          />
          {weekChoice && (
            <button onClick={() => setWeekChoice("")}>Show current week</button>
          )}
          {currentWeek.isError && (
            <p role="alert">Could not read the current week from Sepolia.</p>
          )}
          {start ? (
            <button
              className="arcade-primary"
              disabled={!operational || busy}
              onClick={() => void act(() => play(start))}
            >
              Fly confirmed run
            </button>
          ) : (
            <button
              className="arcade-primary"
              disabled={
                !operational ||
                !validSession ||
                busy ||
                activeStart ||
                !week ||
                week !== currentWeekId
              }
              onClick={() => void act(queueStart)}
            >
              Queue weekly commitment
            </button>
          )}
          {activeStart && (
            <p role="status">Waiting for the on-chain commitment.</p>
          )}
        </section>
      ) : (
        <div className="ranked-grid">
          <section className="ranked-panel">
            <h2>Create a challenge</h2>
            <label htmlFor="invited-pilot">Invited pilot address</label>
            <input
              id="invited-pilot"
              value={invite}
              onChange={(event) => setInvite(event.target.value)}
              placeholder="0x…"
            />
            <button
              disabled={
                !account.address || !operational || busy || !isAddress(invite)
              }
              onClick={() => void act(createChallenge)}
            >
              Create with wallet
            </button>
          </section>
          <section className="ranked-panel">
            <h2>Fly a challenge</h2>
            <label htmlFor="ranked-challenge-id">Challenge ID</label>
            <input
              id="ranked-challenge-id"
              value={challenge}
              inputMode="numeric"
              onChange={(event) => setChallenge(event.target.value)}
            />
            {validChallenge(challenge) && (
              <a href={inviteFor(challenge, address)}>Open shareable invite</a>
            )}
            {validChallenge(challenge) && (
              <button
                onClick={() =>
                  void act(() =>
                    navigator.clipboard.writeText(
                      inviteFor(challenge, address),
                    ),
                  )
                }
              >
                Copy invite
              </button>
            )}
            {start && !score ? (
              <button
                className="arcade-primary"
                disabled={
                  !operational ||
                  busy ||
                  Boolean(inviteMismatch) ||
                  used.includes(start.runId ?? "") ||
                  start.deadline <= Date.now() / 1_000 + MISSION_SECONDS + 10
                }
                onClick={() => void act(() => play(start))}
              >
                Fly confirmed run
              </button>
            ) : (
              <button
                className="arcade-primary"
                disabled={
                  !operational ||
                  !validSession ||
                  busy ||
                  Boolean(inviteMismatch) ||
                  !validChallenge(challenge) ||
                  activeStart ||
                  Boolean(score)
                }
                onClick={() => void act(queueStart)}
              >
                Queue ranked commitment
              </button>
            )}
            {activeStart && (
              <p role="status">Waiting for the on-chain commitment.</p>
            )}
            {score && (
              <p>
                Run {score.runId} ·{" "}
                {score.status === "confirmed"
                  ? "Encrypted score recorded"
                  : "See job status below"}
              </p>
            )}
          </section>
        </div>
      )}
      {weekly && week && validChallenge(week) && (
        <WeeklyBoard
          key={week}
          address={address}
          weekId={BigInt(week)}
          confirmations={status?.config.confirmations ?? 2}
        />
      )}
      {!weekly && validChallenge(challenge) && !inviteMismatch && (
        <ChallengeResults
          key={challenge}
          address={address}
          challengeId={BigInt(challenge)}
          confirmations={status?.config.confirmations ?? 2}
        />
      )}
      <JobHistory jobs={jobs} />
    </div>
  );
}

export function RankedApp() {
  const query = new URLSearchParams(location.search);
  const revealPage = query.has("reveal");
  const shopPage = query.has("shop");
  return (
    <main className="arcade-shell">
      <FlightHeader active="ranked" />
      {shopPage ? (
        cosmeticShopAddress ? (
          <Providers>
            <CosmeticShop
              address={cosmeticShopAddress}
              expectedRanked={contract ?? undefined}
            />
          </Providers>
        ) : (
          <section className="ranked-lobby">
            <RankedHeading title="Livery shop">
              <p role="status">
                The Sepolia demo USDC shop deployment is unavailable.
              </p>
              <a className="arcade-secondary" href="/ranked">
                Return to ranked flight
              </a>
            </RankedHeading>
          </section>
        )
      ) : revealPage ? (
        escrow ? (
          <Providers>
            <RevealDesk address={escrow} />
          </Providers>
        ) : (
          <section className="ranked-lobby">
            <RankedHeading title="Score reveals">
              <p role="status">
                The Sepolia demo USDC escrow deployment is unavailable.
              </p>
              <a className="arcade-secondary" href="/ranked">
                Return to ranked flight
              </a>
            </RankedHeading>
          </section>
        )
      ) : contract ? (
        <Providers>
          <RankedLobby address={contract} />
        </Providers>
      ) : (
        <section className="ranked-lobby">
          <RankedHeading
            title={weekly ? "Weekly leaderboard" : "Ranked flight"}
          >
            <p role="status">
              Ranked Sepolia deployment unavailable. Local practice is ready to
              fly.
            </p>
            <a className="arcade-primary" href="/practice">
              Fly arcade practice
            </a>
          </RankedHeading>
        </section>
      )}
    </main>
  );
}
