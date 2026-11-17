import { useEffect, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useBlockNumber, useSwitchChain } from "wagmi";
import { ArrowUpRight, Copy, Radar, RefreshCw } from "lucide-react";
import {
  CHAIN_ID,
  DEFAULT_LOADOUT,
  parseMatchId,
  shortAddress,
  validLoadout,
  type Loadout,
} from "@cipherskies/shared";
import { useGame } from "./use-game";
import { GAME_ADDRESS } from "./config";
import { Landing } from "./components/Landing";
import { Hangar } from "./components/Hangar";
import { Battlefield } from "./components/Battlefield";
export function App() {
  const [matchId, setMatchId] = useState(() =>
    parseMatchId(new URLSearchParams(location.search).get("match")),
  );
  const [entered, setEntered] = useState(!!matchId);
  const [classId, setClass] = useState(0);
  const [loadout, setLoadout] = useState<Loadout>([...DEFAULT_LOADOUT]);
  const [joinId, setJoinId] = useState("");
  const [copied, setCopied] = useState("");
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));
  const game = useGame(matchId);
  const m = game.match.data;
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
    setMatchId(id);
    setEntered(true);
    const url = new URL(location.href);
    if (id) url.searchParams.set("match", String(id));
    else url.searchParams.delete("match");
    history.replaceState(null, "", url);
  }
  async function share() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied("Invite link copied");
    } catch {
      setCopied("Copy the URL from your browser address bar.");
    }
  }
  const blocked = !game.permitted || game.pending;
  const finished = m && (m.status === 3 || m.status === 4);
  return (
    <div className="app-shell">
      <header className="site-header">
        <button
          className="brand"
          onClick={() => setEntered(false)}
          aria-label="CipherSkies home"
        >
          <Radar />
          <span>
            CIPHER<span>SKIES</span>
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
          <ConnectButton chainStatus="icon" showBalance={false} />
        </nav>
      </header>
      {!entered ? (
        <Landing enter={() => setEntered(true)} />
      ) : (
        <main>
          <div className="mission-bar">
            <span>
              OPERATIONS / {matchId ? `AIRSPACE ${matchId}` : "NEW SORTIE"}
            </span>
            <button onClick={() => open()}>
              New match <ArrowUpRight size={14} />
            </button>
          </div>
          {game.issue && (
            <div className="notice">
              <b>DEPLOYMENT PENDING</b>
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
            >
              <span>
                {game.pending && <span className="spinner" />}
                {game.progress.label}
              </span>
              {game.progress.hash && (
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={`https://sepolia.etherscan.io/tx/${game.progress.hash}`}
                >
                  View transaction ↗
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
          {finished ? (
            <section className="outcome">
              <p className="eyebrow">
                MISSION DEBRIEF / CONFIRMED CONTRACT STATE
              </p>
              <h1>
                {m.status === 4
                  ? "Sortie cancelled"
                  : BigInt(m.winner) === 0n
                    ? "Stalemate"
                    : m.winner.toLowerCase() === game.address?.toLowerCase()
                      ? "Air superiority."
                      : "Mission complete."}
              </h1>
              <p>
                Winner:{" "}
                {BigInt(m.winner) === 0n ? "None" : shortAddress(m.winner)} ·{" "}
                {m.turn} turns · Match {String(matchId)}
              </p>
              <p>
                Combat victories require a verified KMS proof. Timeouts are
                enforced by the contract; cancelled sorties award no winner.
              </p>
              <button className="primary" onClick={() => open()}>
                Play again <ArrowUpRight size={18} />
              </button>
              <button onClick={() => void share()}>
                Share match <Copy size={16} />
              </button>
            </section>
          ) : m && m.status !== 0 ? (
            <Battlefield game={game} now={now} />
          ) : (
            <>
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
              <section className="lobby panel">
                <div>
                  <p className="eyebrow">
                    MULTIPLAYER / TWO INDEPENDENT WALLETS
                  </p>
                  <h2>
                    {matchId
                      ? `Airspace ${matchId}`
                      : "Your next rival is waiting."}
                  </h2>
                  <p>
                    No deposit. Each pilot pays their own testnet transaction
                    gas.
                  </p>
                </div>
                {!matchId ? (
                  <div className="lobby-actions">
                    <button
                      className="primary"
                      disabled={blocked}
                      onClick={async () => {
                        const id = await game.create(classId);
                        if (id) open(id);
                      }}
                    >
                      Create match <ArrowUpRight size={17} />
                    </button>
                    <label>
                      Match ID
                      <input
                        inputMode="numeric"
                        placeholder="Enter invite match ID"
                        value={joinId}
                        onChange={(e) => setJoinId(e.target.value)}
                      />
                    </label>
                    <button
                      disabled={!parseMatchId(joinId)}
                      onClick={() => open(parseMatchId(joinId))}
                    >
                      Open airspace
                    </button>
                  </div>
                ) : (
                  <div className="lobby-actions">
                    {m?.pilots.map((pilot, i) => (
                      <div className="pilot-row" key={i}>
                        <span>
                          PILOT 0{i + 1} /{" "}
                          {shortAddress(
                            BigInt(pilot) === 0n ? undefined : pilot,
                          )}
                        </span>
                        <b>
                          {m.aircraft[i].ready ? "READY" : "AWAITING LOADOUT"}
                        </b>
                      </div>
                    ))}
                    <button onClick={() => void share()}>
                      <Copy size={16} /> Copy challenge link
                    </button>
                    {m && game.pilot < 0 && BigInt(m.pilots[1]) === 0n && (
                      <button
                        className="primary"
                        disabled={blocked}
                        onClick={() => void game.join(classId)}
                      >
                        Join with selected aircraft
                      </button>
                    )}
                    {m && game.pilot >= 0 && !m.aircraft[game.pilot].ready && (
                      <button
                        className="primary"
                        disabled={blocked || !validLoadout(loadout)}
                        onClick={() => void game.commit(loadout)}
                      >
                        Encrypt & deploy loadout
                      </button>
                    )}
                    {m && m.aircraft.every((a) => a.ready) && (
                      <button
                        className="primary"
                        disabled={blocked || game.pilot < 0}
                        onClick={() => void game.start()}
                      >
                        Launch match
                      </button>
                    )}
                  </div>
                )}
              </section>
            </>
          )}
          {m && !finished && now > Number(m.deadline) && (
            <div className="notice">
              <p>Deadline reached. Resolve the timeout on-chain.</p>
              <button disabled={blocked} onClick={() => void game.timeout()}>
                Resolve timeout
              </button>
            </div>
          )}
          <p role="status">{copied}</p>
        </main>
      )}
      <footer>
        <span>
          CIPHER<span className="cyan-text">SKIES</span> / VISIBLE AIRCRAFT.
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
