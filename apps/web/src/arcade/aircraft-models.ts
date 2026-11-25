import type { AircraftAppearance } from "../ranked/cosmetics";
import {
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  type Material,
} from "three";

type Point = readonly [number, number];
type Section = readonly [z: number, width: number, height: number];

function plate(outline: readonly Point[], thickness: number, bevel: number) {
  const shape = new Shape();
  outline.forEach(([x, y], i) => {
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  return new ExtrudeGeometry(shape, {
    depth: thickness,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  });
}

function hull(sections: readonly Section[]) {
  const sides = 8;
  const positions: number[] = [];
  const triangles: number[] = [];
  sections.forEach(([z, width, height], ring) => {
    for (let side = 0; side < sides; side++) {
      const angle = (side / sides) * 2 * Math.PI;
      positions.push(Math.cos(angle) * width, Math.sin(angle) * height, z);
      if (ring === 0) continue;
      const a = (ring - 1) * sides + side;
      const b = (ring - 1) * sides + ((side + 1) % sides);
      triangles.push(a, b, a + sides, b, b + sides, a + sides);
    }
  });
  const rear = (sections.length - 1) * sides;
  for (let i = 1; i < sides - 1; i++) {
    triangles.push(0, i + 1, i, rear, rear + i, rear + i + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return geometry;
}

const profiles = {
  pilot: {
    body: [
      [-1.98, 0.025, 0.018],
      [-1.33, 0.21, 0.16],
      [-0.65, 0.33, 0.28],
      [0.15, 0.46, 0.25],
      [0.84, 0.43, 0.21],
      [1.36, 0.29, 0.15],
    ],
    wing: [
      [0.22, 0.69],
      [0.63, 0.32],
      [1.67, -0.59],
      [1.58, -0.91],
      [0.78, -0.73],
      [0.22, -1.13],
    ],
    engines: [-0.43, 0.43],
    pods: false,
    scale: 1,
  },
  interceptor: {
    body: [
      [-1.92, 0.02, 0.02],
      [-1.05, 0.2, 0.15],
      [-0.24, 0.31, 0.24],
      [0.65, 0.32, 0.23],
      [1.31, 0.22, 0.19],
    ],
    wing: [
      [0.16, 0.22],
      [1.01, -0.49],
      [0.97, -1.05],
      [0.41, -0.93],
      [0.17, -1.12],
    ],
    engines: [0],
    pods: false,
    scale: 0.93,
  },
  heavy: {
    body: [
      [-1.47, 0.07, 0.04],
      [-0.92, 0.33, 0.2],
      [-0.32, 0.42, 0.31],
      [0.48, 0.43, 0.27],
      [1.16, 0.28, 0.16],
    ],
    wing: [
      [0.28, 0.48],
      [1.11, 0.27],
      [1.63, -0.03],
      [1.55, -0.52],
      [0.83, -0.98],
      [0.22, -1.05],
    ],
    engines: [-0.87, 0.87],
    pods: true,
    scale: 1.08,
  },
} as const satisfies Record<
  string,
  {
    body: readonly Section[];
    wing: readonly Point[];
    engines: readonly number[];
    pods: boolean;
    scale: number;
  }
>;

export function createAircraftModels(
  paint: number,
  appearance?: AircraftAppearance,
) {
  const darkMetal = new MeshStandardMaterial({
    color: 0x303943,
    roughness: 0.48,
    metalness: 0.42,
  });
  const glass = new MeshStandardMaterial({
    color: 0x244763,
    roughness: 0.21,
    metalness: 0.32,
    emissive: 0x081723,
  });
  const intake = new MeshBasicMaterial({ color: 0x121820 });
  const cool = new MeshBasicMaterial({ color: 0x91ebff });
  const warm = new MeshBasicMaterial({ color: 0xff9c5e });

  function create(kind: keyof typeof profiles, skin: number, accent: number) {
    const profile = profiles[kind];
    const isPilot = kind === "pilot";
    const aircraft = new Group();
    aircraft.name = kind;
    aircraft.scale.setScalar(profile.scale);
    const coat = new MeshStandardMaterial({
      color: skin,
      roughness: 0.46,
      metalness: 0.35,
    });
    const trim = new MeshStandardMaterial({
      color: isPilot ? coat.color.clone().multiplyScalar(1.18) : accent,
      roughness: 0.56,
      metalness: 0.19,
    });

    function part(
      geometry: BufferGeometry,
      material: Material,
      x = 0,
      y = 0,
      z = 0,
    ) {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, y, z);
      aircraft.add(mesh);
      return mesh;
    }

    part(hull(profile.body), coat).name = "Fuselage";
    part(
      new SphereGeometry(1, 12, 8).scale(0.21, 0.15, 0.55),
      glass,
      0,
      0.24,
      -0.7,
    );
    const tip = new SphereGeometry(0.053, 6, 4);
    for (const sign of [-1, 1]) {
      const sweep = isPilot ? appearance?.wings : undefined;
      const span = sweep === 6 ? 1.23 : sweep === 7 ? 0.77 : 1;
      const wing = profile.wing.map(([x, z]) => [x * sign * span, z] as const);
      part(
        plate(wing, 0.055, 0.032).rotateX(-Math.PI / 2),
        coat,
        0,
        -0.07,
      ).name = "Wing";
      const [tipX, tipZ] = wing[2];
      part(tip, isPilot ? cool : warm, tipX * 0.92, 0.035, -tipZ);
      if (isPilot) {
        part(
          plate(
            [
              [0.9 * sign * span, -0.27],
              [1.26 * sign * span, -0.52],
              [1.21 * sign * span, -0.7],
              [0.8 * sign * span, -0.44],
            ],
            0.012,
            0.002,
          ).rotateX(-Math.PI / 2),
          trim,
          0,
          0.042,
        );
      }
    }

    const engine = isPilot ? appearance?.engines : undefined;
    const engineSize = profile.pods ? 0.24 : engine ? 0.225 : 0.17;
    const exhaustLight =
      engine === 8
        ? new MeshBasicMaterial({ color: 0xb196e4 })
        : engine === 9
          ? warm
          : isPilot
            ? cool
            : warm;
    const pods = hull([
      [-0.43, engineSize * 0.82, engineSize * 0.78],
      [-0.21, engineSize, engineSize],
      [0.65, engineSize, engineSize],
      [1.32, engineSize * 0.85, engineSize * 0.86],
    ]);
    const aperture = new CylinderGeometry(
      engineSize * 0.72,
      engineSize * 0.72,
      0.06,
      10,
    ).rotateX(Math.PI / 2);
    const exhaust = new SphereGeometry(1, 8, 6).scale(
      engineSize * 0.6,
      engineSize * 0.6,
      0.22,
    );
    const fin = plate(
      [
        [0, 0],
        [0.53, 0.52],
        [0.81, 0.48],
        [1, 0],
      ],
      0.055,
      0.015,
    ).rotateY(-Math.PI / 2);
    for (const x of profile.engines) {
      part(pods, isPilot || profile.pods ? coat : darkMetal, x, 0).name =
        "Engine housing";
      part(aperture, intake, x, 0, -0.44);
      part(aperture, darkMetal, x, 0, 1.35);
      part(exhaust, exhaustLight, x, 0, 1.42);
      const tail = part(fin, isPilot ? coat : trim, x, 0.13, 0.36);
      tail.name = "Tail fin";
      const scythe = isPilot && appearance?.tail === 10;
      tail.rotation.z = Math.sign(x) * (scythe ? -0.55 : -0.27);
      if (scythe) tail.scale.y = 1.45;
    }
    return aircraft;
  }

  return {
    pilot: create("pilot", paint, 0xe2e9ed),
    interceptor: create("interceptor", 0xae4638, 0xf3a35e),
    heavy: create("heavy", 0x6d555b, 0xf1ad71),
  };
}
