import { MAX_SCORE, MISSION_TICKS, replayMission } from "@hermes/simulation";

export function decodeScoreReplay(seed: number, frames: string): number {
  if (
    frames.length === 0 ||
    frames.length > MISSION_TICKS * 2 ||
    !/^(?:[a-f0-9]{2})+$/.test(frames)
  ) {
    throw new Error("Invalid replay format");
  }
  const score = replayMission(seed, Buffer.from(frames, "hex")).score;
  if (score < 0 || score > MAX_SCORE || score > 0xffff) {
    throw new Error("Score outside the ruleset range");
  }
  return score;
}

export function jobDisposition(
  finalizedTime: number,
  deadline: number,
  finalizedOutcome: boolean,
  observedOutcome: boolean,
  pendingTransaction: boolean,
) {
  if (finalizedOutcome) return "confirm";
  if (observedOutcome) return "wait";
  if (finalizedTime >= deadline) return "expire";
  return pendingTransaction ? "reconcile" : "sign";
}
