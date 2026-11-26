import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import {
  RANKED_API_PATH,
  STAKED_RANKED_API_PATH,
  WEEKLY_CAPACITY,
  WEEKLY_STATUS,
  rankedTypedData,
  type Hex,
  type RankedPermit,
  type RankedStatus,
  type RankedWeeklyRoster,
} from "@hermes/shared/ranked";
import { MISSION_TICKS } from "@hermes/simulation";
import {
  getAddress,
  isAddress,
  recoverTypedDataAddress,
  zeroAddress,
  zeroHash,
} from "viem";
import type { RankedChain } from "./chain.ts";
import {
  hash,
  publicJob,
  randomToken,
  type Authorization,
  type Store,
} from "./store.ts";
import { decodeScoreReplay } from "./verification.ts";

const BODY_LIMIT = MISSION_TICKS * 2 + 512;
const SESSION_LIFETIME = 10 * 60;
const MAX_ATTEMPTS = 3;
const WEEK_SECONDS = 7 * 86_400;
const WEEKLY_GRACE_SECONDS = 300;
const UINT256_MAX = (1n << 256n) - 1n;

class RequestError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function identify(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^[1-9][0-9]{0,77}$/.test(value) ||
    BigInt(value) > UINT256_MAX
  ) {
    throw new RequestError(
      400,
      "INVALID_ID",
      "Expected a positive on-chain ID.",
    );
  }
  return value;
}

function rankedCompetition(searchParams: URLSearchParams) {
  const challenge = searchParams.getAll("challengeId");
  const week = searchParams.getAll("weekId");
  if (challenge.length + week.length > 1)
    throw new RequestError(
      400,
      "INVALID_COMPETITION",
      "Choose one ranked competition.",
    );
  if (challenge.length) return { challengeId: identify(challenge[0]) };
  if (week.length) return { weekId: identify(week[0]) };
}

function requestId(value: unknown): Hex {
  if (
    typeof value !== "string" ||
    !/^0x[0-9a-fA-F]{64}$/.test(value) ||
    value === zeroHash
  ) {
    throw new RequestError(
      400,
      "INVALID_REQUEST_ID",
      "Expected a unique 32-byte request ID.",
    );
  }
  return value.toLowerCase() as Hex;
}

function requirePilot(value: unknown, active: Authorization) {
  const pilot = active.permit.pilot.toLowerCase() as Hex;
  if (typeof value !== "string" || value.toLowerCase() !== pilot) {
    throw new RequestError(
      403,
      "WRONG_PILOT",
      "The browser session belongs to a different pilot.",
    );
  }
  return pilot;
}

async function json(req: IncomingMessage) {
  if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] ?? "")) {
    throw new RequestError(415, "CONTENT_TYPE", "Send a JSON body.");
  }
  if (Number(req.headers["content-length"]) > BODY_LIMIT) {
    throw new RequestError(413, "BODY_LIMIT", "The request is too large.");
  }
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > BODY_LIMIT)
      throw new RequestError(413, "BODY_LIMIT", "The request is too large.");
    chunks.push(chunk);
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (typeof value !== "object" || !value || Array.isArray(value))
      throw new Error();
    return value as Record<string, unknown>;
  } catch {
    throw new RequestError(
      400,
      "INVALID_BODY",
      "Expected a valid JSON object.",
    );
  }
}

function respond(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(value));
}

function readCookie(req: IncomingMessage, name: string) {
  const cookie = req.headers.cookie
    ?.split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(name + "="));
  const value = cookie?.slice(name.length + 1);
  return value && /^[0-9a-f]{64}$/.test(value) ? value : undefined;
}

type RankedEndpoint = {
  origin: string;
  store: Store;
  chain: RankedChain;
};

export function createRankedServer(
  options: RankedEndpoint & { staked?: RankedEndpoint },
) {
  const primary = rankedHandler(options, RANKED_API_PATH);
  const staked =
    options.staked && rankedHandler(options.staked, STAKED_RANKED_API_PATH);
  return createServer(
    { requestTimeout: 15_000, headersTimeout: 10_000 },
    (req, res) => {
      const handler =
        staked && req.url?.startsWith(STAKED_RANKED_API_PATH + "/")
          ? staked
          : primary;
      handler(req, res);
    },
  );
}

function rankedHandler(options: RankedEndpoint, apiPath: string) {
  const { origin, store, chain } = options;
  const secure = new URL(origin).protocol === "https:";
  const cookiePrefix = `${secure ? "__Host-" : ""}${apiPath === STAKED_RANKED_API_PATH ? "hermes-staked-ranked" : "hermes-ranked"}`;
  const bootstrapName = `${cookiePrefix}-bootstrap`;
  const sessionName = `${cookiePrefix}-session`;
  const cookie = (name: string, value: string, age: number) =>
    `${name}=${value}; Max-Age=${age}; Path=/; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const { pathname: path, searchParams } = new URL(req.url ?? "/", origin);
    const method = req.method;
    if (method === "GET" && path === "/healthz") {
      await store.pool.query("SELECT 1");
      respond(res, 200, { status: "ok" });
      return;
    }
    if (
      (method !== "POST" && method !== "GET") ||
      !path.startsWith(apiPath + "/")
    ) {
      throw new RequestError(404, "NOT_FOUND", "Ranked endpoint not found.");
    }
    if (
      (method === "POST" && req.headers.origin !== origin) ||
      (req.headers.origin && req.headers.origin !== origin)
    ) {
      throw new RequestError(
        403,
        "WRONG_ORIGIN",
        "Ranked requests must come from the game.",
      );
    }

    const token = readCookie(req, sessionName);
    const active = token ? await store.session(token) : undefined;
    const rateKey =
      active?.permit.pilot.toLowerCase() ??
      req.socket.remoteAddress ??
      "anonymous";
    if (
      !(await store.limit(`${method}:${rateKey}`, method === "GET" ? 90 : 30))
    ) {
      throw new RequestError(
        429,
        "RATE_LIMIT",
        "Wait a moment before retrying.",
      );
    }

    if (path === apiPath + "/status" && method === "GET") {
      const competition = rankedCompetition(searchParams);
      const pilot = active?.permit.pilot ?? null;
      const status: RankedStatus = {
        config: chain.config,
        pilot,
        expiresAt: active?.permit.expiresAt ?? null,
        maxAttempts: active?.permit.maxAttempts ?? null,
        jobs: pilot ? await store.jobs(pilot, competition) : [],
      };
      respond(res, 200, status);
      return;
    }
    if (
      apiPath === RANKED_API_PATH &&
      path === apiPath + "/weekly-roster" &&
      method === "GET"
    ) {
      // The ranked contract uses seven-day Unix periods. Use the same boundaries
      // for the current roster without contacting an RPC node on this request.
      const week = Math.floor(Date.now() / (WEEK_SECONDS * 1000)) + 1;
      const weekId = String(week);
      const entryDeadline = week * WEEK_SECONDS;
      const roster: RankedWeeklyRoster = {
        weekId,
        entryDeadline,
        submissionDeadline: entryDeadline + WEEKLY_GRACE_SECONDS,
        ...(await store.weeklyRoster(weekId)),
      };
      respond(res, 200, roster);
      return;
    }
    if (path === apiPath + "/session/prepare" && method === "POST") {
      const body = await json(req);
      if (
        typeof body.pilot !== "string" ||
        !isAddress(body.pilot, { strict: false }) ||
        body.pilot === zeroAddress
      ) {
        throw new RequestError(
          400,
          "INVALID_PILOT",
          "Connect an Ethereum wallet.",
        );
      }
      const { latest } = await chain.head();
      const permit: RankedPermit = {
        pilot: getAddress(body.pilot),
        relayer: chain.config.relayer,
        ruleset: chain.config.ruleset,
        nonce: `0x${randomToken()}`,
        expiresAt: latest.time + SESSION_LIFETIME,
        maxAttempts: MAX_ATTEMPTS,
      };
      const bootstrap = randomToken();
      await store.prepare(bootstrap, permit);
      res.setHeader("Set-Cookie", cookie(bootstrapName, bootstrap, 300));
      respond(res, 200, permit);
      return;
    }
    if (path === apiPath + "/session" && method === "POST") {
      const { signature } = await json(req);
      const bootstrap = readCookie(req, bootstrapName);
      const permit = bootstrap ? await store.prepared(bootstrap) : undefined;
      if (
        !bootstrap ||
        !permit ||
        typeof signature !== "string" ||
        !/^0x[0-9a-fA-F]{130}$/.test(signature)
      ) {
        throw new RequestError(
          401,
          "INVALID_SESSION",
          "Prepare a fresh session in this browser.",
        );
      }
      const typed = rankedTypedData(
        chain.config.chainId,
        chain.config.contract,
        permit,
      );
      const signer = await recoverTypedDataAddress({
        ...typed,
        signature: signature as Hex,
      }).catch(() => null);
      if (signer?.toLowerCase() !== permit.pilot.toLowerCase()) {
        throw new RequestError(
          401,
          "INVALID_SIGNATURE",
          "Sign the authorization with the connected pilot wallet.",
        );
      }
      const { latest } = await chain.head();
      const session = randomToken();
      if (
        latest.time >= permit.expiresAt ||
        !(await store.consumeBootstrap(bootstrap, session, {
          permit,
          signature: signature as Hex,
        }))
      ) {
        throw new RequestError(
          401,
          "INVALID_SESSION",
          "Prepare a fresh session in this browser.",
        );
      }
      res.setHeader("Set-Cookie", [
        cookie(bootstrapName, "", 0),
        cookie(sessionName, session, 86_400),
      ]);
      respond(res, 200, { pilot: permit.pilot });
      return;
    }
    if (!active)
      throw new RequestError(
        401,
        "SIGN_IN_REQUIRED",
        "Authorize your pilot to access ranked jobs.",
      );
    if (path === apiPath + "/activity" && method === "GET") {
      const values = searchParams.getAll("after");
      const after = values[0] ?? null;
      if (
        values.length > 1 ||
        (after !== null &&
          !/^(?:score:[1-9][0-9]{0,77}|start:0x[0-9a-f]{40}:0x[0-9a-f]{64})$/.test(
            after,
          ))
      ) {
        throw new RequestError(
          400,
          "INVALID_CURSOR",
          "Invalid flight activity page.",
        );
      }
      respond(
        res,
        200,
        await store.activity(
          active.permit.pilot,
          rankedCompetition(searchParams),
          after,
        ),
      );
      return;
    }
    if (path === apiPath + "/starts" && method === "POST") {
      await queueStart(req, res, active);
      return;
    }
    const score = /^\/runs\/([1-9][0-9]{0,77})\/score$/.exec(
      path.slice(apiPath.length),
    );
    if (score && method === "POST") {
      await queueScore(req, res, active, identify(score[1]));
      return;
    }
    throw new RequestError(404, "NOT_FOUND", "Ranked endpoint not found.");
  }

  async function queueStart(
    req: IncomingMessage,
    res: ServerResponse,
    active: Authorization,
  ) {
    const body = await json(req);
    if (body.weekId !== undefined && body.challengeId !== undefined) {
      throw new RequestError(
        400,
        "INVALID_COMPETITION",
        "Choose one ranked competition.",
      );
    }
    const weekId = body.weekId === undefined ? null : identify(body.weekId);
    const challengeId = weekId ? "0" : identify(body.challengeId);
    const request = requestId(body.requestId);
    const pilot = requirePilot(body.pilot, active);
    const id = `start:${pilot}:${request}`;
    const existing = await store.job(id);
    if (existing) {
      if (existing.challenge_id !== challengeId || existing.week_id !== weekId)
        throw new RequestError(
          409,
          "REQUEST_CONFLICT",
          "That request belongs to another competition.",
        );
      respond(res, 200, publicJob(existing));
      return;
    }
    const { latest, finalized } = await chain.head();
    if (latest.time >= active.permit.expiresAt) {
      throw new RequestError(
        409,
        "SESSION_EXPIRED",
        "Authorize a new ranked session before starting another run.",
      );
    }
    if (
      (await chain.sessionAttempts(
        pilot,
        active.permit.nonce,
        latest.number,
      )) >= active.permit.maxAttempts
    ) {
      throw new RequestError(
        409,
        "ATTEMPTS_EXHAUSTED",
        "This session has no attempts left. Authorize a new ranked session.",
      );
    }
    let entryDeadline: bigint;
    if (weekId) {
      const week = BigInt(weekId);
      const board = await chain.getWeek(week, finalized.number);
      if (board.status !== WEEKLY_STATUS.open) {
        throw new RequestError(
          409,
          "ENTRIES_CLOSED",
          "Weekly entries are closed.",
        );
      }
      if (
        board.participants >= WEEKLY_CAPACITY &&
        !(await chain.weeklyRegistered(week, pilot, finalized.number))
      ) {
        throw new RequestError(
          409,
          "WEEKLY_CAPACITY",
          "The weekly roster is full.",
        );
      }
      entryDeadline = board.entryDeadline;
    } else {
      const challenge = await chain.getChallenge(
        BigInt(challengeId),
        finalized.number,
      );
      if (
        pilot !== challenge.creator.toLowerCase() &&
        pilot !== challenge.invited.toLowerCase()
      ) {
        throw new RequestError(
          404,
          "CHALLENGE_UNAVAILABLE",
          "This wallet is not a pilot in the confirmed challenge.",
        );
      }
      if (
        !(await chain.duelFundingReady(BigInt(challengeId), finalized.number))
      ) {
        throw new RequestError(
          409,
          "DUEL_FUNDING_PENDING",
          "Both stakes must clear before takeoff.",
        );
      }
      entryDeadline = challenge.entryDeadline;
    }
    const deadline = Math.min(Number(entryDeadline), active.permit.expiresAt);
    if (latest.time >= deadline)
      throw new RequestError(
        409,
        "ENTRIES_CLOSED",
        "Ranked entries are closed.",
      );
    const row = await store.enqueue({
      id,
      pilot,
      kind: "start",
      challengeId,
      weekId: weekId ?? undefined,
      deadline,
      payload: { ...active, requestId: request },
      digest: hash(weekId ? `week:${weekId}` : `challenge:${challengeId}`),
    });
    if (row.challenge_id !== challengeId || row.week_id !== weekId) {
      throw new RequestError(
        409,
        "REQUEST_CONFLICT",
        "That request belongs to another competition.",
      );
    }
    respond(res, 202, publicJob(row));
  }

  async function queueScore(
    req: IncomingMessage,
    res: ServerResponse,
    active: Authorization,
    runId: string,
  ) {
    const { frames, pilot: requestedPilot } = await json(req);
    if (typeof frames !== "string" || frames.length > MISSION_TICKS * 2) {
      throw new RequestError(
        400,
        "INVALID_REPLAY",
        "Submit the recorded mission input bytes.",
      );
    }
    const id = `score:${runId}`;
    const pilot = requirePilot(requestedPilot, active);
    const digest = hash(frames);
    const existing = await store.job(id);
    if (existing) {
      if (existing.pilot !== pilot)
        throw new RequestError(
          404,
          "RUN_UNAVAILABLE",
          "This wallet has no confirmed run with that ID.",
        );
      if (existing.payload_digest !== digest)
        throw new RequestError(
          409,
          "REPLAY_CONFLICT",
          "This run already has a different replay.",
        );
      respond(res, 200, publicJob(existing));
      return;
    }
    const { latest, finalized } = await chain.head();
    const run = await chain.getRun(BigInt(runId), finalized.number);
    if (
      run.pilot === zeroAddress ||
      run.pilot.toLowerCase() !== pilot ||
      run.ruleset !== chain.config.ruleset
    ) {
      throw new RequestError(
        404,
        "RUN_UNAVAILABLE",
        "This wallet has no confirmed run with that ID.",
      );
    }
    if (run.scoreHandle !== zeroHash || latest.time >= Number(run.deadline)) {
      throw new RequestError(
        409,
        "RUN_CLOSED",
        "This run has already scored or expired.",
      );
    }
    try {
      decodeScoreReplay(run.seed, frames);
    } catch {
      throw new RequestError(
        422,
        "INVALID_REPLAY",
        "The mission replay is malformed or incomplete.",
      );
    }
    const row = await store.enqueue({
      id,
      pilot,
      kind: "score",
      challengeId: run.challengeId.toString(),
      weekId: run.weekId === 0n ? undefined : run.weekId.toString(),
      runId,
      deadline: Number(run.deadline),
      payload: { frames },
      digest,
    });
    if (row.pilot !== pilot)
      throw new RequestError(
        404,
        "RUN_UNAVAILABLE",
        "This wallet has no confirmed run with that ID.",
      );
    if (row.payload_digest !== digest)
      throw new RequestError(
        409,
        "REPLAY_CONFLICT",
        "This run already has a different replay.",
      );
    respond(res, 202, publicJob(row));
  }

  return (req: IncomingMessage, res: ServerResponse) => {
    void handle(req, res).catch((error: unknown) => {
      if (res.destroyed) return;
      if (error instanceof RequestError) {
        respond(res, error.status, {
          error: { code: error.code, message: error.message },
        });
      } else {
        respond(res, 503, {
          error: {
            code: "UNAVAILABLE",
            message: "Ranked service is temporarily unavailable.",
          },
        });
      }
    });
  };
}
