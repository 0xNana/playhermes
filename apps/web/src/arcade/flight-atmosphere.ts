import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
} from "three";

const flockSize = 7;
const flecks = 18;

export function createFlightAtmosphere(
  blueHour: boolean,
  reducedMotion: boolean,
) {
  const objects = new Group();
  const transform = new Object3D();

  const wing = new BufferGeometry();
  wing.setAttribute(
    "position",
    new Float32BufferAttribute(
      [
        0, 0, 0.19, 0.28, 0.05, 0.05, 0.67, -0.06, -0.22, 0, 0, 0.19, 0.67,
        -0.06, -0.22, 0.1, 0, -0.13,
      ],
      3,
    ),
  );
  const flock = new InstancedMesh(
    wing,
    new MeshBasicMaterial({
      color: blueHour ? 0x383c52 : 0x332b30,
      side: DoubleSide,
    }),
    flockSize * 2,
  );
  flock.instanceMatrix.setUsage(DynamicDrawUsage);
  flock.frustumCulled = false;
  objects.add(flock);

  const dust = new InstancedMesh(
    new BoxGeometry(1, 1, 1),
    new MeshBasicMaterial({ color: blueHour ? 0x929cae : 0xc39773 }),
    flecks,
  );
  dust.visible = !reducedMotion;
  dust.frustumCulled = false;
  dust.instanceMatrix.setUsage(DynamicDrawUsage);
  objects.add(dust);

  // The balloon floats above the outer cliff, away from the flight corridor.
  const balloon = new Group();
  const envelope = new Mesh(
    new SphereGeometry(0.76, 12, 8),
    new MeshStandardMaterial({ color: 0xc5b295, roughness: 0.87 }),
  );
  envelope.scale.y = 1.42;
  const payload = new Mesh(
    new BoxGeometry(0.21, 0.67, 0.21),
    new MeshBasicMaterial({ color: 0x65584b }),
  );
  payload.position.y = -1.02;
  balloon.add(envelope, payload);
  balloon.visible = !blueHour;
  objects.add(balloon);

  return {
    objects,
    update(seconds: number) {
      const time = reducedMotion ? 3 : seconds;
      const crossing = (time + 3) % 15;
      const direction = Math.floor((time + 3) / 15) % 2 === 0 ? 1 : -1;
      for (let bird = 0; bird < flockSize; bird++) {
        const side = bird % 2 ? 1 : -1;
        const row = Math.floor((bird + 1) / 2);
        const flap = reducedMotion
          ? 0.18
          : Math.sin(time * 8.5 + bird * 1.16) * 0.62;
        const x = direction * (-30 + crossing * 4.25 - row * 1.5);
        const y = 16.7 + row * 0.32 + Math.sin(time * 0.8 + bird) * 0.24;
        const z = -33 - row * 2.4 + side * 2.3;
        for (let wingIndex = 0; wingIndex < 2; wingIndex++) {
          const sign = wingIndex === 0 ? -1 : 1;
          transform.position.set(x, y, z);
          transform.rotation.set(0, direction * Math.PI * 0.35, sign * flap);
          // Rotate mirrored wings rather than giving an instanced matrix a negative scale.
          if (sign < 0) transform.rotateZ(Math.PI);
          transform.scale.setScalar(0.76);
          transform.updateMatrix();
          flock.setMatrixAt(bird * 2 + wingIndex, transform.matrix);
        }
      }
      flock.instanceMatrix.needsUpdate = true;

      if (!reducedMotion) {
        for (let i = 0; i < flecks; i++) {
          const side = i % 2 ? 1 : -1;
          const depth = (seconds * (3.4 + (i % 3)) + i * 22) % 79;
          transform.position.set(
            side * (5.5 + ((i * 13) % 59) / 10) + Math.sin(seconds + i) * 0.45,
            3 + ((i * 7) % 113) / 10,
            depth - 83,
          );
          transform.rotation.set(seconds * 1.8 + i, seconds + i, i * 2.2);
          transform.scale.set(0.048, 0.027, 0.037);
          transform.updateMatrix();
          dust.setMatrixAt(i, transform.matrix);
        }
        dust.instanceMatrix.needsUpdate = true;
      }
      balloon.position.set(
        16.6 + Math.cos(time * 0.14) * 1.4,
        23 + Math.sin(time * 0.45) * 0.35,
        -46,
      );
    },
    dispose() {
      flock.dispose();
      dust.dispose();
    },
  };
}
