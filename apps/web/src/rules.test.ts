import { describe, expect, it } from "vitest";
import {
  validLoadout,
  legalMove,
  parseMatchId,
  distance,
} from "@cipherskies/shared/rules";
const a = { x: 0, y: 0, altitude: 1, facing: 1, classId: 0 };
describe("public rule hints", () => {
  it("accepts the finite budget and rejects overflow, fractions and out of bounds", () => {
    expect(validLoadout([4, 4, 4, 4, 4, 4])).toBe(true);
    for (const values of [
      [255, 255, 255, 255, 255, 255],
      [8, 8, 8, 1, 0, 0],
      [9, 0, 0, 0, 0, 0],
      [-1, 0, 0, 0, 0, 0],
      [0.5, 0, 0, 0, 0, 0],
    ])
      expect(validLoadout(values)).toBe(false);
  });
  it("permits a single horizontal or vertical step, never teleport or collision", () => {
    expect(legalMove(a, { ...a, x: 1 })).toBe(true);
    expect(legalMove(a, { ...a, altitude: 2 })).toBe(true);
    expect(legalMove(a, { ...a, x: -1 })).toBe(false);
    expect(legalMove(a, { ...a, x: 1, y: 1 })).toBe(false);
    expect(legalMove(a, { ...a, x: 1 }, { ...a, x: 1 })).toBe(false);
    expect(distance(a, { ...a, x: 3, altitude: 2 })).toBe(4);
  });
  it("parses only bounded positive match IDs", () => {
    expect(parseMatchId("12")).toBe(12n);
    for (const raw of ["", "0", "-1", "1.5", "1e5", "1".repeat(90)])
      expect(parseMatchId(raw)).toBeUndefined();
  });
});
