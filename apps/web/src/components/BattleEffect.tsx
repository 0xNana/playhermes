import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { GameController } from "../use-game";
import type { PlayCue } from "../sound";

const cues = ["move", "scan", "primary", "secondary"] as const;
const labels = [
  "Maneuver confirmed",
  "Radar scan confirmed",
  "Primary fire confirmed",
  "Secondary fire confirmed",
];

type Effect = {
  key: string;
  kind: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  originX?: number;
  originY?: number;
};

/** Only public, newly confirmed events drive the battlefield feedback. */
export function BattleEffect({
  game,
  play,
}: {
  game: GameController;
  play?: PlayCue;
}) {
  const logs = game.logs.data;
  const event = logs?.[0];
  const key = event ? `${event.transactionHash}:${event.logIndex}` : "";
  const seenTurn = useRef<number | undefined>(undefined);
  const clearCue = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [effect, setEffect] = useState<Effect>();
  const reduced = useReducedMotion();
  const target = game.match.data?.aircraft[1 - Number(event?.args.pilot ?? 0)];

  useEffect(() => {
    if (!logs) return;
    const turn = Number(event?.args.turn ?? 0);
    if (seenTurn.current === undefined) {
      seenTurn.current = turn;
      return;
    }
    if (turn <= seenTurn.current || !event || !target) return;
    seenTurn.current = turn;
    const kind = Number(event.args.kind);
    const cue = cues[kind];
    if (!cue) return;
    const origin = logs
      .slice(1)
      .find((log) => log.args.pilot === event.args.pilot);
    const { x, y } = event.args;
    play?.(cue);
    clearTimeout(clearCue.current);
    setEffect({
      key,
      kind,
      x: Number(x) + 0.5,
      y: Number(y) + 0.5,
      targetX: target.x + 0.5,
      targetY: target.y + 0.5,
      originX: origin ? Number(origin.args.x) + 0.5 : undefined,
      originY: origin ? Number(origin.args.y) + 0.5 : undefined,
    });
    clearCue.current = setTimeout(() => setEffect(undefined), 1700);
  }, [key, event, logs, target, play]);

  useEffect(() => () => clearTimeout(clearCue.current), []);

  if (!effect) return null;
  const { kind, x, y, targetX, targetY, originX, originY } = effect;
  const color = kind === 3 ? "#ffc28a" : "#ffedb1";
  return (
    <div className="battle-cue" aria-hidden="true" key={effect.key}>
      <span className="battle-cue-label">{labels[kind]}</span>
      {!reduced && (
        <svg className="battle-effect" viewBox="0 0 12 12">
          {kind === 0 ? (
            <>
              {originX !== undefined && originY !== undefined && (
                <motion.line
                  x1={originX}
                  y1={originY}
                  x2={x}
                  y2={y}
                  stroke="#65e5dc"
                  strokeWidth=".052"
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 1 }}
                  animate={{ pathLength: 1, opacity: 0 }}
                  transition={{ duration: 0.7 }}
                />
              )}
              <motion.circle
                cx={x}
                cy={y}
                stroke="#65e5dc"
                strokeWidth=".038"
                fill="none"
                initial={{ r: 0.12, opacity: 1 }}
                animate={{ r: 0.8, opacity: 0 }}
                transition={{ duration: 0.7 }}
              />
            </>
          ) : kind === 1 ? (
            [0, 0.16].map((delay) => (
              <motion.circle
                key={delay}
                cx={x}
                cy={y}
                stroke="#65e5dc"
                strokeWidth=".043"
                fill="none"
                initial={{ r: 0.15, opacity: 0.85 }}
                animate={{ r: 9, opacity: 0 }}
                transition={{ delay, duration: 1.24, ease: "easeOut" }}
              />
            ))
          ) : (
            <>
              <motion.line
                x1={x}
                y1={y}
                x2={targetX}
                y2={targetY}
                stroke={color}
                strokeWidth=".055"
                strokeLinecap="round"
                initial={{ pathLength: 0, opacity: 0.85 }}
                animate={{ pathLength: 1, opacity: [0.85, 0.85, 0] }}
                transition={{ duration: 0.75, ease: "easeOut" }}
              />
              <motion.circle
                fill={color}
                r={kind === 3 ? 0.092 : 0.071}
                initial={{ cx: x, cy: y, opacity: 1 }}
                animate={{ cx: targetX, cy: targetY, opacity: [1, 1, 0] }}
                transition={{ duration: 0.52, ease: "easeIn" }}
              />
            </>
          )}
        </svg>
      )}
    </div>
  );
}
