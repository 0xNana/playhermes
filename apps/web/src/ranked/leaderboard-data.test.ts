import { expect, it } from "vitest";
import { duelStandings } from "./leaderboard-data";

const host = "0x3333333333333333333333333333333333333333";
const guest = "0x4444444444444444444444444444444444444444";
const pending = "0x5555555555555555555555555555555555555555";

it("combines distinct duel deployments and ranks verified outcomes while keeping pending pilots visible", () => {
  const hostFlight = { challengeId: 1n, weekId: 0n, pilot: host } as const;
  const guestFlight = { ...hostFlight, pilot: guest } as const;
  const rows = duelStandings([
    {
      flights: [hostFlight, hostFlight, guestFlight],
      duels: [{ challengeId: 1n, host, guest, outcome: 1 }],
    },
    {
      flights: [
        hostFlight,
        guestFlight,
        { ...hostFlight, challengeId: 2n, pilot: pending },
      ],
      duels: [{ challengeId: 1n, host: guest, guest: host, outcome: 0 }],
    },
  ]);
  expect(rows).toEqual([
    { address: host, wins: 1, losses: 0, draws: 1, flights: 2 },
    { address: guest, wins: 0, losses: 1, draws: 1, flights: 2 },
    { address: pending, wins: 0, losses: 0, draws: 0, flights: 1 },
  ]);
});
