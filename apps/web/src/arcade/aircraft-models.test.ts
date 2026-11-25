import { type BufferGeometry, Mesh, MeshStandardMaterial } from "three";
import { expect, it } from "vitest";
import { aircraftAppearance, type AircraftBuild } from "../ranked/cosmetics";
import { createAircraftModels } from "./aircraft-models";

const builds: { name: string; color: number; build: AircraftBuild }[] = [
  { name: "Signal Red", color: 0xcf4350, build: [1, 6, 8, 10] },
  { name: "Carbon Black", color: 0x303747, build: [5, 7, 9, 10] },
];

it.each(builds)(
  "uses $name on every exterior panel with all custom parts installed",
  ({ color, build }) => {
    const appearance = aircraftAppearance(build);
    const { pilot } = createAircraftModels(appearance.paint, appearance);
    for (const [name, count] of [
      ["Fuselage", 1],
      ["Wing", 2],
      ["Engine housing", 2],
      ["Tail fin", 2],
    ] as const) {
      const surfaces = pilot.children.filter((part) => part.name === name);
      expect(surfaces).toHaveLength(count);
      for (const surface of surfaces) {
        expect(surface).toBeInstanceOf(Mesh);
        const { material } = surface as Mesh<
          BufferGeometry,
          MeshStandardMaterial
        >;
        expect(material).toBeInstanceOf(MeshStandardMaterial);
        expect(material.color.getHex()).toBe(color);
      }
    }
  },
);
