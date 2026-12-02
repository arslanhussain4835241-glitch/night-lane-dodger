import {
  PLAYER_CONFIG,
  SPEED_CONFIG,
  TRAFFIC_CONFIG,
  WORLD,
} from './config.js';
import { generateTrafficWave } from './traffic.js';

export const GAME_STATES = {
  MENU: 'menu',
  PLAYING: 'playing',
  PAUSED: 'paused',
  GAME_OVER: 'gameOver',
};

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function rectsOverlap(a, b) {
  return (
    Math.abs(a.x - b.x) * 2 < a.w + b.w &&
    Math.abs(a.y - b.y) * 2 < a.h + b.h
  );
}

/**
 * Pure simulation engine for Night Lane.
 * Decoupled from DOM/Canvas so all game rules can be unit-tested deterministically.
 */
export class GameSimulation {
  constructor({ persistence = null, rng = Math.random, onEvent = null } = {}) {
    this.persistence = persistence;
    this.rng = rng;
    this.onEvent = onEvent;

    this.state = GAME_STATES.MENU;
    this.score = 0;
    this.bestScore = persistence ? persistence.getBestScore() : 0;
    this.distanceMeters = 0;
    this.elapsedTime = 0;
    this.closeCalls = 0;
    this.isNewBest = false;

    this.manualThrottle = 0; // -1 brake, 0 cruise, +1 accelerate
    this.roadSpeed = SPEED_CONFIG.MIN_AUTO_SPEED;
    this.difficultyFactor = 0;
    this.scrollOffset = 0;

    this.player = this.createInitialPlayer();
    this.traffic = [];
    this.waveTimer = 0.65;
    this.lastSafeLane = PLAYER_CONFIG.START_LANE;
    this.playerSafeStreak = 0;

    // Transient visual FX state
    this.tireStreaks = [];
    this.speedLines = [];
    this.particles = [];
    this.callouts = [];
    this.screenShake = { intensity: 0, timer: 0, duration: 0.42 };
    this.crashImpact = null;
    this.newlyUnlockedAchievements = [];
    this.scenery = this.createInitialScenery();

    // Menu preview autopilot timer
    this.previewDecisionTimer = 0.4;
  }

  createInitialPlayer() {
    return {
      lane: PLAYER_CONFIG.START_LANE,
      fromLane: PLAYER_CONFIG.START_LANE,
      targetLane: PLAYER_CONFIG.START_LANE,
      switchProgress: 1,
      x: WORLD.LANE_CENTERS[PLAYER_CONFIG.START_LANE],
      y: PLAYER_CONFIG.BASE_Y,
      tilt: 0,
      width: PLAYER_CONFIG.WIDTH,
      height: PLAYER_CONFIG.HEIGHT,
    };
  }

  createInitialScenery() {
    const items = [];
    for (let y = -80; y < WORLD.HEIGHT + 120; y += 130) {
      items.push({ side: 'left', type: 'streetlight', y, offset: 0 });
      items.push({ side: 'right', type: 'streetlight', y: y + 65, offset: 0 });
    }
    for (let y = -40; y < WORLD.HEIGHT + 120; y += 92) {
      items.push({
        side: 'left',
        type: 'tree',
        y: y + this.rng() * 24,
        scale: 0.85 + this.rng() * 0.35,
      });
      items.push({
        side: 'right',
        type: 'tree',
        y: y + 36 + this.rng() * 24,
        scale: 0.85 + this.rng() * 0.35,
      });
    }
    items.push({ side: 'right', type: 'sign', y: 120, text: 'I-95 NIGHT' });
    items.push({ side: 'left', type: 'sign', y: 490, text: '4 LANES' });
    return items;
  }

  emit(type, payload = {}) {
    if (this.onEvent) {
      this.onEvent(type, payload);
    }
  }

  startRun() {
    this.state = GAME_STATES.PLAYING;
    this.score = 0;
    this.distanceMeters = 0;
    this.elapsedTime = 0;
    this.closeCalls = 0;
    this.isNewBest = false;
    this.manualThrottle = 0;
    this.difficultyFactor = 0;
    this.roadSpeed = SPEED_CONFIG.MIN_AUTO_SPEED;

    this.player = this.createInitialPlayer();
    this.traffic = [];
    this.tireStreaks = [];
    this.speedLines = [];
    this.particles = [];
    this.callouts = [];
    this.screenShake = { intensity: 0, timer: 0, duration: 0.42 };
    this.crashImpact = null;
    this.newlyUnlockedAchievements = [];
    this.waveTimer = 0.55;
    this.lastSafeLane = PLAYER_CONFIG.START_LANE;
    this.playerSafeStreak = 0;
    this.emit('runStarted');
  }

  returnToMenu() {
    this.state = GAME_STATES.MENU;
    this.traffic = [];
    this.particles = [];
    this.tireStreaks = [];
    this.callouts = [];
    this.crashImpact = null;
    this.player = this.createInitialPlayer();
    this.manualThrottle = 0;
    this.roadSpeed = SPEED_CONFIG.MIN_AUTO_SPEED;
    this.emit('menuEntered');
  }

  pause() {
    if (this.state !== GAME_STATES.PLAYING) return false;
    this.state = GAME_STATES.PAUSED;
    this.manualThrottle = 0;
    this.emit('paused');
    return true;
  }

  resume() {
    if (this.state !== GAME_STATES.PAUSED) return false;
    this.state = GAME_STATES.PLAYING;
    this.emit('resumed');
    return true;
  }

  togglePause() {
    if (this.state === GAME_STATES.PLAYING) return this.pause();
    if (this.state === GAME_STATES.PAUSED) return this.resume();
    return false;
  }

  setManualThrottle(value) {
    if (value > 0) this.manualThrottle = 1;
    else if (value < 0) this.manualThrottle = -1;
    else this.manualThrottle = 0;
  }

  steer(deltaLane) {
    if (this.state !== GAME_STATES.PLAYING) return false;
    const nextLane = Math.max(0, Math.min(WORLD.LANE_COUNT - 1, this.player.targetLane + deltaLane));
    if (nextLane === this.player.targetLane) return false;

    const wasMidSwitch = this.player.switchProgress < 1;
    this.player.fromLane = this.player.lane;
    const currentVisualLane =
      (this.player.x - WORLD.LANE_CENTERS[0]) / WORLD.LANE_WIDTH;

    this.player.fromX = this.player.x;
    this.player.targetLane = nextLane;
    this.player.lane = nextLane;
    this.player.switchProgress = 0;

    // Leave subtle fading tire streaks on sharp lane switches
    this.spawnTireStreaks(currentVisualLane, deltaLane, wasMidSwitch ? 0.55 : 0.36);
    this.emit('laneChanged', { lane: nextLane, delta: deltaLane });
    return true;
  }

  spawnTireStreaks(visualLane, direction, alpha = 0.38) {
    const baseX = this.player.x;
    const rearY = this.player.y + this.player.height * 0.34;
    const offsets = [-13, 13];
    for (const dx of offsets) {
      this.tireStreaks.push({
        x1: baseX + dx,
        y1: rearY,
        x2: baseX + dx + direction * 26,
        y2: rearY + 34,
        alpha,
        life: 0.75,
        maxLife: 0.75,
      });
    }
  }

  getPlayerHitbox() {
    return {
      x: this.player.x,
      y: this.player.y,
      w: this.player.width * PLAYER_CONFIG.HITBOX_SCALE_X,
      h: this.player.height * PLAYER_CONFIG.HITBOX_SCALE_Y,
    };
  }

  getCarHitbox(car) {
    return {
      x: car.x,
      y: car.y,
      w: car.width * car.hitboxX,
      h: car.height * car.hitboxY,
    };
  }

  getDisplayMph() {
    return Math.round(this.roadSpeed * SPEED_CONFIG.MPH_FACTOR);
  }

  update(rawDt) {
    const dt = Math.min(Math.max(rawDt, 0), 0.05); // clamp large tab gaps

    if (this.state === GAME_STATES.PAUSED) {
      return;
    }

    if (this.state === GAME_STATES.MENU) {
      this.updateMenuPreview(dt);
      return;
    }

    if (this.state === GAME_STATES.GAME_OVER) {
      this.updateEffectsOnly(dt);
      return;
    }

    // PLAYING state
    this.elapsedTime += dt;

    // Gradual difficulty progression
    const progressRatio = 1 - Math.exp(-this.score / SPEED_CONFIG.SCORE_RAMP_SCALE);
    this.difficultyFactor = Math.max(0, Math.min(1, progressRatio));

    const autoSpeed =
      SPEED_CONFIG.MIN_AUTO_SPEED +
      (SPEED_CONFIG.MAX_AUTO_SPEED - SPEED_CONFIG.MIN_AUTO_SPEED) * this.difficultyFactor;

    let targetSpeed = autoSpeed;
    if (this.manualThrottle > 0) {
      targetSpeed = Math.min(SPEED_CONFIG.MAX_TOTAL_SPEED, autoSpeed + SPEED_CONFIG.BOOST_BONUS);
    } else if (this.manualThrottle < 0) {
      targetSpeed = Math.max(
        SPEED_CONFIG.MIN_MANUAL_FLOOR,
        autoSpeed * 0.78,
        autoSpeed - SPEED_CONFIG.BRAKE_PENALTY
      );
    }

    this.roadSpeed += (targetSpeed - this.roadSpeed) * Math.min(1, dt * 8);

    // Subtle vertical position feedback for manual throttle/brake
    const targetY =
      this.manualThrottle > 0
        ? PLAYER_CONFIG.MIN_Y
        : this.manualThrottle < 0
          ? PLAYER_CONFIG.MAX_Y
          : PLAYER_CONFIG.BASE_Y;
    this.player.y += (targetY - this.player.y) * Math.min(1, dt * 6);

    // Update road scroll, distance, and score
    this.scrollOffset = (this.scrollOffset + this.roadSpeed * dt) % 100000;
    this.distanceMeters += (this.roadSpeed * dt) / 16;

    const scoreRate = 18 + (this.roadSpeed / SPEED_CONFIG.MAX_TOTAL_SPEED) * 32;
    const prevScoreInt = Math.floor(this.score);
    this.score += scoreRate * dt;
    const nextScoreInt = Math.floor(this.score);

    if (nextScoreInt > this.bestScore) {
      this.bestScore = nextScoreInt;
      this.isNewBest = true;
    }

    this.updatePlayerMovement(dt);
    this.updateScenery(dt);
    this.updateSpeedLines(dt);
    this.updateEffectsOnly(dt);

    // Traffic spawning
    this.waveTimer -= dt;
    if (this.waveTimer <= 0) {
      const wave = generateTrafficWave({
        playerLane: this.player.targetLane,
        playerY: this.player.y,
        roadSpeed: this.roadSpeed,
        difficultyFactor: this.difficultyFactor,
        existingCars: this.traffic,
        playerSafeStreak: this.playerSafeStreak,
        rng: this.rng,
      });
      if (wave.cars.length > 0) {
        this.traffic.push(...wave.cars);
        this.lastSafeLane = wave.safeLane;
        const spawnedInPlayerLane = wave.cars.some((c) => c.lane === this.player.targetLane);
        this.playerSafeStreak = spawnedInPlayerLane ? 0 : this.playerSafeStreak + 1;
      }

      const minGap =
        TRAFFIC_CONFIG.MIN_WAVE_GAP_START +
        (TRAFFIC_CONFIG.MIN_WAVE_GAP_END - TRAFFIC_CONFIG.MIN_WAVE_GAP_START) *
          this.difficultyFactor;
      const maxGap =
        TRAFFIC_CONFIG.MAX_WAVE_GAP_START +
        (TRAFFIC_CONFIG.MAX_WAVE_GAP_END - TRAFFIC_CONFIG.MAX_WAVE_GAP_START) *
          this.difficultyFactor;
      this.waveTimer = minGap + this.rng() * (maxGap - minGap);
    }

    // Update traffic, collisions, and close calls
    const playerBox = this.getPlayerHitbox();

    for (let i = this.traffic.length - 1; i >= 0; i -= 1) {
      const car = this.traffic[i];
      car.y += car.speed * dt;

      const carBox = this.getCarHitbox(car);
      if (rectsOverlap(playerBox, carBox)) {
        this.triggerCrash(car);
        return;
      }

      this.evaluateNearMiss(car);

      if (car.y - car.height * 0.5 > WORLD.HEIGHT + 150) {
        this.traffic.splice(i, 1);
      }
    }

    if (nextScoreInt !== prevScoreInt) {
      this.checkPlayingAchievements();
    } else {
      // Check time-based achievement (Survivor 2 min)
      this.checkPlayingAchievements();
    }
  }

  evaluateNearMiss(car) {
    if (car.nearMissAwarded) return;

    const dx = Math.abs(car.x - this.player.x);
    const edgeGapX = dx - (car.width * 0.5 + this.player.width * 0.5);
    const dy = Math.abs(car.y - this.player.y);

    // Track if the car was dangerously close while approaching
    if (
      car.y < this.player.y &&
      dy < (car.height + this.player.height) * 0.65 &&
      edgeGapX < TRAFFIC_CONFIG.CLOSE_CALL_MARGIN_X
    ) {
      car.wasDangerous = true;
    }

    // Award once when the car passes the player's nose/rear without colliding
    const carPassedPlayer =
      car.y - car.height * 0.5 >=
      this.player.y - this.player.height * 0.5 - TRAFFIC_CONFIG.CLOSE_CALL_PASS_WINDOW_Y;

    if (
      carPassedPlayer &&
      car.y - car.height * 0.5 <= this.player.y + this.player.height * 0.7 &&
      (car.wasDangerous || edgeGapX < 48)
    ) {
      car.nearMissAwarded = true;
      this.closeCalls += 1;
      this.score += TRAFFIC_CONFIG.CLOSE_CALL_BONUS;

      if (Math.floor(this.score) > this.bestScore) {
        this.bestScore = Math.floor(this.score);
        this.isNewBest = true;
      }

      this.callouts.push({
        text: `CLOSE CALL! +${TRAFFIC_CONFIG.CLOSE_CALL_BONUS}`,
        x: Math.max(120, Math.min(WORLD.WIDTH - 120, (this.player.x + car.x) * 0.5)),
        y: this.player.y - 68,
        life: 1.05,
        maxLife: 1.05,
      });

      if (this.persistence) {
        const totalClose = this.persistence.incrementCloseCalls(1);
        if (totalClose >= 10) {
          this.tryUnlockAchievement('closeShaver');
        }
      }

      this.emit('closeCall', {
        bonus: TRAFFIC_CONFIG.CLOSE_CALL_BONUS,
        count: this.closeCalls,
      });
    }
  }

  triggerCrash(collidedCar) {
    this.state = GAME_STATES.GAME_OVER;
    this.manualThrottle = 0;

    const finalScore = Math.floor(this.score);
    if (this.persistence) {
      const savedNewBest = this.persistence.updateBestScore(finalScore);
      if (savedNewBest) this.isNewBest = true;
      this.bestScore = Math.max(this.bestScore, this.persistence.getBestScore());
      this.persistence.recordRunComplete();
      this.tryUnlockAchievement('firstDrive');
    }

    const impactX = (this.player.x + collidedCar.x) * 0.5;
    const impactY = (this.player.y + collidedCar.y) * 0.5;
    this.crashImpact = { x: impactX, y: impactY };
    this.screenShake = { intensity: 11, timer: 0.42, duration: 0.42 };

    // Sparks burst
    for (let i = 0; i < 34; i += 1) {
      const angle = this.rng() * Math.PI * 2;
      const spd = 110 + this.rng() * 290;
      this.particles.push({
        kind: 'spark',
        x: impactX,
        y: impactY,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: 2 + this.rng() * 3.5,
        color: this.rng() < 0.5 ? '#FFD000' : this.rng() < 0.7 ? '#FF7A00' : '#FFFFFF',
        life: 0.38 + this.rng() * 0.35,
        maxLife: 0.73,
      });
    }

    // Smoke puffs
    for (let i = 0; i < 16; i += 1) {
      const angle = this.rng() * Math.PI * 2;
      const spd = 24 + this.rng() * 68;
      this.particles.push({
        kind: 'smoke',
        x: impactX + (this.rng() - 0.5) * 20,
        y: impactY + (this.rng() - 0.5) * 20,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 18,
        size: 10 + this.rng() * 14,
        color: '#8892A8',
        life: 0.75 + this.rng() * 0.55,
        maxLife: 1.3,
      });
    }

    this.emit('crashed', {
      finalScore,
      bestScore: this.bestScore,
      isNewBest: this.isNewBest,
      newlyUnlocked: [...this.newlyUnlockedAchievements],
    });
  }

  checkPlayingAchievements() {
    if (!this.persistence) return;
    const pts = Math.floor(this.score);
    if (pts >= 1000) this.tryUnlockAchievement('roadRunner');
    if (pts >= 2500) this.tryUnlockAchievement('untouchable');
    if (pts >= 5000) this.tryUnlockAchievement('speedDemon');
    if (this.elapsedTime >= 120) this.tryUnlockAchievement('survivor');
  }

  tryUnlockAchievement(id) {
    if (!this.persistence) return;
    if (this.persistence.unlockAchievement(id)) {
      this.newlyUnlockedAchievements.push(id);
      this.emit('achievementUnlocked', { id });
    }
  }

  updatePlayerMovement(dt) {
    if (this.player.switchProgress < 1) {
      this.player.switchProgress = Math.min(
        1,
        this.player.switchProgress + dt / PLAYER_CONFIG.LANE_SWITCH_DURATION
      );
      const startX =
        this.player.fromX !== undefined
          ? this.player.fromX
          : WORLD.LANE_CENTERS[this.player.fromLane];
      const endX = WORLD.LANE_CENTERS[this.player.targetLane];
      const eased = easeOutCubic(this.player.switchProgress);
      this.player.x = startX + (endX - startX) * eased;

      // Subtle banking tilt while gliding between lanes
      const dir = Math.sign(endX - startX);
      const arch = Math.sin(this.player.switchProgress * Math.PI);
      this.player.tilt = dir * arch * 0.14;

      if (this.player.switchProgress >= 1) {
        this.player.x = endX;
        this.player.tilt = 0;
        this.player.fromX = endX;
      }
    } else {
      this.player.tilt *= Math.max(0, 1 - dt * 14);
    }
  }

  updateScenery(dt) {
    for (const item of this.scenery) {
      item.y += this.roadSpeed * dt;
      if (item.y > WORLD.HEIGHT + 110) {
        item.y -= WORLD.HEIGHT + 220;
      }
    }
  }

  updateSpeedLines(dt) {
    // Faint speed wind lines appear at higher speeds (> 72 MPH / ~395 px/s)
    const highSpeedIntensity = Math.max(0, (this.roadSpeed - 380) / 360);
    if (highSpeedIntensity > 0.05 && this.rng() < highSpeedIntensity * 0.65) {
      const onRoad = this.rng() < 0.7;
      const x = onRoad
        ? WORLD.ROAD_LEFT + 14 + this.rng() * (WORLD.ROAD_WIDTH - 28)
        : this.rng() < 0.5
          ? 14 + this.rng() * 48
          : WORLD.ROAD_RIGHT + 14 + this.rng() * 48;
      this.speedLines.push({
        x,
        y: -40,
        length: 26 + highSpeedIntensity * 54 + this.rng() * 24,
        speed: this.roadSpeed * (1.35 + this.rng() * 0.35),
        alpha: 0.10 + highSpeedIntensity * 0.16,
      });
    }

    for (let i = this.speedLines.length - 1; i >= 0; i -= 1) {
      const line = this.speedLines[i];
      line.y += line.speed * dt;
      if (line.y > WORLD.HEIGHT + 80) {
        this.speedLines.splice(i, 1);
      }
    }
  }

  updateEffectsOnly(dt) {
    for (let i = this.tireStreaks.length - 1; i >= 0; i -= 1) {
      const s = this.tireStreaks[i];
      s.y1 += this.roadSpeed * dt;
      s.y2 += this.roadSpeed * dt;
      s.life -= dt;
      if (s.life <= 0) {
        this.tireStreaks.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'smoke') {
        p.size += dt * 16;
        p.vx *= Math.max(0, 1 - dt * 2.5);
        p.vy *= Math.max(0, 1 - dt * 2.5);
      } else {
        p.vx *= Math.max(0, 1 - dt * 4);
        p.vy *= Math.max(0, 1 - dt * 4);
      }
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      }
    }

    for (let i = this.callouts.length - 1; i >= 0; i -= 1) {
      const c = this.callouts[i];
      c.y -= 42 * dt;
      c.life -= dt;
      if (c.life <= 0) {
        this.callouts.splice(i, 1);
      }
    }

    if (this.screenShake.timer > 0) {
      this.screenShake.timer = Math.max(0, this.screenShake.timer - dt);
    }
  }

  /**
   * Live highway preview on the Start Screen: cruises cleanly and gently weaves.
   */
  updateMenuPreview(dt) {
    this.roadSpeed = 325;
    this.scrollOffset = (this.scrollOffset + this.roadSpeed * dt) % 100000;
    this.updateScenery(dt);
    this.updateEffectsOnly(dt);

    // Spawn light preview traffic
    this.waveTimer -= dt;
    if (this.waveTimer <= 0) {
      const wave = generateTrafficWave({
        playerLane: this.player.targetLane,
        playerY: this.player.y,
        roadSpeed: this.roadSpeed,
        difficultyFactor: 0.15,
        existingCars: this.traffic,
        rng: this.rng,
      });
      if (wave.cars.length > 0) {
        this.traffic.push(...wave.cars);
      }
      this.waveTimer = 1.65;
    }

    // Simple preview autopilot: avoid occupied lane ahead
    this.previewDecisionTimer -= dt;
    if (this.previewDecisionTimer <= 0) {
      this.previewDecisionTimer = 0.22;
      const dangerAhead = this.traffic.some(
        (car) =>
          car.lane === this.player.targetLane &&
          car.y > -40 &&
          car.y < this.player.y - 30
      );
      if (dangerAhead) {
        const safeLanes = [0, 1, 2, 3].filter(
          (lane) =>
            !this.traffic.some(
              (car) =>
                car.lane === lane &&
                car.y > -20 &&
                car.y < this.player.y + 80
            )
        );
        if (safeLanes.length > 0) {
          safeLanes.sort(
            (a, b) => Math.abs(a - this.player.targetLane) - Math.abs(b - this.player.targetLane)
          );
          const next = safeLanes[0];
          if (next !== this.player.targetLane) {
            this.player.fromX = this.player.x;
            this.player.fromLane = this.player.lane;
            this.player.targetLane = next;
            this.player.lane = next;
            this.player.switchProgress = 0;
          }
        }
      }
    }

    this.updatePlayerMovement(dt);

    for (let i = this.traffic.length - 1; i >= 0; i -= 1) {
      const car = this.traffic[i];
      car.y += car.speed * dt;
      if (car.y - car.height * 0.5 > WORLD.HEIGHT + 140) {
        this.traffic.splice(i, 1);
      }
    }
  }
}
