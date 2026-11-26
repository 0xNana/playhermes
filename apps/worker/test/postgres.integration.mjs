import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import {
  FLIGHT_ACTIVITY_PAGE_SIZE,
  rankedTypedData,
} from "@hermes/shared/ranked";
import {
  createMission,
  INPUT,
  PRACTICE_SEED,
  stepMission,
} from "@hermes/simulation";
import { keccak256, stringToHex, zeroHash } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createRankedServer } from "../src/server.ts";
import { processNext } from "../src/jobs.ts";
import { Store } from "../src/store.ts";

function pilot() {
  return privateKeyToAccount(generatePrivateKey());
}

function replay() {
  const frames = [];
  let mission = createMission(PRACTICE_SEED);
  while (mission.outcome === "flying") {
    const frame =
      INPUT.fire |
      (Math.floor(mission.tick / 125) % 2 ? INPUT.right : INPUT.left);
    frames.push(frame);
    mission = stepMission(mission, frame);
  }
  return Buffer.from(frames).toString("hex");
}

test("pages flight activity past the recovery limit in stable pilot and competition order", async () => {
  const url = process.env.RANKED_TEST_DATABASE_URL;
  assert.ok(
    url,
    "Configure a disposable PostgreSQL database for this integration test",
  );
  const store = new Store(url, `activity-${randomUUID()}`);
  const owner = pilot().address.toLowerCase();
  const other = pilot().address.toLowerCase();
  try {
    await store.initialize();
    await store.pool.query(
      `INSERT INTO hermes_ranked_jobs
        (namespace, id, pilot, kind, challenge_id, run_id, deadline, payload_digest, created_at)
       SELECT $1, 'score:' || num, CASE WHEN num=102 THEN $3 ELSE $2 END,
         'score', CASE WHEN num=101 THEN '2' ELSE '1' END, num::text, 0, '', now()
       FROM generate_series(41, 102) AS num`,
      [store.namespace, owner, other],
    );
    const scope = { challengeId: "1" };
    const recovered = await store.jobs(owner, scope);
    assert.equal(recovered.length, 50);
    const first = await store.activity(owner, scope, null);
    assert.equal(first.jobs.length, FLIGHT_ACTIVITY_PAGE_SIZE);
    assert.deepEqual(first.jobs, recovered.slice(0, FLIGHT_ACTIVITY_PAGE_SIZE));

    // A new activity on the first page must not move the saved cursor.
    await store.pool.query(
      `INSERT INTO hermes_ranked_jobs
        (namespace, id, pilot, kind, challenge_id, run_id, deadline, payload_digest, created_at)
       VALUES ($1, 'score:103', $2, 'score', '1', '103', 0, '', now() + interval '1 second')`,
      [store.namespace, owner],
    );
    const seen = [...first.jobs];
    let cursor = first.nextCursor;
    while (cursor) {
      const page = await store.activity(owner, scope, cursor);
      seen.push(...page.jobs);
      cursor = page.nextCursor;
    }
    assert.equal(seen.length, 60);
    assert.equal(new Set(seen.map((row) => row.id)).size, 60);
    assert.ok(
      seen.every((row) => row.challengeId === "1" && Number(row.runId) <= 100),
    );
    assert.deepEqual(
      (await store.activity(owner, scope, "score:102")).jobs,
      [],
    );
    assert.deepEqual(
      (await store.activity(owner, scope, "score:101")).jobs,
      [],
    );
  } finally {
    await store.pool.query(
      "DELETE FROM hermes_ranked_jobs WHERE namespace=$1",
      [store.namespace],
    );
    await store.pool.end();
  }
});

test("rolling back a claimed queue transaction releases its lock on the pooled backend", async () => {
  const url = process.env.RANKED_TEST_DATABASE_URL;
  assert.ok(
    url,
    "Configure a disposable PostgreSQL database for this integration test",
  );
  const namespace = "recovery-" + randomUUID();
  const store = new Store(url, namespace);
  const otherWorker = new Store(url, namespace);
  try {
    await store.withWorker(async (client) => {
      const denied = await otherWorker.withWorker(async () => "claimed");
      assert.equal(denied, undefined);

      // A pooler may keep this backend alive after dropping its client transaction.
      await client.query("ROLLBACK");
      const recovered = await otherWorker.withWorker(async () => "claimed");
      assert.equal(recovered, "claimed");
    });
  } finally {
    await Promise.all([store.pool.end(), otherWorker.pool.end()]);
  }
});

test("ranked deployments sharing signers serialize their signed outboxes", async () => {
  const url = process.env.RANKED_TEST_DATABASE_URL;
  assert.ok(
    url,
    "Configure a disposable PostgreSQL database for this integration test",
  );
  const namespaces = [`primary-${randomUUID()}`, `stakes-${randomUUID()}`];
  const first = new Store(url, namespaces[0], namespaces);
  const second = new Store(url, namespaces[1], namespaces);
  const origin = "http://127.0.0.1:5173";
  const primaryContract = pilot().address;
  const stakedContract = pilot().address;
  const chainFor = (contract) => ({
    config: { contract },
    async head() {
      return { latest: { time: Math.floor(Date.now() / 1_000) } };
    },
  });
  const server = createRankedServer({
    origin,
    store: first,
    chain: chainFor(primaryContract),
    staked: { origin, store: second, chain: chainFor(stakedContract) },
  });
  try {
    await first.initialize();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const [path, expected, cookie] of [
      ["ranked", primaryContract, "hermes-ranked-bootstrap"],
      ["staked-ranked", stakedContract, "hermes-staked-ranked-bootstrap"],
    ]) {
      const status = await (await fetch(`${base}/api/${path}/status`)).json();
      assert.equal(status.config.contract, expected);
      const session = await fetch(`${base}/api/${path}/session/prepare`, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({ pilot: pilot().address }),
      });
      assert.equal(session.status, 200);
      assert.ok(session.headers.getSetCookie()[0].startsWith(cookie + "="));
    }
    const identity = pilot().address.toLowerCase();
    const deadline = Math.floor(Date.now() / 1_000) + 60;
    for (const store of [first, second]) {
      await store.enqueue({
        id: "score:1",
        pilot: identity,
        kind: "score",
        challengeId: "1",
        runId: "1",
        deadline,
        payload: { frames: "00" },
        digest: "fixture",
      });
    }
    await first.withWorker(async (client) => {
      const job = await first.next(client);
      assert.equal(job.id, "score:1");
      await first.saveTransaction(client, job, {
        raw: "0x1234",
        hash: keccak256("0x1234"),
        nonce: 0,
      });
      assert.equal(await second.withWorker(async () => true), undefined);
    });
    await second.withWorker(async (client) =>
      assert.equal(await second.next(client), undefined),
    );
    await first.withWorker(async (client) => {
      const job = await first.job("score:1");
      await first.finish(client, job, "confirmed", null);
    });
    await second.withWorker(async (client) =>
      assert.equal((await second.next(client)).id, "score:1"),
    );
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await first.pool.query(
      "DELETE FROM hermes_ranked_bootstrap WHERE namespace=ANY($1::text[])",
      [namespaces],
    );
    await first.pool.query(
      "DELETE FROM hermes_ranked_jobs WHERE namespace=ANY($1::text[])",
      [namespaces],
    );
    await Promise.all([first.pool.end(), second.pool.end()]);
  }
});

test("browser bootstrap, durable outbox restart, and submission through run deadline", async () => {
  const origin = "http://127.0.0.1:5173";
  const url = process.env.RANKED_TEST_DATABASE_URL;
  assert.ok(
    url,
    "Configure a disposable PostgreSQL database for this integration test",
  );
  const namespace = "test-" + randomUUID();
  const author = pilot();
  const guest = pilot();
  const ruleset = keccak256(stringToHex("hermes/strait-run/v1"));
  const now = Math.floor(Date.now() / 1000);
  let blockTime = now;
  let startObserved = false;
  let startConfirmed = false;
  const scoresConfirmed = new Set();
  const scoresObserved = new Set();
  const scoreTransactions = new Map();
  let broadcasts = 0;
  let weeklyRegistered = false;
  let weeklySigned = false;
  let duelFunded = false;
  let attempts = 0;
  let scoreInput;
  let store;
  const run = {
    pilot: author.address,
    challengeId: 1n,
    weekId: 0n,
    seed: PRACTICE_SEED,
    deadline: BigInt(now + 850),
    ruleset,
    scoreHandle: zeroHash,
  };
  const chain = {
    config: {
      contract: pilot().address,
      relayer: pilot().address,
      chainId: 11155111,
      ruleset,
      confirmations: 2,
    },
    async head() {
      return {
        latest: { number: 20n, time: blockTime },
        finalized: { number: 19n, time: blockTime - 1 },
      };
    },
    async duelFundingReady(duelId, blockNumber) {
      assert.equal(duelId, 1n);
      assert.equal(blockNumber, 19n);
      return duelFunded;
    },
    async getChallenge() {
      return {
        creator: author.address,
        invited: guest.address,
        entryDeadline: BigInt(now + 1800),
      };
    },
    async getRun() {
      return run;
    },
    async getWeek() {
      return { status: 1, participants: 8, entryDeadline: BigInt(now + 1800) };
    },
    async weeklyRegistered() {
      return weeklyRegistered;
    },
    async sessionAttempts() {
      return attempts;
    },
    async completed(job, blockNumber) {
      if (job.week_id) return undefined;
      const committed =
        job.kind === "start"
          ? startConfirmed || (startObserved && blockNumber === 20n)
          : scoresConfirmed.has(job.run_id) ||
            (blockNumber === 20n && scoresObserved.has(job.run_id));
      return committed
        ? {
            id: job.run_id ?? "1",
            seed: run.seed,
            deadline: Number(run.deadline),
          }
        : undefined;
    },
    async signStart(job) {
      if (job.week_id) {
        weeklySigned = true;
        return { raw: "0x9876", hash: keccak256("0x9876"), nonce: 1 };
      }
      return { raw: "0x1234", hash: keccak256("0x1234"), nonce: 0 };
    },
    async signScore(runId, submittedScore) {
      scoreInput = { runId, submittedScore };
      const raw = keccak256(stringToHex(`score:${runId}`));
      scoreTransactions.set(raw, runId);
      return { raw, hash: keccak256(raw), nonce: 0 };
    },
    async broadcast(kind, raw) {
      const job =
        kind === "start"
          ? await store.job(raw === "0x9876" ? weeklyStartId : startId)
          : await store.job(`score:${scoreTransactions.get(raw)}`);
      assert.equal(job.signed_transaction, raw);
      broadcasts++;
      if (broadcasts === 1)
        throw new Error("Injected failure after persistence");
      if (kind === "start") startObserved = true;
    },
    async receipt() {
      return null;
    },
    async nonce() {
      return 0;
    },
  };
  let server;
  async function connect() {
    store = new Store(url, namespace);
    await store.initialize();
    server = createRankedServer({ origin, store, chain });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
  }
  async function disconnect() {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await store.pool.end();
  }
  const requestId = keccak256(stringToHex(namespace));
  const startId = `start:${author.address.toLowerCase()}:${requestId}`;
  const weeklyRequest = keccak256(stringToHex("weekly " + namespace));
  const weeklyStartId = `start:${author.address.toLowerCase()}:${weeklyRequest}`;
  async function request(path, body, cookie, overrideOrigin = origin) {
    return fetch(
      `http://127.0.0.1:${server.address().port}/api/ranked${path}`,
      {
        method: body ? "POST" : "GET",
        headers: {
          Origin: overrideOrigin,
          ...(cookie ? { Cookie: cookie } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      },
    );
  }
  async function reschedule() {
    await store.pool.query(
      "UPDATE hermes_ranked_jobs SET next_attempt_at=0 WHERE namespace=$1",
      [namespace],
    );
  }

  await connect();
  try {
    const health = await fetch(
      `http://127.0.0.1:${server.address().port}/healthz`,
    );
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: "ok" });
    assert.equal(
      (
        await request(
          "/session/prepare",
          { pilot: author.address },
          null,
          "https://other.invalid",
        )
      ).status,
      403,
    );
    const prepared = await request("/session/prepare", {
      pilot: author.address,
    });
    assert.equal(prepared.status, 200);
    const bootstrap = prepared.headers.getSetCookie()[0].split(";")[0];
    const permit = await prepared.json();
    const signature = await author.signTypedData(
      rankedTypedData(chain.config.chainId, chain.config.contract, permit),
    );
    assert.equal((await request("/session", { signature })).status, 401);
    const signing = await request("/session", { signature }, bootstrap);
    assert.equal(signing.status, 200);
    const session = signing.headers.getSetCookie()[1].split(";")[0];
    assert.equal(
      (await request("/session", { signature }, bootstrap)).status,
      401,
    );

    blockTime = now + 550;
    const start = { pilot: author.address, challengeId: "1", requestId };
    assert.equal(
      (await request("/starts", { ...start, pilot: guest.address }, session))
        .status,
      403,
    );
    const unfunded = await request("/starts", start, session);
    assert.equal(unfunded.status, 409);
    assert.equal((await unfunded.json()).error.code, "DUEL_FUNDING_PENDING");
    assert.ok(!(await store.job(startId)));
    duelFunded = true;
    const [first, duplicate] = await Promise.all([
      request("/starts", start, session),
      request("/starts", start, session),
    ]);
    assert.equal((await first.json()).id, (await duplicate.json()).id);
    assert.equal((await request("/activity?challengeId=1")).status, 401);
    const activity = await request(
      "/activity?challengeId=1",
      undefined,
      session,
    );
    assert.equal(activity.status, 200);
    assert.deepEqual(
      (await activity.json()).jobs.map((job) => job.id),
      [startId],
    );
    assert.equal(
      (await request("/activity?after=invalid", undefined, session)).status,
      400,
    );
    assert.equal(
      (await request("/starts", { ...start, challengeId: "2" }, session))
        .status,
      409,
    );

    await processNext(store, chain);
    const saved = await store.job(startId);
    assert.equal(saved.status, "retrying");
    assert.equal(saved.signed_transaction, "0x1234");

    await disconnect();
    await connect();
    const recovered = await (
      await request("/status", undefined, session)
    ).json();
    assert.equal(recovered.jobs[0].status, "retrying");
    await reschedule();
    await processNext(store, chain);
    assert.equal(broadcasts, 2);
    await reschedule();
    await processNext(store, chain);
    assert.notEqual((await store.job(startId)).status, "confirmed");
    startConfirmed = true;
    await reschedule();
    await processNext(store, chain);
    assert.equal((await store.job(startId)).status, "confirmed");
    assert.equal((await store.job(startId)).signed_transaction, null);

    blockTime = permit.expiresAt + 10;
    assert.equal(
      (
        await request(
          "/starts",
          { ...start, requestId: keccak256("0x99") },
          session,
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await request(
          "/runs/1/score",
          { pilot: author.address, frames: "00" },
          session,
        )
      ).status,
      422,
    );
    const frames = replay();
    assert.equal(
      (
        await request(
          "/runs/1/score",
          { pilot: author.address, frames },
          session,
        )
      ).status,
      202,
    );
    assert.equal(
      (
        await request(
          "/runs/1/score",
          { pilot: author.address, frames },
          session,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          "/runs/1/score",
          { pilot: author.address, frames: "01" },
          session,
        )
      ).status,
      409,
    );
    await processNext(store, chain);
    assert.deepEqual(scoreInput, { runId: 1n, submittedScore: 9_612 });
    await reschedule();
    scoresConfirmed.add("1");
    await processNext(store, chain);
    const finished = await store.job("score:1");
    assert.equal(finished.status, "confirmed");
    assert.equal(finished.payload, null);
    assert.equal(finished.signed_transaction, null);

    // Later weekly activity should not hide a challenge's earlier jobs after reload.
    await store.pool.query(
      `INSERT INTO hermes_ranked_jobs
       (namespace,id,pilot,kind,status,challenge_id,week_id,deadline,payload_digest,created_at)
       SELECT $1, 'later:' || n, $2, 'score', 'confirmed', '0', '99', $3, '', now() + interval '1 second'
       FROM generate_series(1, 50) AS n`,
      [namespace, author.address.toLowerCase(), now + 850],
    );
    const recent = await (await request("/status", undefined, session)).json();
    assert.equal(recent.jobs.length, 50);
    assert.ok(recent.jobs.every((job) => job.weekId === "99"));
    const challengeStatus = await (
      await request("/status?challengeId=1", undefined, session)
    ).json();
    assert.deepEqual(
      challengeStatus.jobs.map((job) => [job.id, job.status]),
      [
        ["score:1", "confirmed"],
        [startId, "confirmed"],
      ],
    );
    const weeklyStatus = await (
      await request("/status?weekId=99", undefined, session)
    ).json();
    assert.equal(weeklyStatus.jobs.length, 50);
    assert.ok(weeklyStatus.jobs.every((job) => job.weekId === "99"));
    const signedOut = await (await request("/status?challengeId=1")).json();
    assert.deepEqual(signedOut.jobs, []);
    assert.equal(
      (await request("/status?challengeId=1&weekId=99", undefined, session))
        .status,
      400,
    );

    const scoreBody = { pilot: author.address, frames };
    blockTime = Number(run.deadline) - 1;
    for (const id of ["2", "3"]) {
      assert.equal(
        (await request(`/runs/${id}/score`, scoreBody, session)).status,
        202,
      );
    }
    const beforeCutoff = broadcasts;
    await processNext(store, chain);
    assert.equal(broadcasts, beforeCutoff + 1);
    scoresObserved.add("2");
    blockTime++;
    assert.equal(
      (await request("/runs/4/score", scoreBody, session)).status,
      409,
    );
    await reschedule();
    await processNext(store, chain);
    assert.equal((await store.job("score:2")).status, "pending");
    assert.equal(broadcasts, beforeCutoff + 1);
    scoresConfirmed.add("2");
    blockTime++;
    await reschedule();
    await processNext(store, chain);
    await processNext(store, chain);
    assert.equal((await store.job("score:2")).status, "confirmed");
    const expired = await store.job("score:3");
    assert.equal(expired.status, "expired");
    assert.equal(expired.payload, null);
    assert.equal(broadcasts, beforeCutoff + 1);

    const renewed = await request("/session/prepare", {
      pilot: author.address,
    });
    const nextBootstrap = renewed.headers.getSetCookie()[0].split(";")[0];
    const nextPermit = await renewed.json();
    const nextSignature = await author.signTypedData(
      rankedTypedData(chain.config.chainId, chain.config.contract, nextPermit),
    );
    const reauthorized = await request(
      "/session",
      { signature: nextSignature },
      nextBootstrap,
    );
    const nextSession = reauthorized.headers.getSetCookie()[1].split(";")[0];
    const weeklyStart = {
      pilot: author.address,
      weekId: "99",
      requestId: weeklyRequest,
    };
    assert.equal(
      (await request("/starts", weeklyStart, nextSession)).status,
      409,
    );
    weeklyRegistered = true;
    const weeklyJob = await request("/starts", weeklyStart, nextSession);
    assert.equal(weeklyJob.status, 202);
    assert.equal((await weeklyJob.json()).weekId, "99");
    assert.equal(
      (
        await request(
          "/starts",
          { ...weeklyStart, challengeId: "1" },
          nextSession,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await request(
          "/starts",
          { pilot: author.address, challengeId: "1", requestId: weeklyRequest },
          nextSession,
        )
      ).status,
      409,
    );
    await processNext(store, chain);
    assert.equal(weeklySigned, true);
    assert.equal((await store.job(weeklyStartId)).signed_transaction, "0x9876");
    attempts = nextPermit.maxAttempts;
    const exhausted = await request(
      "/starts",
      { ...weeklyStart, requestId: keccak256("0x9876") },
      nextSession,
    );
    assert.equal(exhausted.status, 409);
    assert.equal((await exhausted.json()).error.code, "ATTEMPTS_EXHAUSTED");
  } finally {
    if (server?.listening) await disconnect();
  }
});

test("serves the current weekly roster from confirmed jobs without RPC or a wallet session", async () => {
  const url = process.env.RANKED_TEST_DATABASE_URL;
  assert.ok(
    url,
    "Configure a disposable PostgreSQL database for this integration test",
  );
  const store = new Store(url, `weekly-roster-${randomUUID()}`);
  const other = new Store(url, `weekly-roster-${randomUUID()}`);
  const scored = pilot().address.toLowerCase();
  const entered = pilot().address.toLowerCase();
  const excluded = pilot().address.toLowerCase();
  const period = 7 * 86_400;
  const week = Math.floor(Date.now() / (period * 1000)) + 1;
  const server = createRankedServer({
    origin: "http://127.0.0.1:5173",
    store,
    chain: {
      async head() {
        assert.fail("The roster must not call Sepolia");
      },
    },
  });
  try {
    await store.initialize();
    await store.pool.query(
      `INSERT INTO hermes_ranked_jobs
        (namespace, id, pilot, kind, status, challenge_id, deadline, payload_digest, week_id)
       VALUES
        ($1, 'start:1', $3, 'start', 'confirmed', '0', 0, '', $6),
        ($1, 'score:1', $3, 'score', 'confirmed', '0', 0, '', $6),
        ($1, 'score:2', $3, 'score', 'confirmed', '0', 0, '', $6),
        ($1, 'start:2', $4, 'start', 'confirmed', '0', 0, '', $6),
        ($1, 'score:3', $4, 'score', 'retrying', '0', 0, '', $6),
        ($1, 'score:4', $5, 'score', 'confirmed', '0', 0, '', $7),
        ($2, 'score:5', $5, 'score', 'confirmed', '0', 0, '', $6)`,
      [
        store.namespace,
        other.namespace,
        scored,
        entered,
        excluded,
        String(week),
        String(week - 1),
      ],
    );
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const endpoint = `http://127.0.0.1:${server.address().port}/api/ranked/weekly-roster`;
    const response = await fetch(endpoint);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      weekId: String(week),
      entryDeadline: week * period,
      submissionDeadline: week * period + 300,
      entered: 2,
      scoredPilots: [scored],
    });
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await store.pool.query(
      "DELETE FROM hermes_ranked_jobs WHERE namespace = ANY($1)",
      [[store.namespace, other.namespace]],
    );
    await store.pool.query(
      "DELETE FROM hermes_ranked_limits WHERE namespace=$1",
      [store.namespace],
    );
    await Promise.all([store.pool.end(), other.pool.end()]);
  }
});
