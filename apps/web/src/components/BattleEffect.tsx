import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { GameController } from "../use-game";
type Effect = {
  key: string;
  kind: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
};
/** Animates only newly observed public actions, never guesses encrypted hit outcomes. */
export function BattleEffect({ game }: { game: GameController }) {
  const event = game.logs.data?.[0];
  const key = event ? `${event.transactionHash}:${event.logIndex}` : "";
  const seen = useRef<string | undefined>(undefined);
  const [effect, setEffect] = useState<Effect>();
  const reduced = useReducedMotion();
  const target = game.match.data?.aircraft[1 - Number(event?.args.pilot ?? 0)];
  useEffect(() => {
    if (!key) return;
    if (seen.current === undefined) {
      seen.current = key;
      return;
    }
    if (seen.current === key) return;
    seen.current = key;
    if (!event || !target || Number(event.args.kind) === 0) return;
    setEffect({
      key,
      kind: Number(event.args.kind),
      x: Number(event.args.x) + 0.5,
      y: Number(event.args.y) + 0.5,
      targetX: target.x + 0.5,
      targetY: target.y + 0.5,
    });
    const timer = setTimeout(() => setEffect(undefined), 1400);
    return () => clearTimeout(timer);
  }, [key, event, target]);
  if (!effect || reduced) return null;
  return (
    <svg
      className="battle-effect"
      viewBox="0 0 12 12"
      aria-hidden="true"
      key={effect.key}
    >
      {effect.kind === 1 ? (
        <motion.circle
          cx={effect.x}
          cy={effect.y}
          stroke="#65e5dc"
          strokeWidth=".035"
          fill="none"
          initial={{ r: 0, opacity: 1 }}
          animate={{ r: 9, opacity: 0 }}
          transition={{ duration: 1.3 }}
        />
      ) : (
        <motion.line
          x1={effect.x}
          y1={effect.y}
          x2={effect.targetX}
          y2={effect.targetY}
          stroke="#efbb6c"
          strokeWidth=".06"
          initial={{ pathLength: 0, opacity: 1 }}
          animate={{ pathLength: 1, opacity: 0 }}
          transition={{ duration: 1.2 }}
        />
      )}
    </svg>
  );
}
