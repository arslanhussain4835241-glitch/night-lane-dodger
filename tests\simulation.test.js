import test from 'node:test';
import assert from 'node:assert/strict';

import { PLAYER_CONFIG, SPEED_CONFIG, TRAFFIC_CONFIG, WORLD } from '../src/config.js';
import { PersistenceManager, sanitizeSaveData } from '../src/storage.js';
import { generateTrafficWave } from '../src/traffic.js';
import { GAME_STATES, GameSimulation } from '../src/simulation.js';

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, val) {
      store.set(key, String(val));
    },
  };
}

test('sanitizeSaveData safely handles malformed, negative, and missing values', () => {
  const corrupted = sanitizeSaveData({
    bestScore: -500,
    totalRuns: 'not-a-number',
    achievements: { roadRunner: 1, firstDrive: null },
    settings: { muted: 'yes', musicEnabled: false },
  });
  assert.equal(corrupted.bestScore, 0);
  assert.equal(corrupted.totalRuns, 0);
  assert.equal(corrupted.achievements.roadRunner, true);
  assert.equal(corrupted.achievements.firstDrive, false);
  assert.equal(corrupted.settings.muted, false);
  assert.equal(corrupted.settings.musicEnabled, false);
});

test('PersistenceManager recovers cleanly when storage throws or contains invalid JSON', () => {
  const brokenStorage = {
    getItem() {
      return '{bad-json';
    },
    setItem() {
      throw new Error('QuotaExceeded');
    },
  };
  const pm = new PersistenceManager(brokenStorage);
  assert.equal(pm.getBestScore(), 0);
  assert.equal(pm.updateBestScore(420), true);
  assert.equal(pm.getBestScore(), 420);
});

test('generateTrafficWave spawns 1-3 non-red cars and always leaves a reachable safe lane', () => {
  for (let trial = 0; trial < 200; trial += 1) {
    const playerLane = trial % WORLD.LANE_COUNT;
    const wave = generateTrafficWave({
      playerLane,
      playerY: PLAYER_CONFIG.BASE_Y,
      roadSpeed: 420,
      difficultyFactor: (trial % 10) / 10,
      existingCars: [],
      rng: Math.random,
    });

    assert.ok(wave.cars.length >= 1 && wave.cars.length <= 3, 'Wave must have 1-3 cars');
    const occupiedLanes = new Set(wave.cars.map((c) => c.lane));
    assert.equal(occupiedLanes.size, wave.cars.length, 'No two cars in same wave share a lane');
    assert.ok(!occupiedLanes.has(wave.safeLane), 'Guaranteed safe lane must be unoccupied');

    // Verify safe lane is physically reachable before wave arrives
    const minArrivalTime =
      (PLAYER_CONFIG.BASE_Y - PLAYER_CONFIG.HEIGHT * 0.5 - 56 - TRAFFIC_CONFIG.SPAWN_Y) /
      (420 * TRAFFIC_CONFIG.TRAFFIC_WORLD_RATIO * TRAFFIC_CONFIG.MAX_SPEED_VARIATION * 1.1);
    const timeNeeded =
      Math.abs(wave.safeLane - playerLane) * PLAYER_CONFIG.LANE_SWITCH_DURATION +
      TRAFFIC_CONFIG.SAFE_REACTION_BUFFER;
    assert.ok(timeNeeded <= minArrivalTime + 1e-6, 'Safe lane must be reachable in time');

    for (const car of wave.cars) {
      assert.notEqual(car.color.id, 'red');
      assert.notEqual(car.color.body.toLowerCase(), PLAYER_CONFIG.COLOR_PRIMARY.toLowerCase());
    }
  }
});

test('GameSimulation enforces pause/resume, steering boundaries, and manual speed limits', () => {
  const pm = new PersistenceManager(createMemoryStorage());
  const sim = new GameSimulation({ persistence: pm });

  sim.startRun();
  assert.equal(sim.state, GAME_STATES.PLAYING);
  assert.equal(sim.player.targetLane, PLAYER_CONFIG.START_LANE);

  // Steer left to lane 0, cannot go below 0
  assert.equal(sim.steer(-1), true);
  assert.equal(sim.player.targetLane, 0);
  assert.equal(sim.steer(-1), false);

  // Pause freezes score & traffic (test before traffic arrives)
  const scoreBeforePause = sim.score;
  assert.equal(sim.pause(), true);
  assert.equal(sim.state, GAME_STATES.PAUSED);
  sim.update(0.5);
  assert.equal(sim.score, scoreBeforePause);

  assert.equal(sim.resume(), true);
  assert.equal(sim.state, GAME_STATES.PLAYING);

  // Manual brake cannot exploit speed below floor
  sim.setManualThrottle(-1);
  for (let i = 0; i < 60; i += 1) {
    sim.traffic = [];
    sim.update(0.03);
  }
  assert.ok(sim.roadSpeed >= SPEED_CONFIG.MIN_MANUAL_FLOOR);

  // Manual boost cannot exceed cap
  sim.setManualThrottle(1);
  for (let i = 0; i < 60; i += 1) {
    sim.traffic = [];
    sim.update(0.03);
  }
  assert.ok(sim.roadSpeed <= SPEED_CONFIG.MAX_TOTAL_SPEED);
});

test('Collision triggers immediate Game Over, updates best score, and unlocks First Drive', () => {
  const pm = new PersistenceManager(createMemoryStorage());
  const sim = new GameSimulation({ persistence: pm });
  sim.startRun();
  sim.score = 1250;

  // Place oncoming car directly overlapping player's forgiving hitbox
  sim.traffic.push({
    id: 999,
    lane: sim.player.lane,
    x: sim.player.x,
    y: sim.player.y - 10,
    width: 46,
    height: 90,
    hitboxX: 0.8,
    hitboxY: 0.82,
    speed: 320,
    color: { id: 'teal', body: '#00E5FF', dark: '#005A66', glow: '', beam: '' },
    nearMissAwarded: false,
    wasDangerous: false,
  });

  sim.update(0.016);
  assert.equal(sim.state, GAME_STATES.GAME_OVER);
  assert.ok(sim.particles.length > 0, 'Crash spawns spark and smoke particles');
  assert.equal(pm.getBestScore(), 1250);
  assert.equal(pm.isAchievementUnlocked('firstDrive'), true);
});

test('Near miss awards CLOSE CALL bonus at most once per vehicle encounter', () => {
  const pm = new PersistenceManager(createMemoryStorage());
  const sim = new GameSimulation({ persistence: pm });
  sim.startRun();

  const adjacentCar = {
    id: 500,
    lane: sim.player.lane + 1,
    x: WORLD.LANE_CENTERS[sim.player.lane + 1],
    y: sim.player.y - 18,
    width: 46,
    height: 90,
    hitboxX: 0.8,
    hitboxY: 0.82,
    speed: 350,
    color: { id: 'yellow', body: '#FFD000', dark: '#6E5500', glow: '', beam: '' },
    nearMissAwarded: false,
    wasDangerous: true,
  };
  sim.traffic.push(adjacentCar);

  // Advance past player across multiple frames
  for (let i = 0; i < 15; i += 1) {
    sim.update(0.03);
  }

  assert.equal(sim.closeCalls, 1);
  assert.equal(adjacentCar.nearMissAwarded, true);
});

test('High-speed traffic generation keeps spawning hazards in the player lane', () => {
  for (const [playerLane, playerY, roadSpeed] of [
    [0, PLAYER_CONFIG.BASE_Y, SPEED_CONFIG.MAX_AUTO_SPEED],
    [1, PLAYER_CONFIG.MIN_Y, SPEED_CONFIG.MAX_TOTAL_SPEED],
    [3, PLAYER_CONFIG.MAX_Y, SPEED_CONFIG.MAX_AUTO_SPEED * 0.78],
  ]) {
    let traffic = [];
    let safeStreak = 0;
    let inPlayerLane = 0;
    let maxDryStreak = 0;
    let dryStreak = 0;
    let waveTimer = 0.2;

    for (let t = 0; t < 45; t += 0.016) {
      waveTimer -= 0.016;
      if (waveTimer <= 0) {
        const wave = generateTrafficWave({
          playerLane,
          playerY,
          roadSpeed,
          difficultyFactor: 1,
          existingCars: traffic,
          playerSafeStreak: safeStreak,
          rng: Math.random,
        });
        if (wave.cars.length > 0) {
          traffic.push(...wave.cars);
          const hitLane = wave.cars.some((c) => c.lane === playerLane);
          if (hitLane) {
            inPlayerLane += 1;
            safeStreak = 0;
            dryStreak = 0;
          } else {
            safeStreak += 1;
            dryStreak += 1;
            maxDryStreak = Math.max(maxDryStreak, dryStreak);
          }
        }
        waveTimer =
          TRAFFIC_CONFIG.MIN_WAVE_GAP_END +
          Math.random() * (TRAFFIC_CONFIG.MAX_WAVE_GAP_END - TRAFFIC_CONFIG.MIN_WAVE_GAP_END);
      }
      traffic = traffic.filter((c) => {
        c.y += c.speed * 0.016;
        return c.y - c.height * 0.5 <= WORLD.HEIGHT + 150;
      });
    }

    assert.ok(inPlayerLane >= 15, `Expected frequent player-lane hazards, got ${inPlayerLane}`);
    assert.ok(maxDryStreak <= 4, `Expected no long dry streak in player lane, got ${maxDryStreak}`);
  }
});
