import { WEEKLY_CAPACITY } from "@hermes/shared/ranked";
import { zeroAddress, zeroHash } from "viem";
import type { RankedChain } from "./chain.ts";
import type { ScorePayload, StartPayload, Store } from "./store.ts";
import { decodeScoreReplay, jobDisposition } from "./verification.ts";

export async function processNext(store: Store, chain: RankedChain) {
  const broadcast = await store.withWorker(async (client) => {
    const job = await store.next(client);
    if (!job) return;
    try {
      const { latest, finalized } = await chain.head();
      const committed = await chain.completed(job, finalized.number);
      if (committed) {
        await store.finish(client, job, "confirmed", null, committed);
        return;
      }
      const observed = await chain.completed(job, latest.number);
      const deadline = Number(job.deadline);
      const action = jobDisposition(
        finalized.time,
        deadline,
        false,
        !!observed,
        !!job.signed_transaction,
      );
      if (action === "expire") {
        await store.finish(
          client,
          job,
          "expired",
          "The commitment or score deadline elapsed.",
        );
        return;
      }
      if (action === "wait") {
        await store.defer(client, job, null);
        return;
      }

      if (job.signed_transaction && job.tx_hash && job.tx_nonce !== null) {
        const receipt = await chain.receipt(job.tx_hash);
        if (receipt && receipt.blockNumber <= finalized.number) {
          await store.finish(
            client,
            job,
            "failed",
            receipt.status === "reverted"
              ? "The transaction reverted. Check the challenge and authorization."
              : "The confirmed transaction did not produce the expected ranked record.",
          );
        } else if (receipt) {
          await store.defer(client, job, null);
        } else if (
          (await chain.nonce(job.kind, finalized.number)) > job.tx_nonce
        ) {
          await store.defer(
            client,
            job,
            "Transaction replaced. Retrying from chain state.",
            true,
          );
        } else if (latest.time < deadline) {
          await store.defer(client, job, null);
          return { job, raw: job.signed_transaction, hash: job.tx_hash };
        } else {
          await store.defer(client, job, null);
        }
        return;
      }
      if (latest.time >= deadline) {
        await store.defer(client, job, null);
        return;
      }
      if (!job.payload) {
        await store.finish(
          client,
          job,
          "failed",
          "The queued payload expired.",
        );
        return;
      }

      let signed;
      if (job.kind === "start") {
        const payload = job.payload as StartPayload;
        if (
          (await chain.sessionAttempts(
            job.pilot,
            payload.permit.nonce,
            latest.number,
          )) >= payload.permit.maxAttempts
        ) {
          await store.finish(
            client,
            job,
            "failed",
            "This session has no attempts left. Authorize a new ranked session.",
          );
          return;
        }
        if (job.week_id) {
          const week = BigInt(job.week_id);
          const board = await chain.getWeek(week, latest.number);
          if (
            board.participants >= WEEKLY_CAPACITY &&
            !(await chain.weeklyRegistered(week, job.pilot, latest.number))
          ) {
            await store.finish(
              client,
              job,
              "failed",
              "The weekly roster is full.",
            );
            return;
          }
        }
        signed = await chain.signStart(job, payload);
      } else {
        const id = BigInt(job.run_id!);
        const run = await chain.getRun(id, finalized.number);
        if (
          run.pilot === zeroAddress ||
          run.pilot.toLowerCase() !== job.pilot ||
          run.ruleset !== chain.config.ruleset ||
          run.challengeId.toString() !== job.challenge_id ||
          run.weekId.toString() !== (job.week_id ?? "0") ||
          run.scoreHandle !== zeroHash
        ) {
          await store.finish(
            client,
            job,
            "failed",
            "The confirmed run is unavailable.",
          );
          return;
        }
        const score = decodeScoreReplay(
          run.seed,
          (job.payload as ScorePayload).frames,
        );
        signed = await chain.signScore(id, score);
      }
      await store.saveTransaction(client, job, signed);
      return { job, raw: signed.raw, hash: signed.hash };
    } catch {
      await store.defer(
        client,
        job,
        "Waiting for the RPC or encryption service. This job will retry.",
      );
    }
  });
  if (!broadcast) return;

  // Commit signed bytes before sending them so another worker can resume after a crash.
  try {
    await chain.broadcast(broadcast.job.kind, broadcast.raw);
  } catch {
    await store.retryBroadcast(broadcast.job.id, broadcast.hash);
  }
}
