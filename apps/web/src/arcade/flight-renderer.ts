import {
  ACESFilmicToneMapping,
  HemisphereLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  InstancedMesh,
  TetrahedronGeometry,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
  type Material,
} from "three";
import { MAX_PROJECTILES, TICK_RATE, type Mission } from "@hermes/simulation";
import type { AircraftAppearance } from "../ranked/cosmetics";
import { createAircraftModels } from "./aircraft-models";
import { createFlightAtmosphere } from "./flight-atmosphere";
import { createFlightScenery } from "./flight-scenery";
import type { FlightEnvironment } from "./flight-environments";

const UNIT = 1_000;
const ALTITUDE = 9;

export function createFlightRenderer(
  canvas: HTMLCanvasElement,
  reticle: HTMLDivElement,
  environment: FlightEnvironment,
  appearance?: AircraftAppearance,
) {
  const context = canvas.getContext("webgl2", { antialias: true, alpha: true });
  if (!context) throw new Error("WebGL 2 is unavailable in this browser.");
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  const scene = new Scene();
  const [fogColor, fogDensity] = environment.fog;
  scene.fog = new FogExp2(fogColor, fogDensity);
  const camera = new PerspectiveCamera(56, 1, 0.1, 225);
  camera.position.set(0, ALTITUDE + 2.6, 7.4);
  const [ambientColor, ambientIntensity] = environment.ambient;
  const [sunColor, sunIntensity] = environment.sun;
  const ambient = new HemisphereLight(ambientColor, fogColor, ambientIntensity);
  const sunlight = new DirectionalLight(sunColor, sunIntensity);
  sunlight.position.set(-32, 38, -64);
  scene.add(ambient, sunlight);

  const rim = new DirectionalLight(0xb1c8f1, 1.25);
  rim.position.set(6, 12, 9);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scenery = createFlightScenery(environment, reducedMotion);
  const atmosphere = createFlightAtmosphere(
    environment.name === "Blue Hour",
    reducedMotion,
  );
  scene.add(rim, atmosphere.objects, ...scenery.objects);

  const models = createAircraftModels(
    appearance?.paint ?? 0x748fa7,
    appearance,
  );
  const pilotAircraft = models.pilot;
  scene.add(pilotAircraft);
  const hostileTarget = new LineBasicMaterial({
    color: 0xffa88c,
    transparent: true,
    opacity: 0.85,
    fog: false,
  });
  const marker = new BufferGeometry().setFromPoints([
    new Vector3(0, 1.5, 0),
    new Vector3(1.55, 0, 0),
    new Vector3(0, -1.5, 0),
    new Vector3(-1.55, 0, 0),
  ]);

  const warningGeometry = new TorusGeometry(1.7, 0.07, 4, 16);
  const warningMaterial = new MeshBasicMaterial({
    color: 0xffdc83,
    fog: false,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  });
  const enemies = new Map<
    number,
    { model: Group; aircraft: Group; warning: Mesh }
  >();
  function enemyModel(id: number) {
    const existing = enemies.get(id);
    if (existing) return existing;
    const model = new Group();
    const aircraft = (id % 2 === 0 ? models.interceptor : models.heavy).clone();
    aircraft.rotation.y = Math.PI;
    const warning = new Mesh(warningGeometry, warningMaterial);
    warning.visible = false;
    model.add(aircraft, new LineLoop(marker, hostileTarget), warning);
    const entry = { model, aircraft, warning };
    enemies.set(id, entry);
    scene.add(model);
    return entry;
  }

  const shots = new InstancedMesh(
    new BoxGeometry(0.1, 0.105, 1.9),
    new MeshBasicMaterial({ fog: false }),
    MAX_PROJECTILES,
  );
  shots.frustumCulled = false;
  shots.count = 0;
  scene.add(shots);
  const shotMatrix = new Object3D();
  const friendlyShot = new Color(0x9afcff);
  const enemyShot = new Color(0xff6d52);
  const light = new MeshBasicMaterial({
    color: 0xffbd75,
    transparent: true,
    fog: false,
  });
  const fragment = new SphereGeometry(0.19, 5, 4);
  const burst = new Group();
  for (let i = 0; i < 8; i++) burst.add(new Mesh(fragment, light));
  scene.add(burst);

  const wreckage = new Group();
  const shrapnel = new TetrahedronGeometry(0.18);
  const charred = new MeshBasicMaterial({
    color: 0x463d37,
    transparent: true,
    depthWrite: false,
  });
  for (let i = 0; i < 7; i++) wreckage.add(new Mesh(shrapnel, charred));
  scene.add(wreckage);

  const cameraTarget = new Vector3();
  const look = new Vector3();
  const aim = new Vector3();
  let width = 1;
  let height = 1;
  let hasDrawn = false;
  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (hasDrawn) renderer.render(scene, camera);
  }
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const lerp = (from: number, to: number, alpha: number) =>
    (from + (to - from) * alpha) / UNIT;

  function draw(
    previous: Mission,
    current: Mission,
    alpha: number,
    elapsed: number,
  ) {
    const x = lerp(previous.pilot.x, current.pilot.x, alpha);
    const y = ALTITUDE + lerp(previous.pilot.y, current.pilot.y, alpha);
    pilotAircraft.position.set(x, y, 0);
    const bankBlend = 1 - Math.exp(-elapsed / 86);
    if (!reducedMotion) {
      const bank = (previous.pilot.x - current.pilot.x) * 0.0024;
      const pitch = (current.pilot.y - previous.pilot.y) * 0.0011;
      pilotAircraft.rotation.z += (bank - pilotAircraft.rotation.z) * bankBlend;
      pilotAircraft.rotation.x +=
        (pitch - pilotAircraft.rotation.x) * bankBlend;
    }
    cameraTarget.set(x * 0.84, y + 2.78, camera.aspect < 0.9 ? 7.7 : 6.7);
    camera.position.lerp(
      cameraTarget,
      reducedMotion ? 1 : Math.min(1, elapsed / 84),
    );
    look.set(x * 0.84, y + (camera.aspect < 0.9 ? -1.4 : 0.24), -25);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    aim.set(x, y, -24).project(camera);
    reticle.style.left = `${((aim.x + 1) * width) / 2}px`;
    reticle.style.top = `${((1 - aim.y) * height) / 2}px`;

    const tick = previous.tick + (current.tick - previous.tick) * alpha;
    scenery.update(camera.position, tick / TICK_RATE);
    atmosphere.update(tick / TICK_RATE);
    for (const { model } of enemies.values()) model.visible = false;
    for (const enemy of current.enemies) {
      const last = previous.enemies.find(({ id }) => enemy.id === id) ?? enemy;
      const { model, aircraft, warning } = enemyModel(enemy.id);
      const untilFire = enemy.fireTick - current.tick;
      warning.visible = untilFire > 0 && untilFire <= 18 && enemy.z >= 9_000;
      if (!reducedMotion) aircraft.rotation.z = enemy.drift * 0.007;
      model.visible = true;
      model.position.set(
        lerp(last.x, enemy.x, alpha),
        ALTITUDE + lerp(last.y, enemy.y, alpha),
        -lerp(last.z, enemy.z, alpha),
      );
    }
    shots.count = current.projectiles.length;
    current.projectiles.forEach((shot, i) => {
      const last =
        previous.projectiles.find(({ id }) => shot.id === id) ?? shot;
      shotMatrix.position.set(
        lerp(last.x, shot.x, alpha),
        ALTITUDE + lerp(last.y, shot.y, alpha),
        -lerp(last.z, shot.z, alpha),
      );
      shotMatrix.updateMatrix();
      shots.setMatrixAt(i, shotMatrix.matrix);
      shots.setColorAt(i, shot.hostile ? enemyShot : friendlyShot);
    });
    shots.instanceMatrix.needsUpdate = true;
    if (shots.instanceColor) shots.instanceColor.needsUpdate = true;
    const impact = current.impact;
    const age = impact ? tick - impact.tick : Infinity;
    burst.visible = !!impact && age < 20;
    if (impact && burst.visible) {
      burst.position.set(
        impact.x / UNIT,
        ALTITUDE + impact.y / UNIT,
        -impact.z / UNIT,
      );
      light.opacity = Math.min(1, 1 - age / 20);
      burst.children.forEach((spark, i) => {
        const angle = (i * Math.PI) / 4;
        const radius = 0.3 + age * (reducedMotion ? 0.045 : 0.13);
        spark.position.set(
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
          age * 0.05,
        );
      });
    }
    wreckage.visible = !reducedMotion && !!impact && age < 66;
    if (impact && wreckage.visible) {
      const time = age / TICK_RATE;
      wreckage.position.set(
        impact.x / UNIT,
        ALTITUDE + impact.y / UNIT,
        -impact.z / UNIT,
      );
      charred.opacity = Math.min(1, 1.7 * (1 - age / 66));
      wreckage.children.forEach((piece, i) => {
        const angle = i * 2.4;
        const spread = 0.4 + time * (2.9 + (i % 3));
        piece.position.set(
          Math.cos(angle) * spread,
          Math.sin(angle) * spread - time * time * 2.0,
          time * (3 + i * 0.45),
        );
        piece.rotation.set(time * (2.9 + i), time * 1.7 + i, i);
        piece.scale.set(1.8, 0.48, 0.88);
      });
    }
    renderer.render(scene, camera);
    hasDrawn = true;
  }

  return {
    draw,
    dispose() {
      observer.disconnect();
      const geometries = new Set<BufferGeometry>();
      const materials = new Set<Material>();
      function collect(object: Object3D) {
        if (object instanceof Mesh || object instanceof LineLoop) {
          geometries.add(object.geometry);
          materials.add(object.material as Material);
        }
      }
      scene.traverse(collect);
      models.interceptor.traverse(collect);
      models.heavy.traverse(collect);
      geometries.add(warningGeometry).add(marker);
      materials.add(warningMaterial).add(hostileTarget);
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      shots.dispose();
      scenery.dispose();
      atmosphere.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
