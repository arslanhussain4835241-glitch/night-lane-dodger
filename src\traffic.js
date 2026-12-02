import {
  PLAYER_CONFIG,
  TRAFFIC_COLORS,
  TRAFFIC_CONFIG,
  VEHICLE_DESIGNS,
  WORLD,
} from './config.js';

let nextVehicleId = 1;

/**
 * Generates a wave of 1-3 oncoming vehicles while guaranteeing at least one
 * reachable safe lane based on the player's current/target lane and timing.
 */
export function generateTrafficWave({
  playerLane,
  playerY,
  roadSpeed,
  difficultyFactor,
  existingCars,
  playerSafeStreak = 0,
  rng = Math.random,
}) {
  const spawnY = TRAFFIC_CONFIG.SPAWN_Y;
  const maxApproachSpeed =
    roadSpeed * TRAFFIC_CONFIG.TRAFFIC_WORLD_RATIO * TRAFFIC_CONFIG.MAX_SPEED_VARIATION * 1.1;

  const dangerY = playerY - PLAYER_CONFIG.HEIGHT * 0.5 - 56;
  const travelDist = Math.max(240, dangerY - spawnY);
  const minArrivalTime = travelDist / Math.max(220, maxApproachSpeed);

  // Earliest time an existing car in playerLane threatens the player
  let playerLaneThreatTime = Infinity;
  for (const car of existingCars) {
    if (car.lane !== playerLane) continue;
    const carBottom = car.y + car.height * 0.5;
    const carTop = car.y - car.height * 0.5;
    if (carTop > playerY + PLAYER_CONFIG.HEIGHT * 0.5 + 12) continue;
    const tHit = Math.max(
      0,
      (playerY - PLAYER_CONFIG.HEIGHT * 0.5 - 12 - carBottom) / Math.max(120, car.speed)
    );
    if (tHit < playerLaneThreatTime) playerLaneThreatTime = tHit;
  }

  // Determine which lanes are physically reachable from playerLane before the wave arrives
  const reachableLanes = [];
  for (let lane = 0; lane < WORLD.LANE_COUNT; lane += 1) {
    const laneDelta = Math.abs(lane - playerLane);
    const switchDuration = laneDelta * PLAYER_CONFIG.LANE_SWITCH_DURATION;
    const timeNeeded = switchDuration + TRAFFIC_CONFIG.SAFE_REACTION_BUFFER;

    if (timeNeeded > minArrivalTime) {
      continue;
    }

    const laneCars = existingCars.filter((car) => car.lane === lane);
    const playerZoneTop = playerY - PLAYER_CONFIG.HEIGHT * 0.5 - 28;
    const playerZoneBot = playerY + PLAYER_CONFIG.HEIGHT * 0.5 + 20;

    // Option A: lane is clear across [switchDuration, minArrivalTime]
    const clearImmediate = !laneCars.some((car) => {
      const top0 = car.y - car.height * 0.5;
      const bot0 = car.y + car.height * 0.5;
      const topAtArr = top0 + car.speed * minArrivalTime;
      const botAtSwitch = bot0 + car.speed * switchDuration;
      return botAtSwitch >= playerZoneTop && topAtArr <= playerZoneBot;
    });

    // Option B (for non-current lanes): wait for passing traffic to clear, then dodge before new wave
    let clearAfterPass = false;
    if (!clearImmediate && lane !== playerLane) {
      let waitUntil = 0;
      for (const car of laneCars) {
        const top0 = car.y - car.height * 0.5;
        const bot0 = car.y + car.height * 0.5;
        if (top0 > playerZoneBot) continue; // already passed behind player
        const tEnter = (playerZoneTop - bot0) / Math.max(120, car.speed);
        if (tEnter <= minArrivalTime) {
          const tExit = (playerZoneBot - top0) / Math.max(120, car.speed);
          if (tExit > waitUntil) waitUntil = tExit;
        }
      }
      const finishTime = waitUntil + switchDuration;
      if (
        finishTime + TRAFFIC_CONFIG.SAFE_REACTION_BUFFER <= minArrivalTime &&
        finishTime < playerLaneThreatTime - 0.04
      ) {
        const blockedAfterWait = laneCars.some((car) => {
          const topAtFinish = car.y - car.height * 0.5 + car.speed * finishTime;
          const botAtArr = car.y + car.height * 0.5 + car.speed * minArrivalTime;
          return botAtArr >= playerZoneTop && topAtFinish <= playerZoneBot;
        });
        clearAfterPass = !blockedAfterWait;
      }
    }

    if (clearImmediate || clearAfterPass) {
      reachableLanes.push(lane);
    }
  }

  // Fallback: if traffic timing is tight, keep the player's current or nearest adjacent lane open
  if (reachableLanes.length === 0) {
    reachableLanes.push(Math.max(0, Math.min(WORLD.LANE_COUNT - 1, playerLane)));
  }

  // Anti-tunneling: if the player has already been spared in playerLane, prefer forcing a lane change
  const altReachable = reachableLanes.filter((lane) => lane !== playerLane);
  const safePool =
    playerSafeStreak >= 1 && altReachable.length > 0 ? altReachable : reachableLanes;

  // Pick one guaranteed reachable safe lane first
  const guaranteedSafeLane = safePool[Math.floor(rng() * safePool.length)];

  // If stuck sparing playerLane consecutively because all other lanes are packed, leave an
  // adjacent lane un-refilled so it clears out for the next wave instead of forming a tunnel.
  const clearingAdjacent =
    playerSafeStreak >= 1 && altReachable.length === 0 && guaranteedSafeLane === playerLane;

  // Candidate lanes for oncoming cars exclude the guaranteed safe lane and congested lanes near spawn
  const candidateLanes = [];
  for (let lane = 0; lane < WORLD.LANE_COUNT; lane += 1) {
    if (lane === guaranteedSafeLane) continue;
    if (clearingAdjacent && Math.abs(lane - playerLane) === 1) continue;
    const tooCloseToExisting = existingCars.some(
      (car) => car.lane === lane && car.y < spawnY + TRAFFIC_CONFIG.MIN_SAME_LANE_HEADWAY
    );
    if (!tooCloseToExisting) {
      candidateLanes.push(lane);
    }
  }

  if (candidateLanes.length === 0) {
    return { cars: [], safeLane: guaranteedSafeLane };
  }

  // Shuffle candidate lanes
  for (let i = candidateLanes.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [candidateLanes[i], candidateLanes[j]] = [candidateLanes[j], candidateLanes[i]];
  }

  // Choose 1-3 cars per wave, biased gently upward as difficulty grows
  const r = rng();
  const threeCarChance = 0.16 + difficultyFactor * 0.28;
  const twoCarChance = 0.44 + difficultyFactor * 0.12;
  let desiredCount = 1;
  if (r < threeCarChance) {
    desiredCount = 3;
  } else if (r < threeCarChance + twoCarChance) {
    desiredCount = 2;
  }
  if (clearingAdjacent) {
    desiredCount = Math.min(desiredCount, 1);
  }

  const spawnCount = Math.min(desiredCount, candidateLanes.length, 3);
  const chosenLanes = candidateLanes.slice(0, spawnCount);

  const cars = chosenLanes.map((lane) => {
    const design = VEHICLE_DESIGNS[Math.floor(rng() * VEHICLE_DESIGNS.length)];
    const color = TRAFFIC_COLORS[Math.floor(rng() * TRAFFIC_COLORS.length)];
    const variation =
      TRAFFIC_CONFIG.MIN_SPEED_VARIATION +
      rng() * (TRAFFIC_CONFIG.MAX_SPEED_VARIATION - TRAFFIC_CONFIG.MIN_SPEED_VARIATION);

    let speed = roadSpeed * TRAFFIC_CONFIG.TRAFFIC_WORLD_RATIO * design.speedBias * variation;

    // Prevent a faster spawned car from overtaking a slower car directly ahead in the same lane
    const aheadInLane = existingCars
      .filter((car) => car.lane === lane && car.y > spawnY)
      .sort((a, b) => a.y - b.y)[0];

    if (aheadInLane && speed > aheadInLane.speed * 0.96) {
      speed = aheadInLane.speed * 0.96;
    }

    return {
      id: nextVehicleId++,
      lane,
      x: WORLD.LANE_CENTERS[lane],
      y: spawnY - rng() * 34, // subtle vertical stagger so waves feel organic
      width: design.width,
      height: design.height,
      hitboxX: design.hitboxX,
      hitboxY: design.hitboxY,
      designId: design.id,
      label: design.label,
      color,
      speed,
      nearMissAwarded: false,
      wasDangerous: false,
    };
  });

  return { cars, safeLane: guaranteedSafeLane };
}
