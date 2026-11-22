import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createMission,
  INPUT,
  PRACTICE_SEED,
  stepMission,
} from "@hermes/simulation";
import { decodeScoreReplay, jobDisposition } from "../src/verification.ts";

function replayBytes() {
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

test("the shared verifier derives the score from the committed seed and bounded input bytes", () => {
  assert.equal(decodeScoreReplay(PRACTICE_SEED, replayBytes()), 9_612);
  for (const malformed of [
    "",
    "00",
    "a0",
    "not a replay",
    "000",
    "00".repeat(4501),
  ]) {
    assert.throws(() => decodeScoreReplay(PRACTICE_SEED, malformed));
  }
});

test("confirmation precedes expiry, while an unconfirmed inclusion blocks a replacement", () => {
  assert.equal(jobDisposition(130, 120, true, true, false), "confirm");
  assert.equal(jobDisposition(130, 120, false, true, false), "wait");
  assert.equal(jobDisposition(130, 120, false, false, true), "expire");
  assert.equal(jobDisposition(130, 120, false, false, false), "expire");
  assert.equal(jobDisposition(110, 120, false, false, true), "reconcile");
  assert.equal(jobDisposition(110, 120, false, false, false), "sign");
});
