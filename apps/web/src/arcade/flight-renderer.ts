import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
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
import type { FlightEnvironment } from "./flight-environments";

const UNIT = 1_000;
const ALTITUDE = 9;

function terrain([lowlandColor, highlandColor]: FlightEnvironment["terrain"]) {
  const geometry = new PlaneGeometry(178, 144, 62, 64);
  geometry.rotateX(-Math.PI / 2);
  const vertices = geometry.attributes.position;
  const colors = [];
  const lowland = new Color(lowlandColor);
  const ridgeColor = new Color(highlandColor);
  const color = new Color();
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i);
    const z = vertices.getZ(i);
    const ridge = Math.max(0, Math.abs(x) - 14) * 0.34;
    const phase = (z * Math.PI) / 72;
    const height =
      ridge * (0.7 + 0.22 * Math.cos(phase * 2 + x * 0.13)) +
      1.4 * Math.cos(x * 0.19 + phase * 5) +
      0.8 * Math.sin(x * 0.7 - phase * 11);
    vertices.setY(i, height - 5.5);
    color.copy(lowland).lerp(ridgeColor, Math.min(1, Math.max(0, height / 15)));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", vertices.clone().copyArray(colors));
  geometry.computeVertexNormals();
  return geometry;
}

export function createFlightRenderer(
  canvas: HTMLCanvasElement,
  reticle: HTMLDivElement,
  environment: FlightEnvironment,
  appearance?: AircraftAppearance,
) {
  const context = canvas.getContext("webgl2", { antialias: true, alpha: true });
  if (!context) throw new Error("WebGL 2 is unavailable in this browser.");
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  const scene = new Scene();
  const [fogColor, fogDensity] = environment.fog;
  scene.fog = new FogExp2(fogColor, fogDensity);
  const camera = new PerspectiveCamera(56, 1, 0.1, 225);
  camera.position.set(0, ALTITUDE + 2.6, 7.4);
  const [ambientColor, ambientIntensity] = environment.ambient;
  const [sunColor, sunIntensity] = environment.sun;
  const ambient = new AmbientLight(ambientColor, ambientIntensity);
  const sunlight = new DirectionalLight(sunColor, sunIntensity);
  sunlight.position.set(-32, 38, -64);
  scene.add(ambient, sunlight);

  const surface = terrain(environment.terrain);
  const stone = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
  });
  const ground = [0, 1, 2].map(() => new Mesh(surface, stone));
  scene.add(...ground);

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

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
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
    cameraTarget.set(x * 0.82, y + 2.25, 6.7);
    camera.position.lerp(
      cameraTarget,
      reducedMotion ? 1 : Math.min(1, elapsed / 84),
    );
    look.set(x * 0.84, y + 0.24, -25);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    aim.set(x, y, -24).project(camera);
    reticle.style.left = `${((aim.x + 1) * width) / 2}px`;
    reticle.style.top = `${((1 - aim.y) * height) / 2}px`;

    const tick = previous.tick + (current.tick - previous.tick) * alpha;
    const groundOffset = ((tick / TICK_RATE) * 18) % 144;
    ground.forEach((mesh, i) => {
      mesh.position.z = groundOffset - 48 - i * 144;
    });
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
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
