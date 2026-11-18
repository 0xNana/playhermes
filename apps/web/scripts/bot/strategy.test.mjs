import { test } from "node:test";
import assert from "node:assert/strict";
import {
  distance,
  legalMove,
  validLoadout,
  BUDGET,
} from "@hermes/shared/rules";
import { chooseAction, chooseLoadout, conservativeIntel } from "./strategy.mjs";

const bot = { x: 4, y: 5, altitude: 1, facing: 1, classId: 0 };
const intel = { primary: 4, secondary: 2, scan: 0 };
const decision = (x, values = intel, turn = 4) =>
  chooseAction({ own: bot, rival: { ...bot, x }, turn, intel: values });

test("chooses a legal approach toward a distant pilot", () => {
  const [action, [x, y, altitude, facing]] = decision(11);
  const destination = { ...bot, x, y, altitude, facing };
  const rival = { ...bot, x: 11 };
  assert.equal(action, "move");
  assert(legalMove(bot, destination, rival));
  assert(distance(destination, rival) < distance(bot, rival));
});

test("scans at standoff range and only fires secondary with confirmed private intel", () => {
  assert.deepEqual(decision(10), ["scan", []]);
  assert.deepEqual(decision(10, { ...intel, scan: 2 }), ["engage", [true]]);
  assert.equal(decision(10, intel, 6)[0], "move");
  assert.deepEqual(decision(8), ["engage", [false]]);
  assert.notEqual(
    decision(10, { ...intel, scan: 2, secondary: 0 })[0],
    "engage",
  );
  assert.notEqual(
    decision(8, { primary: 0, secondary: 0, scan: 0 })[0],
    "engage",
  );
});

test("builds legal full-budget loadouts for both airframes", () => {
  for (const classId of [0, 1]) {
    for (let i = 0; i < 50; i++) {
      const stats = chooseLoadout(classId);
      assert(validLoadout(stats));
      assert.equal(
        stats.reduce((total, value) => total + value, 0),
        BUDGET,
      );
      assert(stats[3] >= 5 && stats[4] >= 4 && stats[5] >= 2);
    }
  }
});

test("a delayed intel read never assumes a lock or overstates guaranteed ammo", () => {
  assert.deepEqual(conservativeIntel(8), { primary: 1, secondary: 0, scan: 0 });
  assert.equal(conservativeIntel(10).primary, 0);
});
