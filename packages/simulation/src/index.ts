export const TICK_RATE = 60;
export const MISSION_SECONDS = 75;
export const MISSION_TICKS = TICK_RATE * MISSION_SECONDS;
export const PRACTICE_SEED = 0x4845524d;
export const FLIGHT_BOUNDS = { x: 8_000, y: 4_500 } as const;
export const PILOT_HEALTH = 6;
export const INPUT = { left: 1, right: 2, down: 4, up: 8, fire: 16 } as const;
const INPUT_MASK = 31;
const PLAYER_RELOAD = 9;
const ENEMIES_PER_WAVE = 5;
const WAVE_STARTS = [0, 14, 29, 44, 59].map((seconds) => seconds * TICK_RATE);
export const MAX_ENEMIES = WAVE_STARTS.length * ENEMIES_PER_WAVE;
export const MAX_PROJECTILES = 96;
const KILL_POINTS = 1_000;
const ACCURACY_BONUS = 1_000;
const COMPLETION_BONUS = 1_500;
const HEALTH_BONUS = 200;
const SURVIVAL_POINTS_PER_SECOND = 20;
export const MAX_SCORE =
  MAX_ENEMIES * KILL_POINTS +
  ACCURACY_BONUS +
  COMPLETION_BONUS +
  PILOT_HEALTH * HEALTH_BONUS +
  MISSION_SECONDS * SURVIVAL_POINTS_PER_SECOND;

type Point = Readonly<{ x: number; y: number; z: number }>;
type Pilot = Readonly<{
  x: number;
  y: number;
  health: number;
  hitTick: number;
}>;
export type Enemy = Point &
  Readonly<{
    id: number;
    drift: number;
    speed: number;
    fireTick: number;
    reload: number;
  }>;
export type Projectile = Point &
  Readonly<{
    id: number;
    hostile: boolean;
    vx: number;
    vy: number;
    vz: number;
  }>;
export type Mission = Readonly<{
  tick: number;
  random: number;
  spawned: number;
  wave: number;
  nextShot: number;
  nextProjectileId: number;
  pilot: Pilot;
  enemies: readonly Enemy[];
  projectiles: readonly Projectile[];
  impact: (Point & { tick: number }) | null;
  shots: number;
  hits: number;
  kills: number;
  score: number;
  outcome: "flying" | "complete" | "down";
}>;

export function createMission(seed: number): Mission {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new RangeError("Mission seed must be a uint32");
  }
  return {
    tick: 0,
    random: seed,
    spawned: 0,
    wave: 0,
    nextShot: 0,
    nextProjectileId: 0,
    pilot: { x: 0, y: 0, health: PILOT_HEALTH, hitTick: -100 },
    enemies: [],
    projectiles: [],
    impact: null,
    shots: 0,
    hits: 0,
    kills: 0,
    score: 0,
    outcome: "flying",
  };
}

function clamp(value: number, bound: number) {
  return Math.max(-bound, Math.min(bound, value));
}

function randomStep(seed: number) {
  return (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
}

function moveEnemy(enemy: Enemy): Enemy {
  const drift =
    Math.abs(enemy.x + enemy.drift) > FLIGHT_BOUNDS.x
      ? -enemy.drift
      : enemy.drift;
  return {
    ...enemy,
    x: enemy.x + drift,
    z: enemy.z - enemy.speed,
    drift,
  };
}

function assertInput(input: number) {
  if (!Number.isInteger(input) || input < 0 || input > INPUT_MASK) {
    throw new RangeError("Invalid mission input frame");
  }
}

export function stepMission(state: Mission, input: number): Mission {
  assertInput(input);
  if (state.outcome !== "flying") return state;

  const tick = state.tick + 1;
  const horizontal =
    Number(!!(input & INPUT.right)) - Number(!!(input & INPUT.left));
  const vertical =
    Number(!!(input & INPUT.up)) - Number(!!(input & INPUT.down));
  const pilot = {
    ...state.pilot,
    x: clamp(state.pilot.x + horizontal * 158, FLIGHT_BOUNDS.x),
    y: clamp(state.pilot.y + vertical * 118, FLIGHT_BOUNDS.y),
  };
  let {
    random,
    spawned,
    wave,
    nextShot,
    nextProjectileId,
    shots,
    hits,
    kills,
    impact,
  } = state;
  const enemies = state.enemies
    .map(moveEnemy)
    .filter((enemy) => enemy.z > -2_000);
  const incoming = [...state.projectiles];
  if (spawned < MAX_ENEMIES) {
    const waveIndex = Math.floor(spawned / ENEMIES_PER_WAVE);
    const formationIndex = spawned % ENEMIES_PER_WAVE;
    if (tick >= WAVE_STARTS[waveIndex] + formationIndex * 52) {
      random = randomStep(random);
      const x = spawned === 0 ? 0 : ((random >>> 16) % 13_001) - 6_500;
      random = randomStep(random);
      enemies.push({
        id: spawned,
        x,
        y: spawned === 0 ? 0 : ((random >>> 16) % 5_601) - 2_800,
        z: 55_000 + formationIndex * 4_500,
        drift: (random >>> 31 ? 1 : -1) * (12 + waveIndex * 4),
        speed: 127 + waveIndex * 14 + (random % 22),
        fireTick: tick + 95 + (random % 28),
        reload: 122 - waveIndex * 12,
      });
      spawned++;
      wave = waveIndex + 1;
    }
  }

  if (input & INPUT.fire && tick >= nextShot) {
    incoming.push({
      id: nextProjectileId++,
      hostile: false,
      x: pilot.x,
      y: pilot.y,
      z: 1_400,
      vx: 0,
      vy: 0,
      vz: 2_450,
    });
    nextShot = tick + PLAYER_RELOAD;
    shots++;
  }

  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i];
    if (tick < enemy.fireTick || enemy.z < 8_000) continue;
    const speed = 910;
    incoming.push({
      id: nextProjectileId++,
      hostile: true,
      x: enemy.x,
      y: enemy.y,
      z: enemy.z,
      vx: Math.trunc(((pilot.x - enemy.x) * speed) / enemy.z),
      vy: Math.trunc(((pilot.y - enemy.y) * speed) / enemy.z),
      vz: -speed,
    });
    enemies[i] = { ...enemy, fireTick: tick + enemy.reload };
  }

  const projectiles: Projectile[] = [];
  for (const shot of incoming) {
    const moved = {
      ...shot,
      x: shot.x + shot.vx,
      y: shot.y + shot.vy,
      z: shot.z + shot.vz,
    };
    if (shot.hostile && moved.z <= 0) {
      if (
        Math.abs(moved.x - pilot.x) <= 740 &&
        Math.abs(moved.y - pilot.y) <= 540
      ) {
        pilot.health = Math.max(0, pilot.health - 1);
        pilot.hitTick = tick;
      }
      continue;
    }
    if (!shot.hostile) {
      let hitIndex = -1;
      for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i];
        if (
          moved.z + 600 >= enemy.z &&
          shot.z - enemy.speed - 600 <= enemy.z &&
          Math.abs(shot.x - enemy.x) <= 980 &&
          Math.abs(shot.y - enemy.y) <= 690 &&
          (hitIndex < 0 || enemy.z < enemies[hitIndex].z)
        ) {
          hitIndex = i;
        }
      }
      if (hitIndex >= 0) {
        const [enemy] = enemies.splice(hitIndex, 1);
        impact = { x: enemy.x, y: enemy.y, z: enemy.z, tick };
        hits++;
        kills++;
        continue;
      }
    }
    if (moved.z < 92_000 && projectiles.length < MAX_PROJECTILES)
      projectiles.push(moved);
  }

  const outcome =
    pilot.health === 0
      ? "down"
      : tick === MISSION_TICKS
        ? "complete"
        : "flying";
  const precision = shots ? Math.floor((hits * ACCURACY_BONUS) / shots) : 0;
  const score =
    kills * KILL_POINTS +
    precision +
    Math.floor((tick * SURVIVAL_POINTS_PER_SECOND) / TICK_RATE) +
    (outcome === "complete"
      ? COMPLETION_BONUS + pilot.health * HEALTH_BONUS
      : 0);

  return {
    tick,
    random,
    spawned,
    wave,
    nextShot,
    nextProjectileId,
    pilot,
    enemies,
    projectiles,
    impact,
    shots,
    hits,
    kills,
    score,
    outcome,
  };
}

/** A replay is one input bitmask byte per tick, starting at tick 1. */
export function replayMission(seed: number, frames: Uint8Array): Mission {
  if (frames.length === 0 || frames.length > MISSION_TICKS) {
    throw new RangeError("Invalid mission replay length");
  }
  let state = createMission(seed);
  for (const input of frames) {
    if (state.outcome !== "flying")
      throw new Error("Replay continues past the terminal tick");
    state = stepMission(state, input);
  }
  if (state.outcome === "flying") throw new Error("Incomplete mission replay");
  return state;
}

const TICK_MS = 1000 / TICK_RATE;
const MAX_FRAME_MS = 250;

export function createFlightClock() {
  return { accumulatedMs: 0 };
}

/** Frame time controls only the delivery of ticks and visual interpolation. */
export function advanceFlightClock(
  clock: ReturnType<typeof createFlightClock>,
  elapsedMs: number,
  tick: () => boolean,
) {
  clock.accumulatedMs += Math.max(0, Math.min(elapsedMs, MAX_FRAME_MS));
  while (clock.accumulatedMs >= TICK_MS) {
    clock.accumulatedMs -= TICK_MS;
    if (!tick()) {
      clock.accumulatedMs = 0;
      return 1;
    }
  }
  return clock.accumulatedMs / TICK_MS;
}
