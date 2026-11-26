import { createHash, randomBytes } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import {
  FLIGHT_ACTIVITY_PAGE_SIZE,
  type Hex,
  type RankedJob,
  type RankedPermit,
} from "@hermes/shared/ranked";

const nowSql = "extract(epoch from now())::bigint";
type Queryable = Pool | PoolClient;
type Competition = { challengeId: string } | { weekId: string };

export type Authorization = { permit: RankedPermit; signature: Hex };
export type StartPayload = Authorization & { requestId: Hex };
export type ScorePayload = { frames: string };
export type JobRow = {
  id: string;
  pilot: Hex;
  kind: RankedJob["kind"];
  status: RankedJob["status"];
  challenge_id: string;
  week_id: string | null;
  run_id: string | null;
  seed: string | null;
  deadline: string;
  result_deadline: string | null;
  payload: StartPayload | ScorePayload | null;
  payload_digest: string;
  signed_transaction: Hex | null;
  tx_hash: Hex | null;
  tx_nonce: number | null;
  error: string | null;
};

export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const randomToken = () => randomBytes(32).toString("hex");

export function publicJob(row: JobRow): RankedJob {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    challengeId: row.challenge_id,
    weekId: row.week_id,
    runId: row.run_id,
    seed: row.seed === null ? null : Number(row.seed),
    deadline: Number(row.result_deadline ?? row.deadline),
    error: row.error,
  };
}

export class Store {
  readonly pool: Pool;
  readonly namespace: string;
  private readonly signerNamespaces: readonly string[];

  constructor(
    url: string,
    namespace: string,
    signerNamespaces: readonly string[] = [namespace],
  ) {
    this.pool = new Pool({
      connectionString: url,
      max: 8,
      connectionTimeoutMillis: 5_000,
    });
    this.pool.on("error", () =>
      console.error("Ranked database connection interrupted"),
    );
    this.namespace = namespace;
    this.signerNamespaces = signerNamespaces;
  }

  async initialize(expectedSchema?: string) {
    if (expectedSchema) {
      const { rows } = await this.pool.query<{ schema: string | null }>(
        "SELECT current_schema() AS schema",
      );
      if (rows[0]?.schema !== expectedSchema)
        throw new Error("Ranked database schema does not match the deployment");
    }
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS hermes_ranked_bootstrap (
        namespace text NOT NULL, token text NOT NULL, permit jsonb NOT NULL, expires bigint NOT NULL,
        PRIMARY KEY (namespace, token)
      );
      CREATE TABLE IF NOT EXISTS hermes_ranked_sessions (
        namespace text NOT NULL, token text NOT NULL, permit_bundle jsonb NOT NULL, expires bigint NOT NULL,
        PRIMARY KEY (namespace, token)
      );
      CREATE TABLE IF NOT EXISTS hermes_ranked_jobs (
        namespace text NOT NULL, id text NOT NULL, pilot text NOT NULL, kind text NOT NULL,
        status text NOT NULL DEFAULT 'pending', challenge_id text NOT NULL, run_id text, seed bigint,
        deadline bigint NOT NULL, result_deadline bigint, payload jsonb, payload_digest text NOT NULL,
        signed_transaction text, tx_hash text, tx_nonce integer, error text,
        next_attempt_at bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (namespace, id)
      );
      ALTER TABLE hermes_ranked_jobs ADD COLUMN IF NOT EXISTS week_id text;
      CREATE INDEX IF NOT EXISTS hermes_ranked_jobs_pilot ON hermes_ranked_jobs (namespace, pilot, created_at DESC);
      CREATE INDEX IF NOT EXISTS hermes_ranked_jobs_queue ON hermes_ranked_jobs (namespace, status, next_attempt_at);
      CREATE TABLE IF NOT EXISTS hermes_ranked_limits (
        namespace text NOT NULL, key text NOT NULL, minute bigint NOT NULL, count integer NOT NULL,
        PRIMARY KEY (namespace, key, minute)
      );
    `);
  }

  async prepare(token: string, permit: RankedPermit) {
    await this.pool.query(
      "INSERT INTO hermes_ranked_bootstrap VALUES ($1, $2, $3, $4)",
      [
        this.namespace,
        hash(token),
        permit,
        Math.floor(Date.now() / 1000) + 300,
      ],
    );
  }

  async prepared(token: string) {
    const result = await this.pool.query<{ permit: RankedPermit }>(
      `SELECT permit FROM hermes_ranked_bootstrap WHERE namespace=$1 AND token=$2 AND expires>${nowSql}`,
      [this.namespace, hash(token)],
    );
    return result.rows[0]?.permit;
  }

  async consumeBootstrap(
    bootstrap: string,
    session: string,
    authorization: Authorization,
  ) {
    const { rowCount } = await this.pool.query(
      `WITH consumed AS (
         DELETE FROM hermes_ranked_bootstrap WHERE namespace=$1 AND token=$2 AND expires>${nowSql} RETURNING token
       )
       INSERT INTO hermes_ranked_sessions
       SELECT $1, $3, $4::jsonb, ${nowSql}+86400 FROM consumed`,
      [this.namespace, hash(bootstrap), hash(session), authorization],
    );
    return rowCount === 1;
  }

  async session(token: string) {
    const result = await this.pool.query<{ permit_bundle: Authorization }>(
      `SELECT permit_bundle FROM hermes_ranked_sessions WHERE namespace=$1 AND token=$2 AND expires>${nowSql}`,
      [this.namespace, hash(token)],
    );
    return result.rows[0]?.permit_bundle;
  }

  async limit(key: string, maximum: number) {
    const result = await this.pool.query<{ count: number }>(
      `INSERT INTO hermes_ranked_limits VALUES ($1, $2, ${nowSql}/60, 1)
       ON CONFLICT (namespace,key,minute) DO UPDATE SET count=hermes_ranked_limits.count+1 RETURNING count`,
      [this.namespace, hash(key)],
    );
    return result.rows[0].count <= maximum;
  }

  async enqueue(job: {
    id: string;
    pilot: Hex;
    kind: RankedJob["kind"];
    challengeId: string;
    weekId?: string;
    runId?: string;
    deadline: number;
    payload: StartPayload | ScorePayload;
    digest: string;
  }) {
    await this.pool.query(
      `INSERT INTO hermes_ranked_jobs
       (namespace,id,pilot,kind,challenge_id,run_id,deadline,payload,payload_digest,week_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (namespace,id) DO NOTHING`,
      [
        this.namespace,
        job.id,
        job.pilot.toLowerCase(),
        job.kind,
        job.challengeId,
        job.runId,
        job.deadline,
        job.payload,
        job.digest,
        job.weekId,
      ],
    );
    return this.job(job.id);
  }

  async job(id: string) {
    const result = await this.pool.query<JobRow>(
      "SELECT * FROM hermes_ranked_jobs WHERE namespace=$1 AND id=$2",
      [this.namespace, id],
    );
    return result.rows[0];
  }

  private async findJobs(
    pilot: Hex,
    competition: Competition | undefined,
    limit: number,
    after: string | null,
  ) {
    const challengeId =
      competition && "challengeId" in competition
        ? competition.challengeId
        : null;
    const weekId =
      competition && "weekId" in competition ? competition.weekId : null;
    const result = await this.pool.query<JobRow>(
      `WITH pilot_jobs AS NOT MATERIALIZED (
         SELECT * FROM hermes_ranked_jobs WHERE namespace=$1 AND pilot=$2
         AND ($3::text IS NULL OR (challenge_id=$3 AND week_id IS NULL))
         AND ($4::text IS NULL OR week_id=$4)
       )
       SELECT * FROM pilot_jobs
       WHERE $5::text IS NULL OR (created_at, id) < (
         SELECT created_at, id FROM pilot_jobs WHERE id=$5
       )
       ORDER BY created_at DESC, id DESC LIMIT $6`,
      [this.namespace, pilot.toLowerCase(), challengeId, weekId, after, limit],
    );
    return result.rows.map(publicJob);
  }

  jobs(pilot: Hex, competition?: Competition) {
    return this.findJobs(pilot, competition, 50, null);
  }

  async weeklyRoster(weekId: string) {
    const { rows } = await this.pool.query<{ pilot: Hex; scored: boolean }>(
      `SELECT pilot, bool_or(kind='score') AS scored
       FROM hermes_ranked_jobs
       WHERE namespace=$1 AND week_id=$2 AND status='confirmed'
         AND kind IN ('start', 'score')
       GROUP BY pilot ORDER BY pilot`,
      [this.namespace, weekId],
    );
    return {
      entered: rows.length,
      scoredPilots: rows.filter((row) => row.scored).map((row) => row.pilot),
    };
  }

  async activity(
    pilot: Hex,
    competition: Competition | undefined,
    after: string | null,
  ) {
    const items = await this.findJobs(
      pilot,
      competition,
      FLIGHT_ACTIVITY_PAGE_SIZE + 1,
      after,
    );
    const jobs = items.slice(0, FLIGHT_ACTIVITY_PAGE_SIZE);
    return {
      pilot,
      jobs,
      nextCursor:
        items.length > FLIGHT_ACTIVITY_PAGE_SIZE ? jobs.at(-1)!.id : null,
    };
  }

  async withWorker<T>(callback: (client: PoolClient) => Promise<T>) {
    const client = await this.pool.connect();
    let discard = false;
    const onError = () => {
      discard = true;
    };
    client.on("error", onError);
    try {
      await client.query("BEGIN");
      // Bound recovery even if a pooler retains the backend after a client crash.
      await client.query(
        "SET LOCAL idle_in_transaction_session_timeout = '60s'",
      );
      const { rows } = await client.query<{ locked: boolean }>(
        "SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS locked",
        [this.signerNamespaces[0]],
      );
      const result = rows[0].locked ? await callback(client) : undefined;
      const commit = await client.query("COMMIT");
      if (commit.command !== "COMMIT")
        throw new Error("Ranked queue transaction rolled back");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {
        discard = true;
      });
      throw error;
    } finally {
      client.off("error", onError);
      client.release(discard);
    }
  }

  async next(client: Queryable) {
    const result = await client.query<JobRow>(
      `SELECT job.* FROM hermes_ranked_jobs job
       WHERE job.namespace=$1 AND job.status IN ('pending','retrying')
         AND job.next_attempt_at<=${nowSql}
         AND (job.signed_transaction IS NOT NULL OR NOT EXISTS (
           SELECT 1 FROM hermes_ranked_jobs active WHERE active.namespace=ANY($2::text[]) AND active.kind=job.kind
             AND active.status IN ('pending','retrying') AND active.signed_transaction IS NOT NULL
         ))
       ORDER BY job.next_attempt_at, job.created_at LIMIT 1`,
      [this.namespace, this.signerNamespaces],
    );
    return result.rows[0];
  }

  async saveTransaction(
    client: Queryable,
    job: JobRow,
    tx: { raw: Hex; hash: Hex; nonce: number },
  ) {
    await client.query(
      `UPDATE hermes_ranked_jobs SET signed_transaction=$3, tx_hash=$4, tx_nonce=$5,
       status='pending', error=NULL, next_attempt_at=${nowSql}+4 WHERE namespace=$1 AND id=$2`,
      [this.namespace, job.id, tx.raw, tx.hash, tx.nonce],
    );
  }

  async retryBroadcast(id: string, txHash: Hex) {
    await this.pool.query(
      `UPDATE hermes_ranked_jobs SET status='retrying', error=$4
       WHERE namespace=$1 AND id=$2 AND tx_hash=$3 AND status IN ('pending','retrying')`,
      [
        this.namespace,
        id,
        txHash,
        "Waiting for the RPC to accept the transaction. This job will retry.",
      ],
    );
  }

  async defer(
    client: Queryable,
    job: JobRow,
    error: string | null,
    clearTransaction = false,
  ) {
    await client.query(
      `UPDATE hermes_ranked_jobs SET status=$3, error=$4, next_attempt_at=${nowSql}+4,
       signed_transaction=CASE WHEN $5 THEN NULL ELSE signed_transaction END,
       tx_hash=CASE WHEN $5 THEN NULL ELSE tx_hash END,
       tx_nonce=CASE WHEN $5 THEN NULL ELSE tx_nonce END WHERE namespace=$1 AND id=$2`,
      [
        this.namespace,
        job.id,
        error ? "retrying" : "pending",
        error,
        clearTransaction,
      ],
    );
  }

  async finish(
    client: Queryable,
    job: JobRow,
    status: "confirmed" | "failed" | "expired",
    error: string | null,
    run?: {
      id: string;
      seed: number;
      deadline: number;
    },
  ) {
    await client.query(
      `UPDATE hermes_ranked_jobs SET status=$3, error=$4, payload=NULL, signed_transaction=NULL, tx_hash=NULL,
       tx_nonce=NULL, run_id=COALESCE($5, run_id), seed=$6, result_deadline=$7 WHERE namespace=$1 AND id=$2`,
      [
        this.namespace,
        job.id,
        status,
        error,
        run?.id ?? null,
        run?.seed ?? null,
        run?.deadline ?? null,
      ],
    );
  }

  async prune() {
    await this.pool.query(
      `DELETE FROM hermes_ranked_bootstrap WHERE namespace=$1 AND expires<=${nowSql}`,
      [this.namespace],
    );
    await this.pool.query(
      `DELETE FROM hermes_ranked_sessions WHERE namespace=$1 AND expires<=${nowSql}`,
      [this.namespace],
    );
    await this.pool.query(
      `DELETE FROM hermes_ranked_limits WHERE namespace=$1 AND minute<${nowSql}/60-2`,
      [this.namespace],
    );
    await this.pool.query(
      `UPDATE hermes_ranked_jobs SET payload=NULL WHERE namespace=$1 AND payload IS NOT NULL AND deadline<${nowSql}-3600`,
      [this.namespace],
    );
  }
}
