import { useRef, useState } from "react";
import {
  ArrowRight,
  Crosshair,
  Navigation,
  Radar,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { coordinate, distance } from "@hermes/shared";
import type { Cue, PlayCue } from "../sound";

type Stage = "approach" | "scan" | "locked" | "complete";
const start = { x: 1, y: 3, altitude: 1 };
const contact = { x: 6, y: 1, altitude: 1 };
const crossing = { ...start, x: 2 };

const brief = {
  approach: {
    title: "Close to range six.",
    description:
      "The contact is one square beyond secondary range. Move east to C04.",
    action: "Move to C04",
    Icon: Navigation,
  },
  scan: {
    title: "Scan the contact.",
    description:
      "You’re in secondary range. Spend a turn scanning to read your radar return.",
    action: "Scan contact",
    Icon: Radar,
  },
  locked: {
    title: "Lock acquired.",
    description:
      "Fire the secondary weapon, or maneuver to see why movement breaks a lock.",
    action: "Fire secondary",
    Icon: Crosshair,
  },
  complete: {
    title: "Drill complete.",
    description:
      "You positioned, scanned and fired. In a live match, the contract resolves the shot with encrypted stats and randomness.",
    action: "Enter airspace",
    Icon: ArrowRight,
  },
} as const;

export function RadarDrill({
  enter,
  play,
}: {
  enter: () => void;
  play: PlayCue;
}) {
  const [stage, setStage] = useState<Stage>("approach");
  const [position, setPosition] = useState(start);
  const [turns, setTurns] = useState(0);
  const [message, setMessage] = useState("Radar online. Contact G02.");
  const [effect, setEffect] = useState<{ cue: Cue; turn: number }>();
  const actionButton = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  const { title, description, action, Icon } = brief[stage];
  const range = distance(position, contact);
  const hasLock = stage === "locked";
  const complete = stage === "complete";

  function advance(next: Stage, cue: Cue, text: string) {
    play(cue);
    setStage(next);
    setTurns(turns + 1);
    setEffect({ cue, turn: turns + 1 });
    setMessage(text);
  }
  function performAction() {
    switch (stage) {
      case "approach":
        setPosition(crossing);
        advance("scan", "move", "C04 reached. Secondary range available.");
        break;
      case "scan":
        advance(
          "locked",
          "scan",
          "Training return: strong. Private lock acquired.",
        );
        break;
      case "locked":
        advance("complete", "secondary", "Training shot complete.");
        break;
      case "complete":
        enter();
        break;
    }
  }
  function breakLock() {
    setPosition((p) => ({ ...p, y: p.y === 3 ? 2 : 3 }));
    advance(
      "scan",
      "move",
      "Maneuver confirmed. Lock cleared. Scan again to fire.",
    );
  }
  function reset() {
    play("select");
    setStage("approach");
    setPosition(start);
    setTurns(0);
    setEffect(undefined);
    setMessage("Radar online. Contact G02.");
  }

  return (
    <section
      className="flight-drill"
      id="radar-drill"
      aria-labelledby="drill-title"
    >
      <div className="drill-intro">
        <h2 id="drill-title">Run the radar drill</h2>
        <p>
          Get a feel for movement, private locks, and secondary fire in three
          turns.
        </p>
      </div>
      <div className={`drill-station ${complete ? "drill-complete" : ""}`}>
        <div className="drill-screen">
          <div className="drill-console-bar">
            <span>
              <i className="dot" /> PRACTICE SIMULATION
            </span>
            <span>ALTITUDE 1</span>
          </div>
          <div className="drill-map">
            <svg
              viewBox="0 0 8 5"
              className="drill-geometry"
              aria-hidden="true"
            >
              {Array.from({ length: 8 }, (_, i) => (
                <text key={i} x={i + 0.5} y={0.24} textAnchor="middle">
                  {String.fromCharCode(65 + i)}
                </text>
              ))}
              {Array.from({ length: 5 }, (_, i) => (
                <text key={i} x={0.16} y={i + 0.56}>
                  {i + 1}
                </text>
              ))}
              <circle cx="4" cy="2.5" r="0.9" className="drill-ring" />
              <circle cx="4" cy="2.5" r="1.7" className="drill-ring" />
              <circle cx="4" cy="2.5" r="2.5" className="drill-ring" />

              <motion.g
                initial={false}
                animate={{ x: position.x + 0.5, y: position.y + 0.5 }}
                transition={{ duration: reduced ? 0 : 0.42, ease: "easeOut" }}
              >
                <circle r="0.31" className="drill-own-ring" />
                <path
                  className="drill-own-jet"
                  d="M.26 0-.18-.15-.11 0-.18.15Z"
                />
              </motion.g>

              <g
                transform={`translate(${contact.x + 0.5} ${contact.y + 0.5})`}
                className={hasLock ? "drill-target locked" : "drill-target"}
              >
                <circle r="0.35" />
                <path d="M-.22-.22H-.38V-.06M.22-.22H.38V-.06M-.22.22H-.38V.06M.22.22H.38V.06" />
                <path
                  className="drill-rival-jet"
                  d="M-.22 0 .17-.14.10 0 .17.14Z"
                />
              </g>
              {effect?.cue === "scan" && !reduced && (
                <motion.circle
                  key={effect.turn}
                  cx={position.x + 0.5}
                  cy={position.y + 0.5}
                  className="drill-sweep"
                  initial={{ r: 0.23, opacity: 1 }}
                  animate={{ r: 7, opacity: 0 }}
                  transition={{ duration: 1.3, ease: "easeOut" }}
                />
              )}
              {effect?.cue === "secondary" && !reduced && (
                <motion.line
                  key={effect.turn}
                  className="drill-tracer"
                  x1={position.x + 0.5}
                  y1={position.y + 0.5}
                  x2={contact.x + 0.5}
                  y2={contact.y + 0.5}
                  initial={{ pathLength: 0, opacity: 1 }}
                  animate={{ pathLength: 1, opacity: 0 }}
                  transition={{ duration: 0.85, ease: "easeOut" }}
                />
              )}
            </svg>
            {stage === "approach" && (
              <button
                type="button"
                className="drill-waypoint"
                onClick={() => {
                  performAction();
                  actionButton.current?.focus({ preventScroll: true });
                }}
                aria-label="Fly to square C04"
              >
                <Crosshair aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="drill-console-bar drill-readout">
            <span>
              <i className="drill-own-dot" /> YOU {coordinate(position)}
            </span>
            <span>
              <i className="drill-rival-dot" /> CONTACT {coordinate(contact)}
            </span>
            <span>RANGE {range}</span>
          </div>
        </div>
        <div className="drill-controls">
          <ol className="drill-steps" aria-label="Drill progress">
            {(["approach", "scan", "locked", "complete"] as const).map(
              (value, i) => (
                <li
                  key={value}
                  aria-current={stage === value ? "step" : undefined}
                  data-completed={
                    ["approach", "scan", "locked", "complete"].indexOf(stage) >
                    i
                  }
                >
                  {["Move", "Scan", "Fire", "Done"][i]}
                </li>
              ),
            )}
          </ol>
          <div className="drill-instruction">
            <h3>{title}</h3>
            <p>{description}</p>
          </div>
          <p
            role="status"
            aria-atomic="true"
            className={`drill-telemetry ${hasLock ? "locked" : ""}`}
          >
            {complete ? (
              <ShieldCheck size={16} aria-hidden="true" />
            ) : (
              <Radar size={16} aria-hidden="true" />
            )}
            {message}
          </p>
          <button
            className="primary drill-action"
            onClick={performAction}
            ref={actionButton}
          >
            <Icon size={17} aria-hidden="true" />{" "}
            {complete ? "Go to match setup" : action}
          </button>
          <div className="drill-options">
            {hasLock && (
              <button onClick={breakLock}>
                <Navigation size={14} /> Break lock
              </button>
            )}
            {turns > 0 && (
              <button onClick={reset}>
                <RotateCcw size={14} /> Restart drill
              </button>
            )}
          </div>
          <p className="drill-footnote">
            Scripted training contact · No wallet or transaction
          </p>
        </div>
      </div>
    </section>
  );
}
