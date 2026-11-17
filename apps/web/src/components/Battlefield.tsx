import { useState } from "react";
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
  const mine = game.pilot >= 0 ? game.pilot : 0;
  const own = m.aircraft[mine];
  const enemy = m.aircraft[1 - mine];
  const [selected, setSelected] = useState<Position>();
  const [overlay, setOverlay] = useState("move");
  const canAct =
    game.permitted &&
    !game.pending &&
    game.pilot === m.activePilot &&
    m.status === 1 &&
    now <= Number(m.deadline);
  const separation = distance(own, enemy);
  const moveOk = selected && legalMove(own, selected, enemy);
  return (
    <section className="battle">
      <div className="battle-heading">
        <div>
          <p className="eyebrow">LIVE TACTICAL FEED / PUBLIC POSITION DATA</p>
          <h2>
            {m.status === 2
              ? "Verifying encrypted outcome"
              : game.pilot === m.activePilot
                ? "Your command, pilot."
                : "Awaiting opponent command."}
          </h2>
        </div>
        <div className="turn-clock">
          <b>TURN {m.turn}</b>
          <span>{Math.max(0, Number(m.deadline) - now)}s REMAINING</span>
        </div>
      </div>
      <div className="battle-layout">
        <aside className="panel telemetry">
          <p className="eyebrow">FRIENDLY / {shortAddress(m.pilots[mine])}</p>
          <div className="telemetry-plane">
            <Aircraft spectre={own.classId === 1} />
          </div>
          <h3>{CLASSES[own.classId].name}</h3>
          <p>
            {coordinate(own)} · ALT {own.altitude} · HDG{" "}
            {["N", "E", "S", "W"][own.facing]}
          </p>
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
                <b>{game.intel?.[i] ?? <LockKeyhole size={13} />}</b>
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
            Your wallet authorization unlocks only your telemetry. Enemy
            capabilities remain encrypted.
          </p>
        </aside>
        <div className="map-panel">
          <div className="map-toolbar">
            <span>
              <i className="dot" /> AIRSPACE / 12 × 12
            </span>
            <div>
              {["move", "primary", "secondary"].map((mode) => (
                <button
                  key={mode}
                  aria-pressed={overlay === mode}
                  className={overlay === mode ? "active" : ""}
                  onClick={() => setOverlay(mode)}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
          <div
            className={`battle-grid ${game.pending ? "processing" : ""}`}
            role="group"
            aria-label="Tactical battlefield"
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
                  : distance(own, pos) <= (overlay === "primary" ? 4 : 6);
              return (
                <button
                  key={i}
                  aria-label={`${coordinate(pos)}${friendly ? " friendly aircraft" : ""}${hostile ? " enemy aircraft" : ""}`}
                  aria-pressed={selected?.x === x && selected?.y === y}
                  className={`cell ${inRange ? "in-range" : ""} ${friendly ? "friendly" : ""} ${hostile ? "hostile" : ""} ${selected?.x === x && selected?.y === y ? "chosen" : ""}`}
                  onClick={() => setSelected(pos)}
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
          <div className="map-footer">
            <span>CYAN / FRIENDLY</span>
            <span>RED / HOSTILE</span>
            <span>POSITION PUBLIC · STRENGTH UNKNOWN</span>
          </div>
        </div>
        <aside className="panel command">
          <p className="eyebrow">TACTICAL COMMAND</p>
          <h3>Contact {coordinate(enemy)}</h3>
          <p>
            Distance {separation} · altitude {enemy.altitude}
          </p>
          <div className="contact-secret">
            <LockKeyhole size={22} />
            <span>
              ENEMY CAPABILITIES
              <br />
              <b>ENCRYPTED</b>
            </span>
          </div>
          <label>
            Selected coordinate
            <input
              readOnly
              value={selected ? coordinate(selected) : "Select a grid square"}
            />
          </label>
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
