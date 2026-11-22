import {
  advanceFlightClock,
  createFlightClock,
  createMission,
  PRACTICE_SEED,
  stepMission,
} from "@hermes/simulation";

export function runFlight(inputs: number[], intervals: number[]) {
  const clock = createFlightClock();
  let mission = createMission(PRACTICE_SEED);
  let frame = 0;
  while (mission.tick < inputs.length && mission.outcome === "flying") {
    advanceFlightClock(clock, intervals[frame++ % intervals.length], () => {
      mission = stepMission(mission, inputs[mission.tick]);
      return mission.tick < inputs.length && mission.outcome === "flying";
    });
  }
  return mission;
}
