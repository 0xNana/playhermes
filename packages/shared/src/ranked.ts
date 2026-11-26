export const RANKED_RULESET_NAME = "hermes/strait-run/v1";
export const RANKED_CHAIN_ID = 11155111;
export const RANKED_API_PATH = "/api/ranked";
export const STAKED_RANKED_API_PATH = "/api/staked-ranked";
export const FLIGHT_ACTIVITY_PAGE_SIZE = 8;
export const WEEKLY_CAPACITY = 8;
export const WEEKLY_STATUS = {
  unknown: 0,
  open: 1,
  grace: 2,
  ranking: 3,
  awaitingProof: 4,
  finalized: 5,
} as const;

export type Hex = `0x${string}`;

export function decodeRankedScore(value: unknown): number {
  if (typeof value !== "number" && typeof value !== "bigint")
    throw new Error("Incomplete private score response");
  const score = Number(value);
  if (!Number.isInteger(score) || score < 0 || score > 65535)
    throw new Error("Incomplete private score response");
  return score;
}

export const rankedSessionTypes = {
  RankedSession: [
    { name: "pilot", type: "address" },
    { name: "relayer", type: "address" },
    { name: "ruleset", type: "bytes32" },
    { name: "nonce", type: "bytes32" },
    { name: "expiresAt", type: "uint64" },
    { name: "maxAttempts", type: "uint8" },
  ],
} as const;

export type RankedPermit = {
  pilot: Hex;
  relayer: Hex;
  ruleset: Hex;
  nonce: Hex;
  expiresAt: number;
  maxAttempts: number;
};

export function rankedTypedData(
  chainId: number,
  contract: Hex,
  permit: RankedPermit,
) {
  return {
    domain: {
      name: "Hermes Ranked",
      version: "1",
      chainId,
      verifyingContract: contract,
    },
    types: rankedSessionTypes,
    primaryType: "RankedSession",
    message: { ...permit, expiresAt: BigInt(permit.expiresAt) },
  } as const;
}

export type RankedConfig = {
  chainId: number;
  confirmations: number;
  contract: Hex;
  relayer: Hex;
  ruleset: Hex;
};

export type RankedJob = {
  id: string;
  kind: "start" | "score";
  status: "pending" | "retrying" | "confirmed" | "failed" | "expired";
  challengeId: string;
  weekId: string | null;
  runId: string | null;
  seed: number | null;
  deadline: number;
  error: string | null;
};

export type RankedStatus = {
  config: RankedConfig;
  pilot: Hex | null;
  expiresAt: number | null;
  maxAttempts: number | null;
  jobs: RankedJob[];
};

export type RankedActivityPage = {
  pilot: Hex;
  jobs: RankedJob[];
  nextCursor: string | null;
};

export type RankedWeeklyRoster = {
  weekId: string;
  entryDeadline: number;
  submissionDeadline: number;
  entered: number;
  scoredPilots: Hex[];
};
