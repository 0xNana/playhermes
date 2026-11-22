import { Box3, Vector3 } from "three";
import { createMission, PRACTICE_SEED, stepMission } from "@hermes/simulation";
import { createAircraftModels } from "../src/arcade/aircraft-models";
import { createFlightRenderer } from "../src/arcade/flight-renderer";
import {
  flightEnvironments,
  type FlightEnvironment,
} from "../src/arcade/flight-environments";

export function preview(environment: FlightEnvironment["name"]) {
  const palette = Object.values(flightEnvironments).find(
    ({ name }) => name === environment,
  )!;
  const models = createAircraftModels(0x748fa7);
  const sizes = Object.fromEntries(
    Object.entries(models).map(([name, model]) => {
      const size = new Box3().setFromObject(model).getSize(new Vector3());
      return [name, { width: size.x, height: size.y, length: size.z }];
    }),
  );

  const canvas = document.createElement("canvas");
  canvas.style.cssText = "display:block;width:100%;height:70vh";
  canvas.style.backgroundImage = palette.sky;
  const reticle = document.createElement("div");
  document.body.replaceChildren(canvas, reticle);
  const renderer = createFlightRenderer(canvas, reticle, palette);
  let mission = createMission(PRACTICE_SEED);
  for (let tick = 0; tick < 230; tick++) mission = stepMission(mission, 0);
  renderer.draw(mission, mission, 1, 84);
  return { sizes, enemies: mission.enemies.length };
}
