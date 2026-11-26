import { useCallback, useEffect, useRef, useState } from "react";
import { ConnectButton, useConnectModal } from "@rainbow-me/rainbowkit";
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
  formatUnits,
  getAddress,
  isAddress,
  keccak256,
  stringToHex,
  zeroHash,
} from "viem";
import { hermesRankedAbi } from "@hermes/shared/ranked-abi";
import { hermesStakedRankedAbi } from "@hermes/shared/staked-ranked-abi";
import { hermesCosmeticShopAbi } from "@hermes/shared/cosmetic-shop-abi";
import {
  RANKED_API_PATH,
  STAKED_RANKED_API_PATH,
  RANKED_CHAIN_ID,
  RANKED_RULESET_NAME,
  rankedTypedData,
  type Hex,
  type RankedActivityPage,
  type RankedJob,
  type RankedPermit,
  type RankedStatus,
} from "@hermes/shared/ranked";
import { MISSION_SECONDS } from "@hermes/simulation";
import { Providers, walletConfig } from "../providers";
import { FlightStage } from "../arcade/ArcadePractice";
import { FlightHeader } from "../arcade/FlightHeader";
import { useFlightAudio } from "../arcade/flight-audio";
import { ChallengeResults } from "./ChallengeResults";
import { CosmeticShop } from "./CosmeticShop";
import {
  aircraftAppearance,
  confidentialShopAddress,
  cosmeticShopAddress,
  type AircraftAppearance,
} from "./cosmetics";
import { RevealDesk } from "./RevealDesk";
import { RankedHeading } from "./RankedHeading";
import { RankedModes } from "./RankedModes";
import { FlightClearance, type ClearanceAction } from "./FlightClearance";
import { WeeklyBoard } from "./WeeklyBoard";
import { WeeklyNavigation } from "./WeeklyNavigation";
import { FlightActivity } from "./FlightActivity";
import { DuelStakePanel, parseDuelStake, useDuelStakes } from "./DuelStakes";
import "./ranked.css";

const configured = import.meta.env.VITE_RANKED_CONTRACT_ADDRESS;
const contract =
  configured && isAddress(configured) ? getAddress(configured) : null;
const stakedConfigured = import.meta.env.VITE_STAKED_RANKED_CONTRACT_ADDRESS;
const stakedContract =
  stakedConfigured && isAddress(stakedConfigured)
    ? getAddress(stakedConfigured)
    : null;
const configuredEscrow = import.meta.env.VITE_RANKED_ESCROW_CONTRACT_ADDRESS;
const escrow =
  configuredEscrow && isAddress(configuredEscrow)
    ? getAddress(configuredEscrow)
    : null;
const ruleset = keccak256(stringToHex(RANKED_RULESET_NAME));
const stakesEnabled = import.meta.env.VITE_RANKED_STAKES_ENABLED === "true";
const validChallenge = (value: string) =>
  /^[1-9][0-9]{0,77}$/.test(value) && BigInt(value) < 1n << 256n;
const equal = (first?: string | null, second?: string | null) =>
  Boolean(first && second && first.toLowerCase() === second.toLowerCase());

async function rankedApi<T>(
  base: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(base + path, {
      method: body ? "POST" : "GET",
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal,
    });
  } catch {
    throw new Error("Unable to reach the ranked service. Try again.");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result)
    throw Object.assign(
      new Error(result?.error?.message ?? "Ranked service unavailable."),
      { status: response.status },
    );
  return result as T;
}

function inviteFor(challenge: string, address: Hex) {
  const url = new URL("/ranked/duel", location.origin);
  url.searchParams.set("challenge", challenge);
  url.searchParams.set("chain", String(RANKED_CHAIN_ID));
  url.searchParams.set("contract", address);
  return url.toString();
}

function RankedLobby({ address, weekly }: { address: Hex; weekly: boolean }) {
  const audio = useFlightAudio();
  const usingStakedRoute = equal(address, stakedContract);
  const apiBase = usingStakedRoute ? STAKED_RANKED_API_PATH : RANKED_API_PATH;
  const api = useCallback(
    <T,>(path: string, body?: unknown, signal?: AbortSignal) =>
      rankedApi<T>(apiBase, path, body, signal),
    [apiBase],
  );
  const inviteQuery = new URLSearchParams(location.search);
  const initialChallenge = inviteQuery.get("challenge") ?? "";
  const initialWeek = inviteQuery.get("week") ?? "";
  const account = useAccount();
  const { openConnectModal } = useConnectModal();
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
  const [clearanceAction, setClearanceAction] = useState<ClearanceAction>();
  const [invite, setInvite] = useState("");
  const [addStake, setAddStake] = useState(false);
  const [stakeInput, setStakeInput] = useState("");
  const [challenge, setChallenge] = useState(
    validChallenge(initialChallenge) ? initialChallenge : "",
  );
  const duelId = validChallenge(challenge) ? BigInt(challenge) : undefined;
  const stakeTarget = stakedContract ?? address;
  const activeStakeDeployment =
    !weekly && (usingStakedRoute || (stakesEnabled && !stakedContract));
  const stakes = useDuelStakes(
    stakeTarget,
    activeStakeDeployment ? duelId : undefined,
    !weekly && (Boolean(stakedContract) || stakesEnabled),
  );
  const fundingReady = !activeStakeDeployment || stakes.canEnter;
  const stakeAmount =
    stakes.decimals === undefined
      ? undefined
      : parseDuelStake(stakeInput, stakes.decimals);
  const currentWeek = useReadContract({
    address,
    abi: hermesRankedAbi,
    functionName: "currentWeek",
    chainId: RANKED_CHAIN_ID,
    query: { enabled: weekly, refetchInterval: 15_000 },
  });
  const firstWeek = useReadContract({
    address,
    abi: hermesRankedAbi,
    functionName: "firstWeek",
    chainId: RANKED_CHAIN_ID,
    query: { enabled: weekly },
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

  function selectWeek(id: bigint) {
    const next = id === currentWeek.data ? "" : id.toString();
    const url = new URL(location.href);
    if (next) url.searchParams.set("week", next);
    else url.searchParams.delete("week");
    history.replaceState(history.state, "", url);
    setWeekChoice(next);
  }
  const [selected, setSelected] = useState<
    RankedJob & { appearance?: AircraftAppearance }
  >();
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
  }, [address, api, competitionQuery]);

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
    if (!permit || !sameWallet() || permit.expiresAt <= Date.now() / 1_000)
      throw new Error("Review a new flight clearance before signing.");
    const signature = await signTypedDataAsync(
      rankedTypedData(RANKED_CHAIN_ID, address, permit),
    );
    if (!sameWallet()) throw new Error("The connected wallet changed.");
    await api("/session", { signature });
    setPermit(undefined);
    await refresh();
  }

  async function clearanceStep(step: ClearanceAction) {
    setClearanceAction(step);
    try {
      await act(step === "preparing" ? prepare : authorize);
    } finally {
      setClearanceAction(undefined);
    }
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
    if (addStake && (!stakes.escrow || !stakeAmount)) {
      throw new Error("Enter a valid testnet cUSDC stake.");
    }
    const opponent = getAddress(invite);
    const target = addStake ? stakeTarget : address;
    const hash =
      addStake && stakeAmount
        ? await writeContractAsync({
            address: target,
            abi: hermesStakedRankedAbi,
            functionName: "createStakedChallenge",
            args: [opponent, stakeAmount],
            chainId: RANKED_CHAIN_ID,
          })
        : await writeContractAsync({
            address,
            abi: hermesRankedAbi,
            functionName: "createChallenge",
            args: [opponent],
            chainId: RANKED_CHAIN_ID,
          });
    const receipt = await publicClient.waitForTransactionReceipt({
      hash,
      confirmations: status?.config.confirmations ?? 2,
    });
    if (receipt.status !== "success" || !sameWallet())
      throw new Error("Challenge creation could not be confirmed.");
    for (const log of receipt.logs) {
      if (!equal(log.address, target)) continue;
      try {
        const event = decodeEventLog({
          abi: hermesRankedAbi,
          eventName: "ChallengeCreated",
          data: log.data,
          topics: log.topics,
        });
        const id = event.args.challengeId.toString();
        const link = inviteFor(id, target);
        if (!equal(address, target)) {
          location.assign(link);
          return;
        }
        history.replaceState(history.state, "", link);
        setChallenge(id);
        setInvite("");
        setAddStake(false);
        setStakeInput("");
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
      (weekly ? !week || week !== currentWeekId : !duelId || !fundingReady)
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
    audio.unlock();
    const latest = await publicClient.getBlockNumber();
    const mostRecentConfirmed =
      latest - BigInt((status?.config.confirmations ?? 2) - 1);
    const pilot = account.address;
    const [run, build] = await Promise.all([
      publicClient.readContract({
        address,
        abi: hermesRankedAbi,
        functionName: "getRun",
        args: [BigInt(job.runId)],
        blockNumber: mostRecentConfirmed,
      }),
      cosmeticShopAddress && pilot
        ? publicClient
            .readContract({
              address: cosmeticShopAddress,
              abi: hermesCosmeticShopAbi,
              functionName: "getAircraftBuild",
              args: [pilot],
              blockNumber: mostRecentConfirmed,
            })
            .catch(() => {
              throw new Error(
                "Couldn’t load your equipped aircraft. Try launching again.",
              );
            })
        : undefined,
    ]);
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
    setSelected({
      ...job,
      appearance: build ? aircraftAppearance(build) : undefined,
    });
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
  const needsDuelClearance =
    duelId &&
    !inviteMismatch &&
    operational &&
    fundingReady &&
    !validSession &&
    !activeStart &&
    !score;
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
          audio={audio}
          launch={1}
          seed={selected.seed}
          appearance={selected.appearance}
          onReplay={onReplay}
          onLaunch={back}
        />
        {delivery && (
          <section className="ranked-panel ranked-delivery">
            <p role="status">
              {delivery === "pending"
                ? "Sending your flight recording…"
                : delivery === "accepted"
                  ? "Flight received. You can return to the briefing while your score is checked."
                  : "Your flight didn’t go through. Try sending it again."}
            </p>
            {error && <p role="alert">{error}</p>}
            {replay && delivery === "retry" && (
              <>
                <button
                  className="arcade-primary"
                  onClick={() => void sendReplay(replay)}
                >
                  Send flight again
                </button>
                <button className="arcade-secondary" onClick={back}>
                  Leave without submitting
                </button>
              </>
            )}
            {delivery === "accepted" && (
              <button className="arcade-primary" onClick={back}>
                Back to briefing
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
        <a href="/ranked">All competitions</a>
        <a href="/ranked/duel" aria-current={!weekly ? "page" : undefined}>
          Pilot Duel
        </a>
        <a href="/ranked/weekly" aria-current={weekly ? "page" : undefined}>
          Weekly Challenge
        </a>
        {escrow && <a href="/ranked?reveal">Score reveals</a>}
      </nav>
      <RankedHeading title={weekly ? "Weekly Challenge" : "Pilot Duel"}>
        <p>
          {weekly
            ? "Fly Strait Run, beat your best, and compete for a place on the podium."
            : "Challenge one pilot. You’ll each fly the same mission on your own time. Highest score wins."}
        </p>
      </RankedHeading>
      {networkMessage && <p role="alert">{networkMessage}</p>}
      {error && <p role="alert">{error}</p>}
      {!weekly && inviteMismatch ? (
        <p role="alert">
          This invite belongs to another version of Hermes. Ask the other pilot
          for a fresh link.
        </p>
      ) : null}
      {!account.address && (
        <div className="compete-wallet-gate">
          <p>
            {weekly
              ? "Connect to enter this week’s challenge."
              : "Connect to create or join a duel."}
          </p>
          <button
            className="arcade-primary"
            type="button"
            onClick={openConnectModal}
            disabled={!openConnectModal}
          >
            Connect wallet to enter
          </button>
        </div>
      )}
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
      {account.address && rightNetwork && (
        <FlightClearance
          address={address}
          permit={permit}
          active={
            validSession && myStatus?.expiresAt
              ? {
                  expiresAt: myStatus.expiresAt,
                  maxAttempts: myStatus.maxAttempts,
                }
              : undefined
          }
          action={clearanceAction}
          disabled={!operational || busy}
          weekly={weekly}
          onReview={() => void clearanceStep("preparing")}
          onSign={() => void clearanceStep("signing")}
          onCancel={() => {
            setPermit(undefined);
            setError("");
          }}
        />
      )}
      {weekly ? (
        <div className="ranked-grid ranked-weekly-grid">
          <section className="ranked-panel">
            <h2>Your weekly run</h2>
            <p>Only your best score counts toward the standings.</p>
            {currentWeek.isError && (
              <p role="alert">
                Couldn’t load this week’s challenge. Try again shortly.
              </p>
            )}
            {start ? (
              <button
                className="arcade-primary"
                disabled={!operational || busy}
                onClick={() => void act(() => play(start))}
              >
                Launch flight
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
                Enter this week’s challenge
              </button>
            )}
            {activeStart && (
              <p role="status">Confirming your entry. Hang tight.</p>
            )}
          </section>
          {week && validChallenge(week) && (
            <div className="ranked-week-board">
              <WeeklyNavigation
                week={BigInt(week)}
                first={firstWeek.data}
                latest={currentWeek.data}
                onSelect={selectWeek}
              />
              <WeeklyBoard
                key={week}
                address={address}
                weekId={BigInt(week)}
                confirmations={status?.config.confirmations ?? 2}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="ranked-grid">
          <section className="ranked-panel">
            <h2>Challenge a pilot</h2>
            <p>
              Enter your rival’s wallet address, then send them the invite link.
            </p>
            <label htmlFor="invited-pilot">Rival’s wallet address</label>
            <input
              id="invited-pilot"
              value={invite}
              onChange={(event) => setInvite(event.target.value)}
              placeholder="0x…"
            />
            {stakes.escrow ? (
              <>
                <label className="duel-stake-option">
                  <input
                    type="checkbox"
                    checked={addStake}
                    onChange={(event) => setAddStake(event.target.checked)}
                  />
                  Add a stake
                </label>
                {addStake && (
                  <>
                    <label htmlFor="duel-stake-amount">
                      Stake per pilot (testnet cUSDC)
                    </label>
                    <p id="duel-stake-help">
                      Both pilots put in this amount. Win the duel to claim the
                      full pot.
                    </p>
                    <input
                      id="duel-stake-amount"
                      aria-describedby="duel-stake-help"
                      value={stakeInput}
                      inputMode="decimal"
                      maxLength={80}
                      onChange={(event) => setStakeInput(event.target.value)}
                    />
                    {stakeAmount && stakes.decimals !== undefined ? (
                      <p>
                        Winner receives{" "}
                        {formatUnits(stakeAmount * 2n, stakes.decimals)} testnet
                        cUSDC.
                      </p>
                    ) : stakeInput ? (
                      <p>
                        Enter a positive amount within the token precision and
                        payout limit.
                      </p>
                    ) : null}
                  </>
                )}
              </>
            ) : !(stakesEnabled || stakedContract) ? (
              <p>Testnet cUSDC stakes are unavailable on this deployment.</p>
            ) : null}
            <button
              disabled={
                !account.address ||
                !operational ||
                busy ||
                !isAddress(invite) ||
                (addStake && !stakeAmount)
              }
              onClick={() => void act(createChallenge)}
            >
              Create duel
            </button>
          </section>
          <section className="ranked-panel">
            <h2>{validChallenge(challenge) ? "Your duel" : "Join a duel"}</h2>
            <p>
              Open the invite from another pilot or enter the duel number below.
            </p>
            <label htmlFor="ranked-challenge-id">Duel number</label>
            <input
              id="ranked-challenge-id"
              value={challenge}
              inputMode="numeric"
              onChange={(event) => setChallenge(event.target.value)}
            />
            {validChallenge(challenge) && (
              <a href={inviteFor(challenge, address)}>Open invite link</a>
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
                Launch flight
              </button>
            ) : needsDuelClearance ? (
              <>
                <p>Sign your own flight clearance to enter this duel.</p>
                <a className="arcade-primary" href="#flight-clearance">
                  Go to flight clearance
                </a>
              </>
            ) : (
              <button
                className="arcade-primary"
                disabled={
                  !operational ||
                  !validSession ||
                  busy ||
                  Boolean(inviteMismatch) ||
                  !validChallenge(challenge) ||
                  !fundingReady ||
                  activeStart ||
                  Boolean(score)
                }
                onClick={() => void act(queueStart)}
              >
                Enter this duel
              </button>
            )}
            {activeStart && (
              <p role="status">Confirming your entry. Hang tight.</p>
            )}
            {score && (
              <p>
                Run {score.runId} ·{" "}
                {score.status === "confirmed"
                  ? "Score recorded privately"
                  : "Check Flight activity for updates"}
              </p>
            )}
          </section>
        </div>
      )}
      {!weekly && duelId && !inviteMismatch && stakes.error && (
        <p role="alert">
          Could not verify this duel’s stake details. Refresh and try again.
        </p>
      )}
      {activeStakeDeployment &&
        duelId &&
        !inviteMismatch &&
        stakes.escrow &&
        stakes.details &&
        stakes.details.amount > 0n &&
        stakes.decimals !== undefined && (
          <DuelStakePanel
            key={`stake:${challenge}`}
            escrow={stakes.escrow}
            duelId={duelId}
            details={stakes.details}
            decimals={stakes.decimals}
            confirmations={status?.config.confirmations ?? 2}
            onUpdate={stakes.refetch}
          />
        )}
      {!weekly && validChallenge(challenge) && !inviteMismatch && (
        <ChallengeResults
          key={`result:${challenge}`}
          address={address}
          challengeId={BigInt(challenge)}
          confirmations={status?.config.confirmations ?? 2}
        />
      )}
      {myStatus?.pilot && currentStatus && (
        <FlightActivity
          key={`${address}:${myStatus.pilot}:${competitionQuery}`}
          pilot={myStatus.pilot}
          jobs={jobs}
          loadOlder={(cursor, signal) => {
            const query = new URLSearchParams(competitionQuery);
            query.set("after", cursor);
            return api<RankedActivityPage>(
              `/activity?${query}`,
              undefined,
              signal,
            );
          }}
        />
      )}
    </div>
  );
}

export function RankedApp({ shopPage = false }: { shopPage?: boolean }) {
  const query = new URLSearchParams(location.search);
  const path = location.pathname.replace(/\/$/, "");
  const weekly =
    path === "/ranked/weekly" || (path === "/ranked" && query.has("week"));
  const revealPage = query.has("reveal");
  return (
    <Providers>
      <main className="arcade-shell">
        <FlightHeader
          active={
            shopPage ? "shop" : weekly && !revealPage ? "leaderboard" : "play"
          }
          wallet={
            <ConnectButton
              accountStatus={{ smallScreen: "avatar", largeScreen: "full" }}
              chainStatus="icon"
              showBalance={false}
            />
          }
        />
        {shopPage ? (
          <CosmeticShop
            address={cosmeticShopAddress}
            expectedRanked={contract ?? undefined}
            confidential={Boolean(confidentialShopAddress)}
          />
        ) : (
          <RankedScreen weekly={weekly} />
        )}
      </main>
    </Providers>
  );
}

function RankedScreen({ weekly }: { weekly: boolean }) {
  const query = new URLSearchParams(location.search);
  const revealPage = query.has("reveal");
  const path = location.pathname.replace(/\/$/, "");
  const duel = path === "/ranked/duel" || query.has("challenge");
  const selectedContract =
    !weekly && duel && equal(query.get("contract"), stakedContract)
      ? stakedContract
      : contract;
  return (
    <>
      {revealPage ? (
        escrow ? (
          <RevealDesk address={escrow} />
        ) : (
          <section className="ranked-lobby">
            <RankedHeading title="Score reveals">
              <p role="status">
                The Sepolia demo USDC escrow deployment is unavailable.
              </p>
              <a className="arcade-secondary" href="/ranked">
                All competitions
              </a>
            </RankedHeading>
          </section>
        )
      ) : !weekly && !duel ? (
        <RankedModes />
      ) : selectedContract ? (
        <RankedLobby
          key={selectedContract}
          address={selectedContract}
          weekly={weekly}
        />
      ) : (
        <section className="ranked-lobby">
          <RankedHeading title={weekly ? "Weekly Challenge" : "Pilot Duel"}>
            <p role="status">
              This mode is currently offline. You can still fly in practice.
            </p>
            <a className="arcade-primary" href="/practice">
              Fly practice
            </a>
            <a className="arcade-secondary" href="/ranked">
              All competitions
            </a>
          </RankedHeading>
        </section>
      )}
    </>
  );
}
