import { zeroHash, type Hex, type PublicClient } from "viem";
import { hermesRankedAbi } from "@hermes/shared/ranked-abi";

const batchSize = 32n;
const recentRuns = 64n;
const finalized = 3;

type Flight = {
  pilot: Hex;
  challengeId: bigint;
  weekId: bigint;
};
type Duel = {
  challengeId: bigint;
  host: Hex;
  guest: Hex;
  outcome: number;
};
type Deployment = {
  flights: Flight[];
  duels: Duel[];
};

async function confirmedBlock(rpc: PublicClient) {
  const latest = await rpc.getBlockNumber();
  return latest > 0n ? latest - 1n : latest;
}

async function readFlights(
  rpc: PublicClient,
  address: Hex,
  blockNumber: bigint,
  signal: AbortSignal,
) {
  const contract = { abi: hermesRankedAbi, address } as const;
  const runCount = await rpc.readContract({
    ...contract,
    functionName: "runCount",
    blockNumber,
  });
  const flights: Flight[] = [];
  const start = runCount > recentRuns ? runCount - recentRuns + 1n : 1n;
  for (let first = start; first <= runCount; first += batchSize) {
    signal.throwIfAborted();
    const remaining = runCount - first + 1n;
    const runs = await rpc.multicall({
      contracts: Array.from(
        { length: Number(remaining < batchSize ? remaining : batchSize) },
        (_, offset) => ({
          ...contract,
          functionName: "getRun" as const,
          args: [first + BigInt(offset)] as const,
        }),
      ),
      allowFailure: false,
      blockNumber,
    });
    for (const { pilot, challengeId, weekId, scoreHandle } of runs) {
      if (scoreHandle !== zeroHash)
        flights.push({ pilot, challengeId, weekId });
    }
  }
  signal.throwIfAborted();
  return flights;
}

async function readDuels(
  rpc: PublicClient,
  address: Hex,
  challengeIds: bigint[],
  blockNumber: bigint,
  signal: AbortSignal,
) {
  const contract = { abi: hermesRankedAbi, address } as const;
  const duels: Duel[] = [];
  for (let start = 0; start < challengeIds.length; start += Number(batchSize)) {
    signal.throwIfAborted();
    const ids = challengeIds.slice(start, start + Number(batchSize));
    const results = await rpc.multicall({
      contracts: ids.map((id) => ({
        ...contract,
        functionName: "getChallengeResult" as const,
        args: [id] as const,
      })),
      allowFailure: false,
      blockNumber,
    });
    const settled = results.flatMap(([result], index) =>
      result.status === finalized
        ? [{ id: ids[index], outcome: result.outcome }]
        : [],
    );
    if (!settled.length) continue;
    const participants = await rpc.multicall({
      contracts: settled.map(({ id }) => ({
        ...contract,
        functionName: "getChallenge" as const,
        args: [id] as const,
      })),
      allowFailure: false,
      blockNumber,
    });
    settled.forEach(({ id, outcome }, index) => {
      const { creator, invited } = participants[index];
      duels.push({ challengeId: id, host: creator, guest: invited, outcome });
    });
  }
  signal.throwIfAborted();
  return duels;
}

export async function readDuelStandings(
  rpc: PublicClient,
  addresses: Hex[],
  signal: AbortSignal,
) {
  const block = await confirmedBlock(rpc);
  const boards = await Promise.all(
    addresses.map(async (address) => {
      const flights = (await readFlights(rpc, address, block, signal)).filter(
        (flight) => flight.challengeId !== 0n,
      );
      const challenges = [
        ...new Set(flights.map((flight) => flight.challengeId)),
      ];
      return {
        flights,
        duels: await readDuels(rpc, address, challenges, block, signal),
      };
    }),
  );
  return duelStandings(boards);
}

export function duelStandings(boards: Deployment[]) {
  const pilots = new Map<
    string,
    {
      address: Hex;
      flights: number;
      wins: number;
      losses: number;
      draws: number;
    }
  >();
  function pilot(address: Hex) {
    const key = address.toLowerCase();
    const row = pilots.get(key) ?? {
      address,
      flights: 0,
      wins: 0,
      losses: 0,
      draws: 0,
    };
    pilots.set(key, row);
    return row;
  }
  for (const { flights, duels } of boards) {
    const scored = new Set<string>();
    for (const flight of flights) {
      const key = `${flight.challengeId}:${flight.pilot.toLowerCase()}`;
      if (scored.has(key)) continue;
      scored.add(key);
      pilot(flight.pilot).flights++;
    }
    for (const { challengeId, host, guest, outcome } of duels) {
      const hostRow = pilot(host);
      const guestRow = pilot(guest);
      if (!scored.has(`${challengeId}:${host.toLowerCase()}`))
        hostRow.flights++;
      if (!scored.has(`${challengeId}:${guest.toLowerCase()}`))
        guestRow.flights++;
      if (outcome === 0) {
        hostRow.draws++;
        guestRow.draws++;
      } else if (outcome === 1) {
        hostRow.wins++;
        guestRow.losses++;
      } else {
        guestRow.wins++;
        hostRow.losses++;
      }
    }
  }
  return [...pilots.values()].sort(
    (first, second) =>
      second.wins - first.wins ||
      second.draws - first.draws ||
      first.address.toLowerCase().localeCompare(second.address.toLowerCase()),
  );
}
