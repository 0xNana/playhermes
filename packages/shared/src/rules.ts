export const CHAIN_ID = 11155111;
export const GRID_SIZE = 12;
export const BUDGET = 24;
export const STAT_CAP = 8;
export const STAT_NAMES = [
  "Armor",
  "Stealth",
  "ECM",
  "Weapon power",
  "Primary ammo",
  "Secondary ammo",
] as const;
export const CLASSES = [
  {
    name: "Interceptor",
    code: "HM / F-01",
    role: "Close-range superiority",
    advantage: "+2 attack power",
    description:
      "Commit to the merge. Stronger weapons reward decisive positioning.",
  },
  {
    name: "Spectre",
    code: "HM / S-02",
    role: "Electronic warfare",
    advantage: "+2 scan signal",
    description:
      "Find the opening. Superior sensors turn uncertainty into a firing solution.",
  },
] as const;
export type Loadout = [number, number, number, number, number, number];
export const DEFAULT_LOADOUT: Loadout = [4, 4, 4, 4, 4, 4];
export type Position = {
  x: number;
  y: number;
  altitude: number;
  facing: number;
  classId: number;
};
export function distance(
  a: Pick<Position, "x" | "y" | "altitude">,
  b: Pick<Position, "x" | "y" | "altitude">,
) {
  return (
    Math.abs(a.x - b.x) +
    Math.abs(a.y - b.y) +
    Math.abs(a.altitude - b.altitude)
  );
}
export function legalMove(a: Position, b: Position, enemy?: Position) {
  return (
    Number.isInteger(b.x) &&
    Number.isInteger(b.y) &&
    Number.isInteger(b.altitude) &&
    Number.isInteger(b.facing) &&
    b.x >= 0 &&
    b.x < 12 &&
    b.y >= 0 &&
    b.y < 12 &&
    b.altitude >= 0 &&
    b.altitude <= 2 &&
    b.facing >= 0 &&
    b.facing <= 3 &&
    distance(a, b) === 1 &&
    (!enemy || distance(b, enemy) !== 0)
  );
}
export function validLoadout(values: readonly number[]) {
  return (
    values.length === 6 &&
    values.every((v) => Number.isInteger(v) && v >= 0 && v <= STAT_CAP) &&
    values.reduce((a, b) => a + b, 0) <= BUDGET
  );
}
export function coordinate(p: Pick<Position, "x" | "y">) {
  return `${String.fromCharCode(65 + p.x)}${String(p.y + 1).padStart(2, "0")}`;
}
export function parseMatchId(raw: string | null): bigint | undefined {
  if (!raw || !/^[1-9][0-9]{0,76}$/.test(raw)) return undefined;
  return BigInt(raw);
}
export function shortAddress(address?: string) {
  return address
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : "Awaiting pilot";
}
