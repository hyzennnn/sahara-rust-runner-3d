export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type ObstacleKind = 'ramp' | 'barrel' | 'barricade';

export type WeatherMode = 'auto' | 'clear' | 'sandstorm' | 'night';

export type TimeOfDayPreset = 'sunset' | 'night' | 'noon';

export type VehicleId = 'buggy' | 'interceptor' | 'crusher';

export type PaintId = 'rusted_orange' | 'desert_camo' | 'matte_black' | 'scrap_silver';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type CameraMode = 'chase' | 'far' | 'hood';

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  tagline: string;
  // UI stat bars (0..100)
  topSpeedStat: number;
  accelStat: number;
  handlingStat: number;
  // Simulation multipliers
  maxSpeedMult: number;
  nitroMaxMult: number;
  accelMult: number;
  nitroAccelMult: number;
  handlingMult: number;
  jumpMult: number;
  nitroDrainMult: number;
  maxHull: number;
  enginePitchMult: number;
}

export interface PaintSpec {
  id: PaintId;
  name: string;
  swatchHex: string;
  tintHex: number;
  metalness: number;
  roughness: number;
}

export const VEHICLES: readonly VehicleSpec[] = [
  {
    id: 'buggy',
    name: 'Dune Buggy',
    tagline: 'Lightweight roll-cage jumper',
    topSpeedStat: 74,
    accelStat: 96,
    handlingStat: 95,
    maxSpeedMult: 0.94,
    nitroMaxMult: 1.0,
    accelMult: 1.24,
    nitroAccelMult: 1.12,
    handlingMult: 1.24,
    jumpMult: 1.24,
    nitroDrainMult: 1.0,
    maxHull: 4,
    enginePitchMult: 1.28,
  },
  {
    id: 'interceptor',
    name: 'V8 Interceptor',
    tagline: 'Supercharged desert muscle',
    topSpeedStat: 96,
    accelStat: 76,
    handlingStat: 74,
    maxSpeedMult: 1.1,
    nitroMaxMult: 1.08,
    accelMult: 1.0,
    nitroAccelMult: 1.02,
    handlingMult: 1.0,
    jumpMult: 1.0,
    nitroDrainMult: 1.0,
    maxHull: 5,
    enginePitchMult: 1.0,
  },
  {
    id: 'crusher',
    name: 'Sand Crusher',
    tagline: 'Armored nitro war rig',
    topSpeedStat: 72,
    accelStat: 66,
    handlingStat: 58,
    maxSpeedMult: 0.92,
    nitroMaxMult: 1.22,
    accelMult: 0.88,
    nitroAccelMult: 1.38,
    handlingMult: 0.86,
    jumpMult: 0.9,
    nitroDrainMult: 0.72,
    maxHull: 7,
    enginePitchMult: 0.76,
  },
];

export const PAINTS: readonly PaintSpec[] = [
  {
    id: 'rusted_orange',
    name: 'Rusted Orange',
    swatchHex: '#c95d22',
    tintHex: 0xd97336,
    metalness: 0.36,
    roughness: 0.66,
  },
  {
    id: 'desert_camo',
    name: 'Desert Camo',
    swatchHex: '#a78c5c',
    tintHex: 0xbca26f,
    metalness: 0.18,
    roughness: 0.82,
  },
  {
    id: 'matte_black',
    name: 'Matte Black',
    swatchHex: '#262423',
    tintHex: 0x353230,
    metalness: 0.24,
    roughness: 0.86,
  },
  {
    id: 'scrap_silver',
    name: 'Scrap Silver',
    swatchHex: '#a4aeb5',
    tintHex: 0xc2cbd2,
    metalness: 0.78,
    roughness: 0.34,
  },
];

export function getVehicleSpec(id: VehicleId): VehicleSpec {
  return VEHICLES.find((v) => v.id === id) ?? VEHICLES[1];
}

export function getPaintSpec(id: PaintId): PaintSpec {
  return PAINTS.find((p) => p.id === id) ?? PAINTS[0];
}

export interface RoadLayoutSample {
  centerX: number;
  slopeX: number; // dx/dz
  forkActive: boolean;
  forkCycleIndex: number;
  forkLocalZ: number; // 0..FORK_LENGTH inside active fork
  forkPlateau: number; // 0..1 smooth separation amount
  leftCenterX: number;
  rightCenterX: number;
  leftY: number;
  rightY: number;
  leftInTunnel: boolean;
  rightInTunnel: boolean;
  tunnelSide: -1 | 1; // -1 = left branch dips into tunnel, +1 = right branch
  halfWidth: number; // active half-width of main road or each fork branch
  dividerHalfWidth: number; // half-width of central canyon island when forkPlateau is wide
}

export interface EnvironmentState {
  cycleTime: number; // Seconds elapsed inside day/night cycle
  nightFactor: number; // 0 = day/sunset, 1 = full dark night
  noonFactor: number; // 0 = sunset/night, 1 = bright Sahara noon
  sunsetFactor: number; // 0..1 warm golden sunset weight
  sandstormIntensity: number; // 0 = clear, 1 = full howling sandstorm
  sandstormWarning: boolean; // True shortly before storm hits
  windForceX: number; // Lateral wind push applied during sandstorms
  phaseLabel: 'Golden Sunset' | 'Starry Night' | 'Sahara Noon' | 'Sandstorm';
}

export interface InputState {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  nitro: boolean;
}

export interface CarState {
  x: number;
  y: number;
  z: number; // Negative z moves forward along highway
  vx: number;
  vy: number;
  speed: number; // Forward speed in m/s (0 .. max)
  heading: number; // Visual yaw offset in radians
  steerAngle: number; // Front wheel steering angle in radians
  roll: number; // Suspension body roll
  pitch: number; // Acceleration/jump pitch
  wheelSpin: number; // Accumulated wheel rotation in radians
  grounded: boolean;
  airTime: number;
  drifting: boolean;
  sharpTurn: boolean;
  skidIntensity: number; // 0..1 drives skid marks + screech SFX
  nitroActive: boolean;
  wasThrottle: boolean;
  wasNitro: boolean;
  braking: boolean;
  nitro: number; // 0 .. 100
  hull: number; // 0 .. MAX_HULL
  invulnTimer: number;
  squashY: number;
  suspensionBounce: number; // Vertical visual spring displacement
  suspensionVel: number; // Spring velocity for bounce damping
  onRampId: number | null;
  launchCooldown: number; // Prevents re-sticking to ramp right after takeoff
  inTunnel: boolean; // True while driving inside underground desert bunker tunnel
  branchSide: -1 | 0 | 1; // -1 = left fork, 0 = main highway, 1 = right fork
  groundBaseY: number; // Surface road elevation underneath car (0 on surface, negative in tunnel)
}

export interface ObstacleData {
  id: number;
  kind: ObstacleKind;
  x: number;
  z: number;
  width: number;
  length: number;
  height: number;
  hit: boolean;
  nearMissed: boolean;
}

export interface RunStats {
  score: number;
  distanceMeters: number;
  bestScore: number;
  topSpeedKmh: number;
  jumps: number;
  nearMisses: number;
  crashes: number;
  speedKmh: number;
  nitro: number;
  hull: number;
  maxHull: number;
  gear: number;
  combo: number;
  comboTimer: number;
}

export interface StepEvents {
  jumped: boolean;
  landed: boolean;
  landImpact: number;
  crashed: boolean;
  crashKind: 'barrel' | 'barricade' | null;
  nearMiss: boolean;
  gameOver: boolean;
  airBonus: number;
  hitstop: number;
  trauma: number;
  blowOffPop: boolean; // Turbo blow-off / exhaust pop on throttle lift or nitro ignite
}

export interface SimConstants {
  ROAD_HALF_WIDTH: number;
  SHOULDER_MAX_X: number;
  MAX_SPEED_MS: number;
  NITRO_MAX_SPEED_MS: number;
  BASE_ACCEL: number;
  NITRO_ACCEL: number;
  BRAKE_DECEL: number;
  COAST_DECEL: number;
  REVERSE_MAX_MS: number;
  GRAVITY: number;
  NITRO_DRAIN_PER_SEC: number;
  NITRO_RECHARGE_PER_SEC: number;
  NITRO_DRIFT_BONUS_PER_SEC: number;
  MAX_HULL: number;
  CAR_HALF_WIDTH: number;
  CAR_HALF_LENGTH: number;
  INVULN_DURATION: number;
  KMH_PER_MS: number;
  RAMP_MIN_SPEED_MS: number;
  OPENING_SAFE_DISTANCE_M: number;
}

export const SIM: SimConstants = {
  ROAD_HALF_WIDTH: 7.5,
  SHOULDER_MAX_X: 11.4,
  MAX_SPEED_MS: 58, // ~209 km/h base top speed
  NITRO_MAX_SPEED_MS: 82, // ~295 km/h with nitro
  BASE_ACCEL: 24,
  NITRO_ACCEL: 46,
  BRAKE_DECEL: 38,
  COAST_DECEL: 9.5,
  REVERSE_MAX_MS: -14,
  GRAVITY: 28,
  NITRO_DRAIN_PER_SEC: 30,
  NITRO_RECHARGE_PER_SEC: 7.5,
  NITRO_DRIFT_BONUS_PER_SEC: 14,
  MAX_HULL: 5,
  CAR_HALF_WIDTH: 1.28,
  CAR_HALF_LENGTH: 2.35,
  INVULN_DURATION: 1.25,
  KMH_PER_MS: 3.6,
  RAMP_MIN_SPEED_MS: 14,
  OPENING_SAFE_DISTANCE_M: 95,
};

export const ROAD_CURVE = {
  FORK_START_Z: -145,
  FORK_CYCLE: 430,
  FORK_LENGTH: 224,
  MAIN_HALF_WIDTH: 7.5,
  BRANCH_HALF_WIDTH: 5.8,
  MAX_BRANCH_OFFSET: 13.8,
  TUNNEL_INNER_HALF_WIDTH: 7.2,
  TUNNEL_DEPTH: -10.0,
  TUNNEL_START_LOCAL: 18,
  TUNNEL_FLAT_START: 68,
  TUNNEL_FLAT_END: 156,
  TUNNEL_END_LOCAL: 206,
} as const;

export function createInitialCarState(vehicleId: VehicleId = 'interceptor'): CarState {
  const spec = getVehicleSpec(vehicleId);
  return {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    speed: 0,
    heading: 0,
    steerAngle: 0,
    roll: 0,
    pitch: 0,
    wheelSpin: 0,
    grounded: true,
    airTime: 0,
    drifting: false,
    sharpTurn: false,
    skidIntensity: 0,
    nitroActive: false,
    wasThrottle: false,
    wasNitro: false,
    braking: false,
    nitro: 100,
    hull: spec.maxHull,
    invulnTimer: 0,
    squashY: 1,
    suspensionBounce: 0,
    suspensionVel: 0,
    onRampId: null,
    launchCooldown: 0,
    inTunnel: false,
    branchSide: 0,
    groundBaseY: 0,
  };
}

export function createInitialEnvironment(): EnvironmentState {
  return {
    cycleTime: 0,
    nightFactor: 0,
    noonFactor: 0,
    sunsetFactor: 1,
    sandstormIntensity: 0,
    sandstormWarning: false,
    windForceX: 0,
    phaseLabel: 'Golden Sunset',
  };
}

export function createInitialStats(bestScore = 0, vehicleId: VehicleId = 'interceptor'): RunStats {
  const spec = getVehicleSpec(vehicleId);
  return {
    score: 0,
    distanceMeters: 0,
    bestScore,
    topSpeedKmh: 0,
    jumps: 0,
    nearMisses: 0,
    crashes: 0,
    speedKmh: 0,
    nitro: 100,
    hull: spec.maxHull,
    maxHull: spec.maxHull,
    gear: 1,
    combo: 1,
    comboTimer: 0,
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function computeGear(speedMs: number): number {
  const absSpeed = Math.abs(speedMs);
  if (speedMs < -0.5) return 0; // Reverse
  if (absSpeed < 10) return 1;
  if (absSpeed < 22) return 2;
  if (absSpeed < 35) return 3;
  if (absSpeed < 49) return 4;
  if (absSpeed < 64) return 5;
  return 6;
}

/**
 * Computes progressive difficulty factor in [0, 1] from distance traveled.
 * Opening ~150m is gentle so the player settles into the controls smoothly.
 */
export function computeDifficulty(distanceMeters: number): number {
  return clamp((distanceMeters - 80) / 2400, 0, 1);
}

/**
 * Deterministic-friendly road obstacle spacing given current distance.
 */
export function getSpawnIntervalMeters(distanceMeters: number): number {
  const d = computeDifficulty(distanceMeters);
  return 54 - d * 24; // 54m early -> 30m at high intensity
}

/**
 * Smoothly updates dynamic time-of-day (Golden Sunset -> Dark Starry Night -> Bright Sahara Noon)
 * and periodic Sandstorm weather, respecting manual WeatherMode overrides.
 */
export function stepEnvironment(
  env: EnvironmentState,
  mode: WeatherMode,
  rawDt: number,
  elapsedSec: number,
): void {
  const dt = clamp(rawDt, 0, 0.05);

  let targetNight = 0;
  let targetNoon = 0;
  let targetSunset = 1;
  let targetStorm = 0;
  let warning = false;

  if (mode === 'auto') {
    env.cycleTime = (env.cycleTime + dt) % 90; // 90s scenic full cycle
    const t = env.cycleTime;
    // 0..30s Golden Sunset -> 30..60s Starry Night -> 60..90s Bright Sahara Noon -> back to Sunset
    if (t < 30) {
      const f = clamp((t - 20) / 10, 0, 1);
      targetSunset = 1 - f;
      targetNight = f;
      targetNoon = 0;
    } else if (t < 60) {
      const f = clamp((t - 50) / 10, 0, 1);
      targetNight = 1 - f;
      targetNoon = f;
      targetSunset = 0;
    } else {
      const f = clamp((t - 80) / 10, 0, 1);
      targetNoon = 1 - f;
      targetSunset = f;
      targetNight = 0;
    }

    // Sandstorm event window: warns 22..26s, sweeps in 26..40s (and repeats around 72..86s)
    const mod = t % 48;
    if (mod >= 22 && mod < 26) {
      warning = true;
      targetStorm = 0.22 * ((mod - 22) / 4);
    } else if (mod >= 26 && mod < 40) {
      const bell = mod < 30 ? (mod - 26) / 4 : mod > 36 ? (40 - mod) / 4 : 1;
      targetStorm = clamp(bell, 0, 1);
      warning = mod < 28;
    }
  } else if (mode === 'clear') {
    targetSunset = 1;
    targetNight = 0;
    targetNoon = 0;
    targetStorm = 0;
  } else if (mode === 'sandstorm') {
    targetSunset = 0.9;
    targetNight = 0;
    targetNoon = 0.1;
    targetStorm = 1;
  } else if (mode === 'night') {
    targetSunset = 0;
    targetNight = 1;
    targetNoon = 0;
    targetStorm = 0;
  }

  const blendSpeed = mode === 'auto' ? 1.8 : 4.2;
  const stormSpeed = mode === 'auto' ? 1.6 : 4.4;
  env.nightFactor = damp(env.nightFactor, targetNight, blendSpeed, dt);
  env.noonFactor = damp(env.noonFactor, targetNoon, blendSpeed, dt);
  env.sunsetFactor = damp(env.sunsetFactor, targetSunset, blendSpeed, dt);
  env.sandstormIntensity = damp(env.sandstormIntensity, targetStorm, stormSpeed, dt);
  env.sandstormWarning = warning;

  // Gusting crosswind force during sandstorm
  if (env.sandstormIntensity > 0.05) {
    const gust = Math.sin(elapsedSec * 1.1) * 0.65 + Math.sin(elapsedSec * 2.7 + 1.4) * 0.35;
    env.windForceX = gust * env.sandstormIntensity * 4.6;
  } else {
    env.windForceX = 0;
  }

  if (env.sandstormIntensity > 0.45) {
    env.phaseLabel = 'Sandstorm';
  } else if (env.nightFactor > 0.5) {
    env.phaseLabel = 'Starry Night';
  } else if (env.noonFactor > 0.5) {
    env.phaseLabel = 'Sahara Noon';
  } else {
    env.phaseLabel = 'Golden Sunset';
  }
}

/**
 * Continuous procedural highway centerline using combined sin/cos waves.
 * Smoothly ramps from 0 at spawn (z = 0) so starting lines stay aligned.
 */
export function getRoadCenterX(z: number): number {
  if (z >= 0) return 0;
  const t = clamp(-z / 58, 0, 1);
  const intro = t * t * (3 - 2 * t);
  const raw =
    Math.sin(z * 0.0085) * 19 +
    Math.cos(z * 0.0048 + 0.55) * 12;
  return raw * intro;
}

export function getRoadSlopeX(z: number): number {
  const eps = 0.5;
  return (getRoadCenterX(z + eps) - getRoadCenterX(z - eps)) / (eps * 2);
}

/**
 * Evaluates full road geometry at world z: winding centerX, split fork branches,
 * underground tunnel dip elevation, and active divider half-width.
 */
export function sampleRoadLayout(z: number): RoadLayoutSample {
  const centerX = getRoadCenterX(z);
  const slopeX = getRoadSlopeX(z);
  const distPastFork = -z + ROAD_CURVE.FORK_START_Z; // positive once z < FORK_START_Z

  if (distPastFork < 0) {
    return {
      centerX,
      slopeX,
      forkActive: false,
      forkCycleIndex: -1,
      forkLocalZ: -1,
      forkPlateau: 0,
      leftCenterX: centerX,
      rightCenterX: centerX,
      leftY: 0,
      rightY: 0,
      leftInTunnel: false,
      rightInTunnel: false,
      tunnelSide: 1,
      halfWidth: ROAD_CURVE.MAIN_HALF_WIDTH,
      dividerHalfWidth: 0,
    };
  }

  const cycleIndex = Math.floor(distPastFork / ROAD_CURVE.FORK_CYCLE);
  const local = distPastFork - cycleIndex * ROAD_CURVE.FORK_CYCLE;
  const tunnelSide: -1 | 1 = cycleIndex % 2 === 0 ? 1 : -1;

  if (local > ROAD_CURVE.FORK_LENGTH) {
    return {
      centerX,
      slopeX,
      forkActive: false,
      forkCycleIndex: cycleIndex,
      forkLocalZ: local,
      forkPlateau: 0,
      leftCenterX: centerX,
      rightCenterX: centerX,
      leftY: 0,
      rightY: 0,
      leftInTunnel: false,
      rightInTunnel: false,
      tunnelSide,
      halfWidth: ROAD_CURVE.MAIN_HALF_WIDTH,
      dividerHalfWidth: 0,
    };
  }

  // Smooth plateau curve for branching apart and merging back together
  const u = clamp(local / ROAD_CURVE.FORK_LENGTH, 0, 1);
  const s = Math.sin(Math.PI * u);
  const plateau = clamp(s * 1.48, 0, 1);
  const smoothPlat = plateau * plateau * (3 - 2 * plateau);
  const branchOffset = smoothPlat * ROAD_CURVE.MAX_BRANCH_OFFSET;
  const halfWidth =
    ROAD_CURVE.MAIN_HALF_WIDTH +
    (ROAD_CURVE.BRANCH_HALF_WIDTH - ROAD_CURVE.MAIN_HALF_WIDTH) * smoothPlat;
  const dividerHalfWidth = Math.max(0, branchOffset - halfWidth - 0.5);

  // Smooth cosine underground tunnel vertical dip profile from y = 0 down to y = -10 and back up
  let tunnelDepth = 0;
  if (local >= ROAD_CURVE.TUNNEL_START_LOCAL && local <= ROAD_CURVE.TUNNEL_END_LOCAL) {
    if (local < ROAD_CURVE.TUNNEL_FLAT_START) {
      const f =
        (local - ROAD_CURVE.TUNNEL_START_LOCAL) /
        (ROAD_CURVE.TUNNEL_FLAT_START - ROAD_CURVE.TUNNEL_START_LOCAL);
      tunnelDepth = ROAD_CURVE.TUNNEL_DEPTH * (0.5 * (1 - Math.cos(Math.PI * f)));
    } else if (local <= ROAD_CURVE.TUNNEL_FLAT_END) {
      tunnelDepth = ROAD_CURVE.TUNNEL_DEPTH;
    } else {
      const f =
        (ROAD_CURVE.TUNNEL_END_LOCAL - local) /
        (ROAD_CURVE.TUNNEL_END_LOCAL - ROAD_CURVE.TUNNEL_FLAT_END);
      tunnelDepth = ROAD_CURVE.TUNNEL_DEPTH * (0.5 * (1 - Math.cos(Math.PI * f)));
    }
  }

  const inTunnelSpan =
    local >= ROAD_CURVE.TUNNEL_FLAT_START - 10 && local <= ROAD_CURVE.TUNNEL_FLAT_END + 10;

  return {
    centerX,
    slopeX,
    forkActive: smoothPlat > 0.04,
    forkCycleIndex: cycleIndex,
    forkLocalZ: local,
    forkPlateau: smoothPlat,
    leftCenterX: centerX - branchOffset,
    rightCenterX: centerX + branchOffset,
    leftY: tunnelSide === -1 ? tunnelDepth : 0,
    rightY: tunnelSide === 1 ? tunnelDepth : 0,
    leftInTunnel: tunnelSide === -1 && inTunnelSpan,
    rightInTunnel: tunnelSide === 1 && inTunnelSpan,
    tunnelSide,
    halfWidth,
    dividerHalfWidth,
  };
}

/**
 * Returns the surface elevation & branch metadata directly underneath world (x, z).
 */
export function sampleRoadSurfaceAt(
  x: number,
  z: number,
): { y: number; inTunnel: boolean; branchSide: -1 | 0 | 1; roadCenterX: number; halfWidth: number; offRoad: boolean } {
  const layout = sampleRoadLayout(z);
  if (!layout.forkActive) {
    const offRoad = Math.abs(x - layout.centerX) > layout.halfWidth;
    return {
      y: 0,
      inTunnel: false,
      branchSide: 0,
      roadCenterX: layout.centerX,
      halfWidth: layout.halfWidth,
      offRoad,
    };
  }
  const distLeft = Math.abs(x - layout.leftCenterX);
  const distRight = Math.abs(x - layout.rightCenterX);
  if (distLeft <= distRight) {
    return {
      y: layout.leftY,
      inTunnel: layout.leftInTunnel,
      branchSide: -1,
      roadCenterX: layout.leftCenterX,
      halfWidth: layout.halfWidth,
      offRoad: distLeft > layout.halfWidth,
    };
  }
  return {
    y: layout.rightY,
    inTunnel: layout.rightInTunnel,
    branchSide: 1,
    roadCenterX: layout.rightCenterX,
    halfWidth: layout.halfWidth,
    offRoad: distRight > layout.halfWidth,
  };
}

/**
 * Evaluates vertical elevation of road surface or ramp underneath (x, z).
 * Ramp low lip faces the approaching player (+Z side: o.z + o.length/2 => height = 0)
 * and climbs smoothly to the far launch lip (-Z side: o.z - o.length/2 => height = o.height).
 */
export function sampleRampHeight(
  x: number,
  z: number,
  carHalfWidth: number,
  obstacles: ObstacleData[],
): { height: number; slope: number; ramp: ObstacleData | null } {
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.kind !== 'ramp') continue;
    const dx = Math.abs(x - o.x);
    if (dx > o.width * 0.5 + carHalfWidth * 0.35) continue;
    // Low angled slope faces player (+Z) and rises toward far launch edge (-Z)
    const startZ = o.z + o.length * 0.5;
    const endZ = o.z - o.length * 0.5;
    if (z <= startZ && z >= endZ) {
      const t = clamp((startZ - z) / o.length, 0, 1);
      return {
        height: t * o.height,
        slope: o.height / o.length,
        ramp: o,
      };
    }
  }
  return { height: 0, slope: 0, ramp: null };
}

export function stepCarSimulation(
  car: CarState,
  stats: RunStats,
  input: InputState,
  obstacles: ObstacleData[],
  rawDt: number,
  windForceX = 0,
  vehicleId: VehicleId = 'interceptor',
): StepEvents {
  const dt = clamp(rawDt, 0, 0.05);
  const vSpec = getVehicleSpec(vehicleId);
  const events: StepEvents = {
    jumped: false,
    landed: false,
    landImpact: 0,
    crashed: false,
    crashKind: null,
    nearMiss: false,
    gameOver: false,
    airBonus: 0,
    hitstop: 0,
    trauma: 0,
    blowOffPop: false,
  };

  if (car.invulnTimer > 0) {
    car.invulnTimer = Math.max(0, car.invulnTimer - dt);
  }
  if (car.launchCooldown > 0) {
    car.launchCooldown = Math.max(0, car.launchCooldown - dt);
  }

  if (stats.comboTimer > 0) {
    stats.comboTimer = Math.max(0, stats.comboTimer - dt);
    if (stats.comboTimer === 0) {
      stats.combo = 1;
    }
  }

  const wantsNitro = input.nitro && car.nitro > 1 && input.throttle && !input.brake;
  // Detect turbo blow-off valve pop on throttle release at high speed OR nitro ignition!
  if ((wantsNitro && !car.wasNitro) || (!input.throttle && car.wasThrottle && car.speed > 26)) {
    events.blowOffPop = true;
  }
  car.wasThrottle = input.throttle;
  car.wasNitro = wantsNitro;

  car.nitroActive = wantsNitro;
  car.braking = input.brake || (input.handbrake && car.speed > 4);

  const preSurface = sampleRoadSurfaceAt(car.x, car.z);
  const offRoad = preSurface.offRoad;
  const baseTopSpeed = SIM.MAX_SPEED_MS * vSpec.maxSpeedMult;
  const nitroTopSpeed = SIM.NITRO_MAX_SPEED_MS * vSpec.nitroMaxMult;
  const maxSpeed = car.nitroActive
    ? nitroTopSpeed
    : offRoad
      ? baseTopSpeed * 0.78
      : baseTopSpeed;

  // Longitudinal speed update (ground control or mild air drag)
  if (car.grounded) {
    if (car.nitroActive) {
      car.speed += SIM.NITRO_ACCEL * vSpec.nitroAccelMult * dt;
      car.nitro = Math.max(0, car.nitro - SIM.NITRO_DRAIN_PER_SEC * vSpec.nitroDrainMult * dt);
    } else if (input.throttle) {
      const accelCurve = 1 - clamp(car.speed / (maxSpeed * 1.12), 0, 0.72);
      car.speed += SIM.BASE_ACCEL * vSpec.accelMult * (0.48 + accelCurve * 0.68) * dt;
    } else if (input.brake) {
      if (car.speed > 0.5) {
        car.speed -= SIM.BRAKE_DECEL * dt;
      } else {
        car.speed -= 16 * dt;
      }
    } else {
      const drag = offRoad ? SIM.COAST_DECEL * 1.65 : SIM.COAST_DECEL;
      if (car.speed > 0) {
        car.speed = Math.max(0, car.speed - drag * dt);
      } else if (car.speed < 0) {
        car.speed = Math.min(0, car.speed + drag * dt);
      }
    }

    if (input.handbrake && car.speed > 2) {
      car.speed = Math.max(0, car.speed - 12.5 * dt);
    }
  } else {
    // Smooth gentle air drag
    car.speed = Math.max(0, car.speed - 1.8 * dt);
    if (car.nitroActive) {
      car.nitro = Math.max(0, car.nitro - SIM.NITRO_DRAIN_PER_SEC * vSpec.nitroDrainMult * 0.6 * dt);
    }
  }

  car.speed = clamp(car.speed, SIM.REVERSE_MAX_MS, maxSpeed);
  if (!car.nitroActive && car.speed > baseTopSpeed && car.grounded) {
    car.speed = damp(car.speed, baseTopSpeed, 2.2, dt);
  }

  // Smooth steering interpolation & high lateral grip (controlled drift on Spacebar)
  const steerInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  car.steerAngle = damp(car.steerAngle, steerInput * 0.44, 12.5, dt);

  const speedFactor = clamp(Math.abs(car.speed) / 13, 0, 1);
  const reverseSign = car.speed >= -0.2 ? 1 : -1;
  const highSpeedSteerScale = 1 - clamp((Math.abs(car.speed) - 28) / 108, 0, 0.32);

  const isDrifting =
    car.grounded && input.handbrake && Math.abs(car.speed) > 12 && Math.abs(steerInput) > 0;
  const isSharpTurn =
    car.grounded && !isDrifting && Math.abs(car.speed) > 30 && Math.abs(steerInput) > 0 && Math.abs(car.vx) > 6;
  car.drifting = isDrifting;
  car.sharpTurn = isSharpTurn;

  if (car.grounded) {
    const lateralTarget =
      steerInput *
      reverseSign *
      (isDrifting ? 19.2 : 14.8) *
      vSpec.handlingMult *
      speedFactor *
      highSpeedSteerScale;
    // Strong lateral friction when gripping, silky slip angle when handbrake drifting!
    const grip = (isDrifting ? 3.8 : steerInput === 0 ? 15.5 : 12.5) * (0.75 + 0.25 * vSpec.handlingMult);
    car.vx = damp(car.vx, lateralTarget, grip, dt);
    // Apply subtle desert sandstorm crosswind sway (heavier vehicles resist wind better!)
    if (Math.abs(windForceX) > 0.01 && car.speed > 5) {
      const windResist = vehicleId === 'crusher' ? 0.55 : vehicleId === 'buggy' ? 1.1 : 0.8;
      car.vx += windForceX * (offRoad ? 1.1 : 0.72) * windResist * dt;
    }
    // Smooth skid intensity for tire marks + screech audio
    const targetSkid = isDrifting ? 1 : isSharpTurn ? 0.48 : 0;
    car.skidIntensity = damp(car.skidIntensity, targetSkid, 10, dt);
  } else {
    // Gentle mid-air course trim + wind push
    car.vx = damp(car.vx, steerInput * 5.2 * vSpec.handlingMult, 1.8, dt);
    car.vx += windForceX * 0.45 * dt;
    car.skidIntensity = damp(car.skidIntensity, 0, 12, dt);
  }

  // Nitro recharge (faster while drifting!)
  if (!car.nitroActive) {
    const speedBonus = clamp(car.speed / baseTopSpeed, 0, 1);
    const rechargeRate =
      SIM.NITRO_RECHARGE_PER_SEC * (0.45 + 0.55 * speedBonus) +
      (isDrifting ? SIM.NITRO_DRIFT_BONUS_PER_SEC : 0);
    car.nitro = Math.min(100, car.nitro + rechargeRate * dt);
  }

  // Integrate X / Z position along winding highway
  const prevZ = car.z;
  car.z -= car.speed * dt;
  const roadBefore = getRoadCenterX(prevZ);
  const roadAfter = getRoadCenterX(car.z);
  // Subtle road-following assist proportional to speed keeps winding curves exhilarating instead of fighting the player
  const curveShift = roadAfter - roadBefore;
  car.x += car.vx * dt + curveShift * 0.35;

  // Dynamic road-curve outer shoulder bounds + central fork canyon divider protection
  const layout = sampleRoadLayout(car.z);
  const outerMinX = layout.forkActive
    ? layout.leftCenterX - (layout.halfWidth + 2.8)
    : layout.centerX - SIM.SHOULDER_MAX_X;
  const outerMaxX = layout.forkActive
    ? layout.rightCenterX + (layout.halfWidth + 2.8)
    : layout.centerX + SIM.SHOULDER_MAX_X;

  if (car.x < outerMinX) {
    car.x = outerMinX;
    car.vx = Math.abs(car.vx) * 0.28 + 1.2;
    if (Math.abs(car.speed) > 10) {
      car.speed *= 0.96;
      events.trauma = Math.max(events.trauma, 0.14);
    }
  } else if (car.x > outerMaxX) {
    car.x = outerMaxX;
    car.vx = -Math.abs(car.vx) * 0.28 - 1.2;
    if (Math.abs(car.speed) > 10) {
      car.speed *= 0.96;
      events.trauma = Math.max(events.trauma, 0.14);
    }
  }

  // Softly guide car away from the central rock canyon divider between split forks
  if (layout.forkActive && layout.dividerHalfWidth > 0.35) {
    const dxCenter = car.x - layout.centerX;
    const minClear = layout.dividerHalfWidth + SIM.CAR_HALF_WIDTH * 0.65;
    if (Math.abs(dxCenter) < minClear) {
      const side = dxCenter >= 0 ? 1 : -1;
      car.x = layout.centerX + side * minClear;
      car.vx = side * Math.max(Math.abs(car.vx) * 0.35, 3.2);
      if (Math.abs(car.speed) > 12) {
        car.speed *= 0.94;
        events.trauma = Math.max(events.trauma, 0.22);
      }
    }
  }

  // Sample updated surface elevation (handles underground tunnel ramps seamlessly!)
  const surface = sampleRoadSurfaceAt(car.x, car.z);
  car.inTunnel = surface.inTunnel;
  car.branchSide = surface.branchSide;
  car.groundBaseY = surface.y;

  // Tunnel & trench concrete wall containment so player never clips out into mountain rock!
  if (surface.inTunnel || surface.y < -0.5) {
    const wallHalf = ROAD_CURVE.TUNNEL_INNER_HALF_WIDTH - SIM.CAR_HALF_WIDTH * 0.55;
    const minTX = surface.roadCenterX - wallHalf;
    const maxTX = surface.roadCenterX + wallHalf;
    if (car.x < minTX) {
      car.x = minTX;
      car.vx = Math.abs(car.vx) * 0.32 + 0.8;
      events.trauma = Math.max(events.trauma, 0.18);
    } else if (car.x > maxTX) {
      car.x = maxTX;
      car.vx = -Math.abs(car.vx) * 0.32 - 0.8;
      events.trauma = Math.max(events.trauma, 0.18);
    }
  }

  // Wheel rotation synced to distance traveled (never skating!)
  const wheelRadius = 0.56;
  car.wheelSpin += (car.speed * dt) / wheelRadius;

  // Second-order damped suspension bounce spring
  const springK = 140;
  const springD = 12;
  const springAcc = -springK * car.suspensionBounce - springD * car.suspensionVel;
  car.suspensionVel += springAcc * dt;
  car.suspensionBounce += car.suspensionVel * dt;

  // Ramp surface elevation & smooth airborne physics (relative to active groundBaseY!)
  const rampSample =
    car.launchCooldown <= 0
      ? sampleRampHeight(car.x, car.z, SIM.CAR_HALF_WIDTH, obstacles)
      : { height: 0, slope: 0, ramp: null };
  const prevRampSample = sampleRampHeight(car.x, prevZ, SIM.CAR_HALF_WIDTH, obstacles);

  if (car.grounded) {
    if (rampSample.ramp) {
      // Smoothly climb the low angled slope facing us
      car.y = car.groundBaseY + rampSample.height;
      car.onRampId = rampSample.ramp.id;
      const targetPitch = Math.atan(rampSample.slope) * 1.05;
      car.pitch = damp(car.pitch, targetPitch, 20, dt);

      // Launch cleanly as soon as we crest the high lip (very near endZ)
      const endZ = rampSample.ramp.z - rampSample.ramp.length * 0.5;
      if (car.z - endZ < 0.75 && car.speed >= SIM.RAMP_MIN_SPEED_MS) {
        const launchVy = clamp(car.speed * rampSample.slope * 1.48 * vSpec.jumpMult, 9.5, 22.0);
        car.vy = launchVy;
        car.grounded = false;
        car.airTime = 0;
        car.onRampId = null;
        car.launchCooldown = 0.25;
        car.squashY = 1.1;
        car.suspensionVel = 1.8;
        events.jumped = true;
        events.trauma = Math.max(events.trauma, 0.2);
      }
    } else if (car.onRampId !== null && prevRampSample.ramp && car.speed >= SIM.RAMP_MIN_SPEED_MS) {
      // Fallback edge trigger if car crossed full lip inside a single frame
      const launchVy = clamp(car.speed * prevRampSample.slope * 1.48 * vSpec.jumpMult, 9.5, 22.0);
      car.vy = launchVy;
      car.grounded = false;
      car.airTime = 0;
      car.onRampId = null;
      car.launchCooldown = 0.25;
      car.squashY = 1.1;
      car.suspensionVel = 1.8;
      events.jumped = true;
      events.trauma = Math.max(events.trauma, 0.2);
    } else {
      car.onRampId = null;
      const prevSurface = sampleRoadSurfaceAt(car.x, prevZ);
      const slopeY = clamp((surface.y - prevSurface.y) / Math.max(0.1, Math.abs(car.z - prevZ)), -0.25, 0.25);
      car.y = damp(car.y, car.groundBaseY, 18, dt);
      // Weight transfer pitch + tunnel ramp incline pitch
      const accelPitch = car.nitroActive
        ? 0.068
        : input.throttle
          ? 0.036
          : car.braking
            ? -0.068
            : 0;
      const offRoadBounce = offRoad && car.speed > 8 ? Math.sin(car.z * 0.65) * 0.018 : 0;
      car.pitch = damp(car.pitch, accelPitch + offRoadBounce + slopeY * 0.72, 10, dt);
    }
  } else {
    car.airTime += dt;
    car.vy -= SIM.GRAVITY * dt;
    car.y += car.vy * dt;
    // Nose arcs up on ascent and gracefully levels/dips toward descent
    const airPitch = clamp(car.vy * 0.026, -0.3, 0.36);
    car.pitch = damp(car.pitch, airPitch, 6.5, dt);

    const floorY = car.groundBaseY + (rampSample.ramp ? rampSample.height : 0);
    if (car.y <= floorY && car.vy <= 0) {
      const impact = clamp(Math.abs(car.vy) / 18, 0.22, 1);
      car.y = floorY;
      car.vy = 0;
      car.grounded = true;
      car.squashY = 1 - impact * 0.14;
      car.suspensionVel = -3.8 * impact; // Juicy suspension dip & rebound!
      events.landed = true;
      events.landImpact = impact;
      events.trauma = Math.max(events.trauma, 0.32 * impact);
      if (car.airTime >= 0.35) {
        const bonus = Math.round(150 + car.airTime * 190) * stats.combo;
        events.airBonus = bonus;
        stats.score += bonus;
        stats.jumps += 1;
        stats.combo = Math.min(5, stats.combo + 1);
        stats.comboTimer = 4.2;
      }
      car.airTime = 0;
    }
  }

  // Body roll & yaw heading synced to road tangent + lateral steering
  const roadYaw = Math.atan(-layout.slopeX);
  const targetHeading = clamp(roadYaw * 0.7 - car.vx * (isDrifting ? 0.029 : 0.013), -0.68, 0.68);
  car.heading = damp(car.heading, targetHeading, isDrifting ? 7.5 : 10.5, dt);
  const targetRoll = clamp(
    car.vx * 0.0105 + (offRoad ? Math.sin(car.z * 1.1) * 0.018 : 0),
    -0.16,
    0.16,
  );
  car.roll = damp(car.roll, targetRoll, 9.5, dt);
  car.squashY = damp(car.squashY, 1, 10, dt);

  // Distance & score accumulation
  const forwardDelta = Math.max(0, -car.z + prevZ);
  stats.distanceMeters += forwardDelta;
  const speedBonusMult = car.nitroActive ? 1.85 : isDrifting ? 1.45 : car.inTunnel ? 1.35 : 1;
  stats.score += forwardDelta * 1.15 * speedBonusMult * stats.combo;

  const speedKmh = Math.max(0, Math.round(Math.abs(car.speed) * SIM.KMH_PER_MS));
  stats.speedKmh = speedKmh;
  if (speedKmh > stats.topSpeedKmh) {
    stats.topSpeedKmh = speedKmh;
  }
  stats.gear = computeGear(car.speed);

  // Obstacle collision & near-miss detection (elevation-aware for tunnels!)
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.kind === 'ramp' || o.hit) continue;

    const dx = Math.abs(car.x - o.x);
    const dz = Math.abs(car.z - o.z);
    const hitHalfX = o.width * 0.5 + SIM.CAR_HALF_WIDTH * 0.72;
    const hitHalfZ = o.length * 0.5 + SIM.CAR_HALF_LENGTH * 0.72;

    if (dx <= hitHalfX && dz <= hitHalfZ && car.y < car.groundBaseY + o.height + 0.35) {
      o.hit = true;
      if (car.invulnTimer <= 0) {
        car.hull = Math.max(0, car.hull - 1);
        car.invulnTimer = SIM.INVULN_DURATION;
        car.speed = Math.max(8, car.speed * (o.kind === 'barricade' ? 0.42 : 0.62));
        car.vx += (car.x >= o.x ? 1 : -1) * 7.5;
        car.suspensionVel = -2.6;
        stats.crashes += 1;
        stats.combo = 1;
        stats.comboTimer = 0;
        events.crashed = true;
        events.crashKind = o.kind;
        events.hitstop = o.kind === 'barricade' ? 0.065 : 0.04;
        events.trauma = o.kind === 'barricade' ? 0.72 : 0.52;
        if (car.hull <= 0) {
          events.gameOver = true;
        }
      } else {
        events.trauma = Math.max(events.trauma, 0.25);
      }
    } else if (
      !o.nearMissed &&
      car.z < o.z - 1.5 &&
      car.speed > 18 &&
      dx > hitHalfX &&
      dx <= hitHalfX + 2.15
    ) {
      o.nearMissed = true;
      stats.nearMisses += 1;
      stats.score += 100 * stats.combo;
      stats.nitro = Math.min(100, stats.nitro + 8);
      stats.combo = Math.min(5, stats.combo + 1);
      stats.comboTimer = 3.8;
      events.nearMiss = true;
    }
  }

  stats.nitro = Math.round(car.nitro);
  stats.hull = car.hull;
  if (Math.round(stats.score) > stats.bestScore) {
    stats.bestScore = Math.round(stats.score);
  }

  return events;
}
