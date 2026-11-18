import { randomInt } from "node:crypto";
import { BUDGET, STAT_CAP, distance, legalMove } from "@hermes/shared/rules";

const minimumPrimaryAmmo = 4;

export function chooseLoadout(classId) {
  const stats = [2, 1, 2, 5, minimumPrimaryAmmo, 2];
  const weights =
    classId === 1 ? [0, 1, 2, 2, 3, 4, 5, 5] : [0, 0, 1, 2, 3, 3, 4, 5];
  for (
    let points = stats.reduce((sum, value) => sum + value, 0);
    points < BUDGET;
    points++
  ) {
    const available = weights.filter((index) => stats[index] < STAT_CAP);
    stats[available[randomInt(available.length)]]++;
  }
  return stats;
}

export function conservativeIntel(turn) {
  // The bot is always pilot two. Even if each prior action used a primary
  // round, this many rounds remain. A lock always requires fresh private intel.
  const priorActions = Math.max(0, Math.floor((turn - 2) / 2));
  return {
    primary: Math.max(0, minimumPrimaryAmmo - priorActions),
    secondary: 0,
    scan: 0,
  };
}

export function chooseAction({ own, rival, turn, intel }) {
  const range = distance(own, rival);
  if (range <= 6 && intel.secondary > 0 && intel.scan > 0)
    return ["engage", [true]];
  // Spectre sometimes trades a primary shot for a stronger follow-up.
  const scanWindow = own.classId === 1 ? range >= 4 : range >= 5;
  if (range <= 6 && scanWindow && intel.secondary > 0 && turn % 4 === 0)
    return ["scan", []];
  if (range <= 4 && intel.primary > 0) return ["engage", [false]];

  const moves = [
    { ...own, x: own.x + 1, facing: 1 },
    { ...own, x: own.x - 1, facing: 3 },
    { ...own, y: own.y + 1, facing: 2 },
    { ...own, y: own.y - 1, facing: 0 },
    { ...own, altitude: own.altitude + 1 },
    { ...own, altitude: own.altitude - 1 },
  ].filter((position) => legalMove(own, position, rival));
  moves.sort((a, b) => distance(a, rival) - distance(b, rival));
  const destination = moves[0];
  if (range <= 8 && (!destination || distance(destination, rival) >= range))
    return ["scan", []];
  if (!destination) throw new Error("No legal maneuver");
  return [
    "move",
    [destination.x, destination.y, destination.altitude, destination.facing],
  ];
}
