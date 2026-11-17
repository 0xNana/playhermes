import { useEffect, useState, type KeyboardEvent } from "react";
import {
  Crosshair,
  LockKeyhole,
  Radar,
  Navigation,
  RefreshCw,
} from "lucide-react";
import {
  CLASSES,
  coordinate,
  distance,
  legalMove,
  shortAddress,
  type Position,
} from "@cipherskies/shared";
import type { GameController } from "../use-game";
import { Aircraft } from "./Aircraft";
import { BattleEffect } from "./BattleEffect";
export function Battlefield({
  game,
  now,
}: {
  game: GameController;
  now: number;
}) {
  const m = game.match.data!;
  const isPilot = game.pilot >= 0;
  const mine = isPilot ? game.pilot : 0;
  const privateIntel = isPilot ? game.intel : undefined;
  const own = m.aircraft[mine];
  const enemy = m.aircraft[1 - mine];
  const [selected, setSelected] = useState<Position>();
  const [overlay, setOverlay] = useState<"move" | "primary" | "secondary">(
    "move",
  );
  useEffect(() => setSelected(undefined), [m.turn, own.x, own.y, own.altitude]);
  const expired = now > Number(m.deadline);
  const timeLeft = Math.max(0, Number(m.deadline) - now);
  const timeLimit = m.status === 2 ? 600 : 180;
  const clockProgress = Math.min(100, Math.round((timeLeft / timeLimit) * 100));
  const phaseLabel =
    m.status === 2
      ? "OUTCOME PENDING"
      : expired
        ? "TURN EXPIRED"
        : !isPilot
          ? "OBSERVING MATCH"
          : game.pilot === m.activePilot
            ? "YOUR TURN"
            : "OPPONENT TURN";
  const canAct =
    game.permitted &&
    !game.pending &&
    game.pilot === m.activePilot &&
    m.status === 1 &&
    !expired;
  const separation = distance(own, enemy);
  const moveOk = selected && legalMove(own, selected, enemy);
  const selectedIsEnemy = selected?.x === enemy.x && selected?.y === enemy.y;
  const selectionHint = !selected
    ? "Choose a square on the radar. Arrow keys move the cursor."
    : overlay === "move"
      ? moveOk
        ? "Legal maneuver · consumes this turn"
        : selectedIsEnemy
          ? "Enemy airspace · movement blocked"
          : "Move one square or one altitude band"
      : selectedIsEnemy
        ? separation <= (overlay === "primary" ? 4 : 6)
          ? "Contact inside weapon range"
          : "Contact outside weapon range"
        : "Select the hostile contact to inspect range";
  function handleCellKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    i: number,
  ) {
    const delta =
      event.key === "ArrowUp"
        ? -12
        : event.key === "ArrowDown"
          ? 12
          : event.key === "ArrowLeft"
            ? -1
            : event.key === "ArrowRight"
              ? 1
              : 0;
    if (!delta) return;
    const next = i + delta;
    if (
      next < 0 ||
      next >= 144 ||
      (delta === -1 && i % 12 === 0) ||
      (delta === 1 && i % 12 === 11)
    )
      return;
    event.preventDefault();
    setSelected({
      ...(selected ?? own),
      x: next % 12,
      y: Math.floor(next / 12),
    });
    event.currentTarget.parentElement
      ?.querySelector<HTMLButtonElement>(`[data-cell-index="${next}"]`)
      ?.focus();
  }
  return (
    <section className="battle">
      <div className="battle-heading">
        <div>
          <p className="eyebrow">LIVE TACTICAL FEED / PUBLIC POSITION DATA</p>
          <h2>
            {m.status === 2
              ? "Encrypted outcome awaiting proof."
              : !isPilot
                ? "Watching the airspace."
                : game.pilot === m.activePilot
                  ? "Your command, pilot."
                  : "Awaiting opponent command."}
          </h2>
          <p className="battle-prompt">
            {m.status === 2
              ? "Either pilot can relay the public KMS result to continue or finish the match."
              : !isPilot
                ? "Positions and actions are public. Capabilities remain private to each pilot."
                : game.pilot === m.activePilot
                  ? "Choose one maneuver, scan, or engagement before your clock expires."
                  : "Plan your next move while the other pilot takes their turn."}
          </p>
        </div>
        <div className={`turn-clock ${timeLeft <= 30 ? "urgent" : ""}`}>
          <span className="phase-pill">{phaseLabel}</span>
          <b>TURN {m.turn}</b>
          <span>
            {timeLeft}s {m.status === 2 ? "TO VERIFY" : "REMAINING"}
          </span>
          <div
            className="clock-track"
            role="progressbar"
            aria-label={
              m.status === 2
                ? "Settlement time remaining"
                : "Turn time remaining"
            }
            aria-valuemin={0}
            aria-valuemax={timeLimit}
            aria-valuenow={Math.min(timeLeft, timeLimit)}
          >
            <i style={{ width: `${clockProgress}%` }} />
          </div>
        </div>
      </div>
      <div className="battle-layout">
        <aside className="panel telemetry">
          <p className="eyebrow">
            {isPilot ? "FRIENDLY" : "PILOT 01"} / {shortAddress(m.pilots[mine])}
          </p>
          <div className="telemetry-plane">
            <Aircraft spectre={own.classId === 1} />
          </div>
          <h3>{CLASSES[own.classId].name}</h3>
          <p>
            {coordinate(own)} · ALT {own.altitude} · HDG{" "}
            {["N", "E", "S", "W"][own.facing]}
          </p>
          <div className="telemetry-label">
            <span>PRIVATE TELEMETRY</span>
            <b>{privateIntel ? "DECRYPTED" : "SEALED"}</b>
          </div>
          <div className="private-stats">
            {[
              "Health",
              "Armor",
              "Stealth",
              "ECM",
              "Power",
              "Primary ammo",
              "Secondary ammo",
              "Scan quality",
              "Last hit (0 / 1)",
            ].map((name, i) => (
              <div key={name}>
                <span>{name}</span>
                <b>
                  {privateIntel?.[i] ?? (
                    <>
                      <LockKeyhole size={13} aria-hidden="true" />
                      <span className="sr-only">Encrypted</span>
                    </>
                  )}
                </b>
              </div>
            ))}
          </div>
          <button
            disabled={!game.permitted || game.pilot < 0 || game.pending}
            onClick={() => void game.decrypt()}
          >
            <LockKeyhole size={15} /> Decrypt intelligence
          </button>
          <p className="micro">
            {isPilot
              ? "Your wallet unlocks only your telemetry. Enemy capabilities remain encrypted."
              : "Only the connected pilot can decrypt this aircraft's telemetry."}
          </p>
        </aside>
        <div className="map-panel">
          <div className="map-toolbar">
            <span>
              <i className="dot" /> AIRSPACE / 12 × 12
            </span>
            <div>
              {(["move", "primary", "secondary"] as const).map((mode) => (
                <button
                  key={mode}
                  aria-pressed={overlay === mode}
                  className={overlay === mode ? "active" : ""}
                  onClick={() => setOverlay(mode)}
                >
                  {mode === "move"
                    ? "MOVE"
                    : `${mode.toUpperCase()} / R${mode === "primary" ? 4 : 6}`}
                </button>
              ))}
            </div>
          </div>
          <div className="map-frame">
            <span className="axis-corner" aria-hidden="true">
              N
            </span>
            <div className="column-axis" aria-hidden="true">
              {Array.from({ length: 12 }, (_, i) => (
                <span key={i}>{String.fromCharCode(65 + i)}</span>
              ))}
            </div>
            <div className="row-axis" aria-hidden="true">
              {Array.from({ length: 12 }, (_, i) => (
                <span key={i}>{String(i + 1).padStart(2, "0")}</span>
              ))}
            </div>
            <div
              className={`battle-grid ${game.pending ? "processing" : ""}`}
              role="group"
              aria-label="Tactical battlefield"
              aria-description="Use arrow keys to move between squares, then Enter or Space to select."
            >
              {Array.from({ length: 144 }, (_, i) => {
                const x = i % 12,
                  y = Math.floor(i / 12);
                const pos = { ...own, x, y };
                const friendly = own.x === x && own.y === y,
                  hostile = enemy.x === x && enemy.y === y;
                const inRange =
                  overlay === "move"
                    ? legalMove(own, pos, enemy)
                    : distance(own, hostile ? enemy : pos) <=
                      (overlay === "primary" ? 4 : 6);
                const chosen = selected?.x === x && selected?.y === y;
                return (
                  <button
                    key={i}
                    data-cell-index={i}
                    aria-label={`${coordinate(pos)}${friendly ? " friendly aircraft" : ""}${hostile ? " enemy aircraft" : ""}`}
                    aria-pressed={chosen}
                    tabIndex={selected ? (chosen ? 0 : -1) : friendly ? 0 : -1}
                    className={`cell ${inRange ? "in-range" : ""} ${friendly ? "friendly" : ""} ${hostile ? "hostile" : ""} ${chosen ? "chosen" : ""}`}
                    onKeyDown={(event) => handleCellKeyDown(event, i)}
                    onClick={() => setSelected({ ...(selected ?? own), x, y })}
                  >
                    <span className="cell-coordinate">{coordinate(pos)}</span>
                    {(friendly || hostile) && (
                      <>
                        <Aircraft
                          spectre={(friendly ? own : enemy).classId === 1}
                          facing={(friendly ? own : enemy).facing}
                        />
                        <small>ALT {(friendly ? own : enemy).altitude}</small>
                      </>
                    )}
                  </button>
                );
              })}
              <BattleEffect game={game} />
            </div>
          </div>
          <div className="map-footer">
            <span>
              <i className="legend-swatch friendly-swatch" />{" "}
              {isPilot ? "FRIENDLY" : "PILOT 01"}
            </span>
            <span>
              <i className="legend-swatch hostile-swatch" />{" "}
              {isPilot ? "HOSTILE" : "PILOT 02"}
            </span>
            <span>POSITION PUBLIC · STRENGTH UNKNOWN</span>
          </div>
        </div>
        <aside className="panel command">
          <p className="eyebrow">TACTICAL COMMAND</p>
          <h3>Contact {coordinate(enemy)}</h3>
          <p>
            RANGE {separation} · ALTITUDE {enemy.altitude}
          </p>
          <div className="contact-secret">
            <LockKeyhole size={22} />
            <span>
              ENEMY CAPABILITIES
              <br />
              <b>ENCRYPTED</b>
            </span>
          </div>
          <div className="selection-readout" aria-live="polite">
            <span>SELECTED SQUARE</span>
            <strong>{selected ? coordinate(selected) : "— —"}</strong>
            <small>{selectionHint}</small>
          </div>
          <label>
            Altitude
            <select
              value={selected?.altitude ?? own.altitude}
              onChange={(e) =>
                setSelected({
                  ...(selected ?? own),
                  altitude: Number(e.target.value),
                })
              }
            >
              {[0, 1, 2].map((n) => (
                <option key={n} value={n}>
                  Band {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Facing
            <select
              value={selected?.facing ?? own.facing}
              onChange={(e) =>
                setSelected({
                  ...(selected ?? own),
                  facing: Number(e.target.value),
                })
              }
            >
              {["North", "East", "South", "West"].map((n, i) => (
                <option key={n} value={i}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={!canAct || !moveOk}
            onClick={() => selected && void game.move(selected)}
          >
            <Navigation size={16} /> Move {selected ? coordinate(selected) : ""}
          </button>
          <button
            disabled={!canAct || separation > 8}
            onClick={() => void game.scan()}
          >
            <Radar size={16} /> Scan contact <small>R8</small>
          </button>
          <button
            disabled={!canAct || separation > 4}
            onClick={() => void game.engage(false)}
          >
            <Crosshair size={16} /> Primary shot <small>R4</small>
          </button>
          <button
            className="amber"
            disabled={!canAct || separation > 6}
            onClick={() => void game.engage(true)}
          >
            <Crosshair size={16} /> Secondary shot <small>R6 / LOCK</small>
          </button>
          <p className="micro">
            One action per turn. Secondary fire requires a private lock. Moving
            breaks both locks.
          </p>
          {m.status === 2 && (
            <button
              className="primary"
              disabled={!game.permitted || game.pending}
              onClick={() => void game.settle()}
            >
              <Shield /> Verify outcome
            </button>
          )}
          <button disabled={game.pending} onClick={() => void game.refresh()}>
            <RefreshCw size={14} /> Refresh feed
          </button>
        </aside>
      </div>
      <div className="flight-log panel">
        <p className="eyebrow">COMBAT LOG / CONFIRMED CHAIN EVENTS</p>
        {game.logs.isError ? (
          <p>Log unavailable. Refresh to retry.</p>
        ) : game.logs.data?.length ? (
          game.logs.data.map((log) => (
            <p key={`${log.transactionHash}:${log.logIndex}`}>
              <span>T{log.args.turn}</span> Pilot {Number(log.args.pilot) + 1} ·{" "}
              {
                [
                  "Maneuver",
                  "Radar scan",
                  "Primary engagement",
                  "Secondary engagement",
                ][Number(log.args.kind)]
              }{" "}
              · {String.fromCharCode(65 + Number(log.args.x))}
              {Number(log.args.y) + 1} / ALT {log.args.altitude}
            </p>
          ))
        ) : (
          <p>No confirmed actions in the recent 2,000-block window.</p>
        )}
      </div>
    </section>
  );
}
function Shield() {
  return <LockKeyhole size={16} />;
}
