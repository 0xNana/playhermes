import { useEffect, useRef, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useBlockNumber, useSwitchChain } from "wagmi";
import {
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  Copy,
  LoaderCircle,
  RefreshCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  CHAIN_ID,
  DEFAULT_LOADOUT,
  parseMatchId,
  shortAddress,
  type Loadout,
} from "@hermes/shared";
import { useGame } from "./use-game";
import { BOT_ADDRESS, GAME_ADDRESS } from "./config";
import { Landing } from "./components/Landing";
import { HermesMark } from "./components/HermesBrand";
import { Hangar } from "./components/Hangar";
import { Battlefield } from "./components/Battlefield";
import { MatchLobby } from "./components/MatchLobby";
import { SoundProvider, useSound } from "./sound";
import { Providers } from "./providers";

export function TacticalApp() {
  return (
    <SoundProvider>
      <Providers>
        <App />
      </Providers>
    </SoundProvider>
  );
}

export function App() {
  const [matchId, setMatchId] = useState(() =>
    parseMatchId(new URLSearchParams(location.search).get("match")),
  );
  const [entered, setEntered] = useState(!!matchId);
  const [classId, setClass] = useState(0);
  const [loadout, setLoadout] = useState<Loadout>([...DEFAULT_LOADOUT]);
  const [copied, setCopied] = useState("");
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));
  const game = useGame(matchId);
  const sound = useSound();
  const play = sound.play;
  const m = game.match.data;
  const observed = useRef<
    { id?: bigint; status: number; turn: number } | undefined
  >(undefined);
  const status = m?.status;
  const turn = m?.turn;
  const activePilot = m?.activePilot;
  const winner = m?.winner;
  useEffect(() => {
    const previous = observed.current;
    if (status === undefined || turn === undefined) return;
    observed.current = { id: matchId, status, turn };
    if (!previous || previous.id !== matchId) return;
    if ((status === 3 || status === 4) && previous.status < 3) {
      play(
        winner?.toLowerCase() === game.address?.toLowerCase()
          ? "victory"
          : "debrief",
      );
    } else if (
      status === 1 &&
      (previous.turn !== turn || previous.status === 0) &&
      activePilot === game.pilot
    ) {
      const timer = setTimeout(() => play("ready"), 500);
      return () => clearTimeout(timer);
    }
  }, [
    matchId,
    status,
    turn,
    activePilot,
    winner,
    game.pilot,
    game.address,
    play,
  ]);
  const botMatch =
    !!BOT_ADDRESS && m?.invited.toLowerCase() === BOT_ADDRESS.toLowerCase();
  const { switchChain } = useSwitchChain();
  const network = useBlockNumber({
    chainId: CHAIN_ID,
    query: { refetchInterval: 15000, retry: 1 },
  });
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  function open(id?: bigint) {
    setCopied("");
    setMatchId(id);
    setEntered(true);
    const url = new URL(location.href);
    url.hash = "";
    if (id) url.searchParams.set("match", String(id));
    else url.searchParams.delete("match");
    history.replaceState(null, "", url);
    window.scrollTo(0, 0);
  }
  async function share() {
    try {
      const url = new URL(location.href);
      url.hash = "";
      await navigator.clipboard.writeText(url.href);
      setCopied("Invite link copied");
    } catch {
      setCopied("Copy the URL from your browser address bar.");
    }
  }
  const blocked = !game.permitted || game.pending;
  const finished = m && (m.status === 3 || m.status === 4);
  const progressStage = {
    idle: "",
    encrypting: "ENCRYPTING INPUT",
    authorizing: "PRIVATE AUTHORIZATION",
    simulating: "CHECKING ACTION",
    wallet: "WALLET SIGNATURE",
    confirming: "AWAITING BLOCK",
    decrypting: "KMS RESULT PROOF",
    success: "ACTION CONFIRMED",
    error: "ACTION NEEDS ATTENTION",
  }[game.progress.phase];
  const progressHint =
    game.progress.phase === "wallet" || game.progress.phase === "authorizing"
      ? "Check your wallet for the request."
      : game.progress.phase === "confirming"
        ? "Your action will appear after the transaction confirms."
        : game.progress.phase === "error"
          ? "Review the message, then choose the action again to retry."
          : game.progress.phase === "success"
            ? "Public match state is refreshing."
            : undefined;
  return (
    <div className="app-shell">
      <header className="site-header">
        <button
          className="brand"
          onClick={() => setEntered(false)}
          aria-label="Hermes home"
        >
          <HermesMark />
          <span>
            <span>HERMES</span>
            <small>CONFIDENTIAL AIR COMBAT</small>
          </span>
        </button>
        <nav>
          <a href="#briefing" onClick={() => setEntered(false)}>
            Mission brief
          </a>
          <span className="network">
            <i className={`dot ${network.isError ? "offline" : ""}`} />
            {network.isError
              ? "RPC UNREACHABLE"
              : network.data
                ? `SEPOLIA / ${network.data}`
                : "CONNECTING RPC"}
          </span>
          <button
            type="button"
            className="sound-toggle"
            aria-label="Game sound"
            aria-pressed={sound.mode === "on"}
            disabled={sound.mode === "starting"}
            title={
              sound.mode === "unavailable"
                ? "Sound unavailable. Click to retry."
                : sound.mode === "on"
                  ? "Mute game sound"
                  : "Enable game sound"
            }
            onClick={() => void sound.toggle()}
          >
            {sound.mode === "on" ? (
              <Volume2 size={17} />
            ) : (
              <VolumeX size={17} />
            )}
            <span>
              {sound.mode === "unavailable"
                ? "Sound unavailable"
                : sound.mode === "on"
                  ? "Sound on"
                  : "Sound off"}
            </span>
          </button>
          <ConnectButton chainStatus="icon" showBalance={false} />
        </nav>
      </header>
      {!entered ? (
        <Landing
          play={play}
          enter={() => {
            play("online");
            setEntered(true);
            window.scrollTo(0, 0);
          }}
        />
      ) : (
        <main className="operations">
          <div className="mission-bar">
            <span>
              OPERATIONS / {matchId ? `AIRSPACE ${matchId}` : "NEW SORTIE"}
              {botMatch && " / VS HERMES BOT"}
            </span>
            {matchId && (
              <button onClick={() => open()}>
                New match <ArrowUpRight size={14} />
              </button>
            )}
          </div>
          {game.issue && (
            <div className="notice">
              <b>CONNECTION REQUIRED</b>
              <p>{game.issue}</p>
              <button onClick={() => void game.refresh()}>
                <RefreshCw size={14} /> Retry connection
              </button>
            </div>
          )}
          {game.address && game.chainId !== CHAIN_ID && (
            <div className="notice">
              <p>Switch your wallet to Ethereum Sepolia to fly.</p>
              <button onClick={() => switchChain({ chainId: CHAIN_ID })}>
                Switch to Sepolia
              </button>
            </div>
          )}
          {game.progress.phase !== "idle" && (
            <div
              role={game.progress.phase === "error" ? "alert" : "status"}
              className={`transaction ${game.progress.phase}`}
              aria-busy={game.pending}
            >
              <div className="transaction-main">
                {game.progress.phase === "success" ? (
                  <CheckCircle2 aria-hidden="true" />
                ) : game.progress.phase === "error" ? (
                  <CircleAlert aria-hidden="true" />
                ) : (
                  <LoaderCircle
                    className="transaction-spin"
                    aria-hidden="true"
                  />
                )}
                <div>
                  <b>{progressStage}</b>
                  <p>{game.progress.label}</p>
                  {progressHint && <small>{progressHint}</small>}
                </div>
              </div>
              {game.progress.hash && (
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={`https://sepolia.etherscan.io/tx/${game.progress.hash}`}
                >
                  View transaction <ArrowUpRight size={14} />
                </a>
              )}
            </div>
          )}
          {matchId && game.match.isLoading && (
            <div className="panel loading" role="status">
              Acquiring public battlefield state…
            </div>
          )}
          {game.match.isError && (
            <div role="alert" className="notice">
              Could not load this match. Check the ID and network.
              <button onClick={() => void game.refresh()}>Retry</button>
            </div>
          )}
          {m && !finished && now > Number(m.deadline) && (
            <div className="notice timeout-notice">
              <p>Deadline reached. Resolve the timeout on-chain.</p>
              <button disabled={blocked} onClick={() => void game.timeout()}>
                Resolve timeout
              </button>
            </div>
          )}
          {finished ? (
            <section className={`outcome ${m.status === 4 ? "cancelled" : ""}`}>
              <div className="outcome-topline">
                <p className="eyebrow">
                  MISSION DEBRIEF / CONFIRMED CONTRACT STATE
                </p>
                <span className="tag">
                  <i className="dot" /> SEPOLIA / FINAL
                </span>
              </div>
              <h1>
                {m.status === 4
                  ? "Sortie cancelled"
                  : BigInt(m.winner) === 0n
                    ? "Stalemate"
                    : m.winner.toLowerCase() === game.address?.toLowerCase()
                      ? "Air superiority."
                      : game.pilot >= 0
                        ? "Mission lost."
                        : "Victory confirmed."}
              </h1>
              <p className="outcome-lede">
                This result is read from the deployed contract. Combat victories
                require a verified KMS proof; timeouts are enforced on-chain.
              </p>
              <div className="outcome-facts">
                <div>
                  <span>MATCH ID</span>
                  <strong>{String(matchId)}</strong>
                </div>
                <div>
                  <span>TURNS PLAYED</span>
                  <strong>{m.turn}</strong>
                </div>
                <div>
                  <span>WINNING PILOT</span>
                  <strong>
                    {BigInt(m.winner) === 0n ? "NONE" : shortAddress(m.winner)}
                  </strong>
                </div>
                <div>
                  <span>FINAL STATE</span>
                  <strong>{m.status === 4 ? "CANCELLED" : "CONFIRMED"}</strong>
                </div>
              </div>
              <div className="outcome-actions">
                <button className="primary" onClick={() => open()}>
                  Play again <ArrowUpRight size={18} />
                </button>
                <button onClick={() => void share()}>
                  Share match <Copy size={16} />
                </button>
                <span role="status" className="share-feedback">
                  {copied}
                </span>
              </div>
            </section>
          ) : m && m.status !== 0 ? (
            <Battlefield
              key={String(matchId)}
              game={game}
              now={now}
              botOpponent={botMatch}
              play={play}
            />
          ) : (
            <div className="sortie-setup">
              <div className="setup-heading">
                <h1>Configure your advantage.</h1>
                <p>
                  Choose a public airframe and customize its private
                  capabilities.
                </p>
              </div>
              <MatchLobby
                matchId={matchId}
                game={game}
                classId={classId}
                open={open}
                share={share}
                copied={copied}
                loadout={loadout}
                now={now}
              />
              <Hangar
                classId={
                  m && game.pilot >= 0
                    ? m.aircraft[game.pilot].classId
                    : classId
                }
                setClass={setClass}
                classLocked={!!m && game.pilot >= 0}
                committed={!!m?.aircraft[game.pilot]?.ready}
                loadout={loadout}
                setLoadout={setLoadout}
                locked={game.pending || !!m?.aircraft[game.pilot]?.ready}
              />
            </div>
          )}
        </main>
      )}
      <footer>
        <span>
          <span className="cyan-text">HERMES</span> / VISIBLE AIRCRAFT.
          INVISIBLE CAPABILITIES.
        </span>
        <span>
          {GAME_ADDRESS ? (
            <a
              href={`https://sepolia.etherscan.io/address/${GAME_ADDRESS}`}
              target="_blank"
              rel="noreferrer"
            >
              View configured contract ↗
            </a>
          ) : (
            "SEPOLIA CONTRACT / NOT DEPLOYED"
          )}
        </span>
      </footer>
    </div>
  );
}
