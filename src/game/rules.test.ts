import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SIM,
  computeDifficulty,
  computeGear,
  createInitialCarState,
  createInitialStats,
  sampleRampHeight,
  stepCarSimulation,
  type InputState,
  type ObstacleData,
} from './rules';

const idleInput: InputState = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  handbrake: false,
  nitro: false,
};

test('car survives idle opening seconds without damage or NaN values', () => {
  const car = createInitialCarState();
  const stats = createInitialStats(0);
  for (let i = 0; i < 120; i++) {
    stepCarSimulation(car, stats, idleInput, [], 1 / 60);
  }
  assert.equal(car.hull, SIM.MAX_HULL);
  assert.equal(Number.isFinite(car.x), true);
  assert.equal(Number.isFinite(car.z), true);
  assert.equal(stats.speedKmh, 0);
});

test('throttle accelerates and nitro exceeds base top speed while draining nitro', () => {
  const car = createInitialCarState();
  const stats = createInitialStats(0);
  const driveInput: InputState = { ...idleInput, throttle: true };

  for (let i = 0; i < 180; i++) {
    stepCarSimulation(car, stats, driveInput, [], 1 / 60);
  }
  assert.ok(car.speed > 45, `Expected brisk speed, got ${car.speed}`);
  assert.ok(stats.distanceMeters > 90);
  const baseSpeed = car.speed;

  const nitroBefore = car.nitro;
  const nitroInput: InputState = { ...idleInput, throttle: true, nitro: true };
  for (let i = 0; i < 60; i++) {
    stepCarSimulation(car, stats, nitroInput, [], 1 / 60);
  }
  assert.ok(car.speed > baseSpeed, 'Nitro must boost speed beyond base cruise');
  assert.ok(car.nitro < nitroBefore, 'Nitro must drain while active');
});

test('steering clamps car within highway shoulder bounds', async () => {
  const { sampleRoadLayout } = await import('./rules');
  const car = createInitialCarState();
  const stats = createInitialStats(0);
  const steerRight: InputState = { ...idleInput, throttle: true, right: true };
  for (let i = 0; i < 300; i++) {
    stepCarSimulation(car, stats, steerRight, [], 1 / 60);
  }
  const layout = sampleRoadLayout(car.z);
  const outerRight = layout.forkActive
    ? layout.rightCenterX + layout.halfWidth + 1.25
    : layout.centerX + SIM.SHOULDER_MAX_X;
  assert.ok(
    car.x <= outerRight + 0.01,
    `Expected car.x (${car.x}) <= outerRight (${outerRight}) at z=${car.z}`,
  );
  assert.ok(car.x > layout.centerX);
});

test('driving up and off a ramp launches the car airborne and awards jump bonus', () => {
  const car = createInitialCarState();
  const stats = createInitialStats(0);
  car.speed = 38;
  car.z = -10;

  const ramp: ObstacleData = {
    id: 42,
    kind: 'ramp',
    x: 0,
    z: -24,
    width: 4.4,
    length: 8.5,
    height: 2.35,
    hit: false,
    nearMissed: false,
  };

  assert.ok(sampleRampHeight(0, -24, SIM.CAR_HALF_WIDTH, [ramp]).height > 0);

  let jumped = false;
  let landed = false;
  let airBonus = 0;
  const drive: InputState = { ...idleInput, throttle: true };

  for (let i = 0; i < 200; i++) {
    const ev = stepCarSimulation(car, stats, drive, [ramp], 1 / 60);
    if (ev.jumped) jumped = true;
    if (ev.landed) {
      landed = true;
      airBonus = ev.airBonus;
      break;
    }
  }

  assert.equal(jumped, true, 'Car should launch off ramp lip');
  assert.equal(landed, true, 'Car should land back on highway');
  assert.ok(airBonus > 0, 'Long ramp jump should grant bonus score');
  assert.equal(stats.jumps, 1);
});

test('crashing into barrels and barricades reduces hull to game over', () => {
  const car = createInitialCarState();
  const stats = createInitialStats(0);
  car.speed = 32;

  let gameOverTriggered = false;
  for (let k = 0; k < SIM.MAX_HULL; k++) {
    car.invulnTimer = 0;
    const barrel: ObstacleData = {
      id: k + 1,
      kind: k % 2 === 0 ? 'barrel' : 'barricade',
      x: 0,
      z: car.z - 0.5,
      width: 2.2,
      length: 1.6,
      height: 1.4,
      hit: false,
      nearMissed: false,
    };
    const ev = stepCarSimulation(car, stats, idleInput, [barrel], 1 / 60);
    assert.equal(ev.crashed, true);
    if (ev.gameOver) gameOverTriggered = true;
  }

  assert.equal(car.hull, 0);
  assert.equal(gameOverTriggered, true);
  assert.equal(stats.crashes, SIM.MAX_HULL);
});

test('difficulty and gear helpers stay bounded', () => {
  assert.equal(computeDifficulty(0), 0);
  assert.equal(computeDifficulty(5000), 1);
  assert.equal(computeGear(-5), 0);
  assert.equal(computeGear(5), 1);
  assert.equal(computeGear(70), 6);
});

test('ramp low edge faces player (+Z) and climbs smoothly to high launch edge (-Z)', () => {
  const ramp: ObstacleData = {
    id: 99,
    kind: 'ramp',
    x: 0,
    z: -40,
    width: 4.4,
    length: 8.5,
    height: 2.35,
    hit: false,
    nearMissed: false,
  };
  const nearEntry = sampleRampHeight(0, -35.8, SIM.CAR_HALF_WIDTH, [ramp]);
  const mid = sampleRampHeight(0, -40, SIM.CAR_HALF_WIDTH, [ramp]);
  const farLip = sampleRampHeight(0, -44.2, SIM.CAR_HALF_WIDTH, [ramp]);
  assert.ok(nearEntry.height < 0.2, `Expected low entry lip near player, got ${nearEntry.height}`);
  assert.ok(mid.height > nearEntry.height && mid.height < farLip.height);
  assert.ok(farLip.height > 2.1, `Expected high launch lip at far edge, got ${farLip.height}`);
});

test('dynamic weather modes transition cleanly and sandstorm applies wind force', async () => {
  const { createInitialEnvironment, stepEnvironment } = await import('./rules');
  const env = createInitialEnvironment();
  for (let i = 0; i < 80; i++) {
    stepEnvironment(env, 'sandstorm', 0.05, i * 0.05);
  }
  assert.ok(env.sandstormIntensity > 0.8);
  assert.equal(env.phaseLabel, 'Sandstorm');
  assert.ok(Math.abs(env.windForceX) > 0.01);

  for (let i = 0; i < 80; i++) {
    stepEnvironment(env, 'night', 0.05, i * 0.05);
  }
  assert.ok(env.nightFactor > 0.8);
  assert.equal(env.phaseLabel, 'Starry Night');
});

test('turbo blow-off pop triggers on nitro ignition and throttle lift', () => {
  const car = createInitialCarState();
  const stats = createInitialStats(0);
  car.speed = 34;
  car.wasThrottle = true;

  const ignite = stepCarSimulation(
    car,
    stats,
    { ...idleInput, throttle: true, nitro: true },
    [],
    1 / 60,
  );
  assert.equal(ignite.blowOffPop, true);

  const lift = stepCarSimulation(car, stats, idleInput, [], 1 / 60);
  assert.equal(lift.blowOffPop, true);
});

test('winding road starts straight at spawn and curves both left and right over distance', async () => {
  const { getRoadCenterX } = await import('./rules');
  assert.equal(getRoadCenterX(0), 0);
  let minX = 0;
  let maxX = 0;
  for (let z = 0; z >= -800; z -= 10) {
    const cx = getRoadCenterX(z);
    minX = Math.min(minX, cx);
    maxX = Math.max(maxX, cx);
  }
  assert.ok(minX < -10 && maxX > 10, `Expected highway to wind both ways, got [${minX}, ${maxX}]`);
});

test('split fork branches separate around central divider, tunnel dips underground, and merges cleanly', async () => {
  const { ROAD_CURVE, sampleRoadLayout, sampleRoadSurfaceAt } = await import('./rules');
  const midForkZ = ROAD_CURVE.FORK_START_Z - Math.round(ROAD_CURVE.FORK_LENGTH / 2); // exact middle of first fork (local = 112)
  const mid = sampleRoadLayout(midForkZ);
  assert.equal(mid.forkActive, true);
  assert.ok(mid.rightCenterX - mid.leftCenterX > 22, 'Branches must split widely apart for mountain mass');
  assert.ok(mid.dividerHalfWidth > 6, 'Central divider must exist at fork midpoint');

  // Cycle 0 puts tunnel on right branch (+1) at full -10m depth
  assert.equal(mid.rightInTunnel, true);
  assert.equal(mid.leftInTunnel, false);
  assert.ok(Math.abs(mid.rightY - ROAD_CURVE.TUNNEL_DEPTH) < 0.01, `Expected deep tunnel y=-10, got ${mid.rightY}`);
  assert.equal(mid.leftY, 0);

  // Smooth cosine ramp check halfway down entrance
  const entryHalfZ =
    ROAD_CURVE.FORK_START_Z - (ROAD_CURVE.TUNNEL_START_LOCAL + ROAD_CURVE.TUNNEL_FLAT_START) / 2;
  const entryHalf = sampleRoadLayout(entryHalfZ);
  assert.ok(Math.abs(entryHalf.rightY - ROAD_CURVE.TUNNEL_DEPTH * 0.5) < 0.05, 'Cosine ramp midpoint must be y=-5');

  const surf = sampleRoadSurfaceAt(mid.rightCenterX, midForkZ);
  assert.equal(surf.inTunnel, true);
  assert.ok(surf.y <= -9.9);

  // Beyond fork length, road smoothly merges back into a single main highway at y = 0
  const merged = sampleRoadLayout(ROAD_CURVE.FORK_START_Z - ROAD_CURVE.FORK_LENGTH - 15);
  assert.equal(merged.forkActive, false);
  assert.equal(merged.leftY, 0);
  assert.equal(merged.rightY, 0);
});

test('distinct vehicles apply distinct top speed, acceleration, handling, and durability specs', async () => {
  const { getVehicleSpec } = await import('./rules');
  const buggy = getVehicleSpec('buggy');
  const interceptor = getVehicleSpec('interceptor');
  const crusher = getVehicleSpec('crusher');

  assert.ok(buggy.accelMult > interceptor.accelMult);
  assert.ok(buggy.handlingMult > interceptor.handlingMult);
  assert.ok(interceptor.maxSpeedMult > buggy.maxSpeedMult);
  assert.ok(crusher.maxHull > interceptor.maxHull);
  assert.ok(crusher.nitroDrainMult < interceptor.nitroDrainMult);
});
