import assert from "node:assert/strict";
import { test } from "node:test";
import {
  advanceFlightClock,
  createFlightClock,
  createMission,
  FLIGHT_BOUNDS,
  INPUT,
  MAX_SCORE,
  MISSION_TICKS,
  PRACTICE_SEED,
  replayMission,
  stepMission,
} from "../src/index.ts";

test("steering stays inside the flight area and opposite inputs cancel", () => {
  const initial = createMission(PRACTICE_SEED);
  const cancelled = stepMission(initial, INPUT.left | INPUT.right);
  assert.equal(cancelled.pilot.x, initial.pilot.x);
  let state = initial;
  for (let i = 0; i < 150; i++) {
    state = stepMission(state, INPUT.right | INPUT.up);
  }
  assert.equal(state.pilot.x, FLIGHT_BOUNDS.x);
  assert.equal(state.pilot.y, FLIGHT_BOUNDS.y);
  assert.equal(initial.tick, 0);
});

test("aimed fire scores a kill and bot fire can end a mission early", () => {
  let state = createMission(PRACTICE_SEED);
  for (let i = 0; i < 240 && state.kills === 0; i++) {
    const target = state.enemies[0];
    let input = INPUT.fire;
    if (target && target.x - state.pilot.x > 160) input |= INPUT.right;
    if (target && state.pilot.x - target.x > 160) input |= INPUT.left;
    if (target && target.y - state.pilot.y > 160) input |= INPUT.up;
    if (target && state.pilot.y - target.y > 160) input |= INPUT.down;
    state = stepMission(state, input);
  }
  assert.ok(state.shots > 0);
  assert.ok(state.hits >= 1);
  assert.ok(state.kills >= 1);
  assert.ok(state.score > 0 && state.score <= MAX_SCORE);
  let idle = createMission(PRACTICE_SEED);
  while (idle.outcome === "flying") idle = stepMission(idle, 0);
  assert.equal(idle.outcome, "down");
  assert.ok(idle.tick < MISSION_TICKS);
  assert.equal(idle.pilot.health, 0);
});

test("render cadence leaves the canonical replay and final score unchanged", () => {
  function fly(intervals) {
    let state = createMission(PRACTICE_SEED);
    const frames = [];
    const clock = createFlightClock();
    for (let frame = 0; state.outcome === "flying"; frame++) {
      assert.ok(frame < MISSION_TICKS * 4, "flight never completed");
      advanceFlightClock(clock, intervals[frame % intervals.length], () => {
        const input =
          INPUT.fire |
          (Math.floor(state.tick / 125) % 2 ? INPUT.right : INPUT.left);
        frames.push(input);
        state = stepMission(state, input);
        return state.outcome === "flying";
      });
    }
    return { state, frames: Uint8Array.from(frames) };
  }
  const regular = fly([1000 / 60]);
  const jittered = fly([4, 9, 6, 60, 17, 2]);
  assert.equal(regular.state.outcome, "complete");
  assert.equal(regular.state.tick, MISSION_TICKS);
  assert.equal(regular.state.score, 9_612);
  assert.deepEqual(jittered, regular);
  assert.deepEqual(replayMission(PRACTICE_SEED, regular.frames), regular.state);
});

test("replay rejects invalid seed, input frames, and noncanonical mission length", () => {
  assert.throws(() => createMission(-1), /seed/i);
  assert.throws(
    () => replayMission(PRACTICE_SEED, Uint8Array.of(128)),
    /input/i,
  );
  assert.throws(
    () => replayMission(PRACTICE_SEED, Uint8Array.of(0)),
    /incomplete/i,
  );
  assert.throws(
    () => replayMission(PRACTICE_SEED, new Uint8Array(MISSION_TICKS + 1)),
    /length/i,
  );
  assert.throws(
    () => replayMission(PRACTICE_SEED, new Uint8Array(MISSION_TICKS)),
    /terminal/i,
  );
});
