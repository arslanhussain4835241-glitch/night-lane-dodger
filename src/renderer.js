import { PLAYER_CONFIG, WORLD } from './config.js';
import { GAME_STATES } from './simulation.js';

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * High-DPI Canvas 2D renderer for the 4-lane twilight highway.
 */
export class HighwayRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.reducedMotion = false;
    this.resize();
  }

  setReducedMotion(enabled) {
    this.reducedMotion = Boolean(enabled);
  }

  resize() {
    if (!this.canvas) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = WORLD.WIDTH * this.dpr;
    this.canvas.height = WORLD.HEIGHT * this.dpr;
  }

  render(sim) {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Subtle screen shake on crash (disabled if reduced motion)
    if (!this.reducedMotion && sim.screenShake.timer > 0) {
      const progress = sim.screenShake.timer / sim.screenShake.duration;
      const mag = sim.screenShake.intensity * progress;
      const sx = (Math.random() - 0.5) * 2 * mag;
      const sy = (Math.random() - 0.5) * 2 * mag;
      ctx.translate(sx, sy);
    }

    this.drawVergesAndRoad(ctx, sim);
    this.drawSceneryGroundLayer(ctx, sim);
    this.drawTireStreaks(ctx, sim);
    this.drawHeadlightCones(ctx, sim);
    this.drawTraffic(ctx, sim);
    this.drawPlayerCar(ctx, sim);
    this.drawSceneryCanopyAndLights(ctx, sim);
    this.drawSpeedLines(ctx, sim);
    this.drawParticles(ctx, sim);
    this.drawCallouts(ctx, sim);

    ctx.restore();
  }

  drawVergesAndRoad(ctx, sim) {
    // Twilight roadside grass verges
    const vergeGrad = ctx.createLinearGradient(0, 0, 0, WORLD.HEIGHT);
    vergeGrad.addColorStop(0, '#07121b');
    vergeGrad.addColorStop(1, '#0b1b26');
    ctx.fillStyle = vergeGrad;
    ctx.fillRect(0, 0, WORLD.WIDTH, WORLD.HEIGHT);

    // Subtle mowing / grass stripes scrolling on verges
    const stripeSpacing = 64;
    const stripeOffset = sim.scrollOffset % (stripeSpacing * 2);
    ctx.fillStyle = 'rgba(20, 56, 68, 0.28)';
    for (let y = -stripeSpacing * 2 + stripeOffset; y < WORLD.HEIGHT + stripeSpacing; y += stripeSpacing * 2) {
      ctx.fillRect(0, y, WORLD.ROAD_LEFT, stripeSpacing);
      ctx.fillRect(WORLD.ROAD_RIGHT, y, WORLD.VERGE_WIDTH, stripeSpacing);
    }

    // Main 4-lane asphalt surface
    const roadGrad = ctx.createLinearGradient(0, 0, 0, WORLD.HEIGHT);
    roadGrad.addColorStop(0, '#0b1020');
    roadGrad.addColorStop(0.55, '#0F1424');
    roadGrad.addColorStop(1, '#12192e');
    ctx.fillStyle = roadGrad;
    ctx.fillRect(WORLD.ROAD_LEFT, 0, WORLD.ROAD_WIDTH, WORLD.HEIGHT);

    // Subtle tire-wear track shading down each lane center
    ctx.fillStyle = 'rgba(255, 255, 255, 0.015)';
    for (const cx of WORLD.LANE_CENTERS) {
      ctx.fillRect(cx - 22, 0, 44, WORLD.HEIGHT);
    }

    // Outer shoulder lines & reflective barriers
    this.drawOuterBarriers(ctx, sim);

    // Dashed lane dividers + reflective road studs
    const dashPeriod = 56;
    const dashLen = 28;
    const offset = sim.scrollOffset % dashPeriod;

    for (let laneDiv = 1; laneDiv < WORLD.LANE_COUNT; laneDiv += 1) {
      const x = WORLD.ROAD_LEFT + laneDiv * WORLD.LANE_WIDTH;

      ctx.strokeStyle = 'rgba(45, 226, 230, 0.34)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let y = -dashPeriod + offset; y < WORLD.HEIGHT + dashPeriod; y += dashPeriod) {
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + dashLen);
      }
      ctx.stroke();

      // Reflective cat's-eye studs every 2 dashes
      const studPeriod = dashPeriod * 2;
      const studOffset = sim.scrollOffset % studPeriod;
      for (let y = -studPeriod + studOffset; y < WORLD.HEIGHT + studPeriod; y += studPeriod) {
        ctx.fillStyle = 'rgba(125, 244, 255, 0.72)';
        ctx.fillRect(x - 1.5, y - 3, 3, 4);
      }
    }
  }

  drawOuterBarriers(ctx, sim) {
    // Concrete/steel outer guardrail strips
    ctx.fillStyle = '#1b2236';
    ctx.fillRect(WORLD.ROAD_LEFT - 10, 0, 10, WORLD.HEIGHT);
    ctx.fillRect(WORLD.ROAD_RIGHT, 0, 10, WORLD.HEIGHT);

    // Glowing edge trim
    ctx.fillStyle = 'rgba(0, 229, 255, 0.55)';
    ctx.fillRect(WORLD.ROAD_LEFT - 2, 0, 2.5, WORLD.HEIGHT);
    ctx.fillStyle = 'rgba(181, 55, 242, 0.55)';
    ctx.fillRect(WORLD.ROAD_RIGHT - 0.5, 0, 2.5, WORLD.HEIGHT);

    // Reflective guardrail posts scrolling
    const postPeriod = 84;
    const postOffset = sim.scrollOffset % postPeriod;
    for (let y = -postPeriod + postOffset; y < WORLD.HEIGHT + postPeriod; y += postPeriod) {
      ctx.fillStyle = 'rgba(224, 225, 241, 0.85)';
      ctx.fillRect(WORLD.ROAD_LEFT - 8, y, 5, 10);
      ctx.fillRect(WORLD.ROAD_RIGHT + 3, y, 5, 10);
    }
  }

  drawSceneryGroundLayer(ctx, sim) {
    for (const item of sim.scenery) {
      if (item.type === 'streetlight') {
        const isLeft = item.side === 'left';
        const poleX = isLeft ? WORLD.ROAD_LEFT - 18 : WORLD.ROAD_RIGHT + 18;
        const lampX = isLeft ? WORLD.ROAD_LEFT + 14 : WORLD.ROAD_RIGHT - 14;

        // Warm/cool ambient streetlight glow pool on asphalt edge
        const poolGrad = ctx.createRadialGradient(lampX, item.y, 4, lampX, item.y, 68);
        poolGrad.addColorStop(0, 'rgba(255, 206, 118, 0.22)');
        poolGrad.addColorStop(0.55, 'rgba(0, 229, 255, 0.06)');
        poolGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = poolGrad;
        ctx.beginPath();
        ctx.arc(lampX, item.y, 68, 0, Math.PI * 2);
        ctx.fill();

        // Pole base shadow
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        ctx.arc(poleX, item.y, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.type === 'sign') {
        const isLeft = item.side === 'left';
        const x = isLeft ? 10 : WORLD.ROAD_RIGHT + 16;
        const w = 50;
        const h = 24;

        ctx.fillStyle = '#0d4f4a';
        drawRoundedRect(ctx, x, item.y - h * 0.5, w, h, 4);
        ctx.fill();
        ctx.strokeStyle = '#6df7d8';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = '#e8fff9';
        ctx.font = '700 8px Sora, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.text, x + w * 0.5, item.y);
      }
    }
  }

  drawSceneryCanopyAndLights(ctx, sim) {
    for (const item of sim.scenery) {
      if (item.type === 'tree') {
        const isLeft = item.side === 'left';
        const x = isLeft ? 28 : WORLD.WIDTH - 28;
        const r = 17 * (item.scale || 1);

        // Tree shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.beginPath();
        ctx.arc(x + 4, item.y + 5, r, 0, Math.PI * 2);
        ctx.fill();

        // Outer canopy
        ctx.fillStyle = '#0d2e38';
        ctx.beginPath();
        ctx.arc(x, item.y, r, 0, Math.PI * 2);
        ctx.fill();

        // Inner highlight foliage
        ctx.fillStyle = '#15444d';
        ctx.beginPath();
        ctx.arc(x - 3, item.y - 3, r * 0.62, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.type === 'streetlight') {
        const isLeft = item.side === 'left';
        const poleX = isLeft ? WORLD.ROAD_LEFT - 18 : WORLD.ROAD_RIGHT + 18;
        const lampX = isLeft ? WORLD.ROAD_LEFT + 12 : WORLD.ROAD_RIGHT - 12;

        // Arm extending over road shoulder
        ctx.strokeStyle = '#4f5d78';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(poleX, item.y);
        ctx.lineTo(lampX, item.y);
        ctx.stroke();

        // Glowing lamp bulb
        ctx.fillStyle = '#ffe29a';
        ctx.beginPath();
        ctx.arc(lampX, item.y, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawTireStreaks(ctx, sim) {
    for (const streak of sim.tireStreaks) {
      const a = Math.max(0, (streak.life / streak.maxLife) * streak.alpha);
      ctx.strokeStyle = `rgba(10, 12, 18, ${a})`;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(streak.x1, streak.y1);
      ctx.lineTo(streak.x2, streak.y2);
      ctx.stroke();
    }
  }

  drawHeadlightCones(ctx, sim) {
    // Player upward-facing soft semi-transparent headlight cones
    const p = sim.player;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.tilt * 0.6);

    const beamY = -p.height * 0.44;
    const beamGrad = ctx.createLinearGradient(0, beamY, 0, beamY - 210);
    beamGrad.addColorStop(0, 'rgba(210, 250, 255, 0.28)');
    beamGrad.addColorStop(0.55, 'rgba(0, 229, 255, 0.10)');
    beamGrad.addColorStop(1, 'rgba(0, 229, 255, 0)');

    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(-16, beamY);
    ctx.lineTo(16, beamY);
    ctx.lineTo(52, beamY - 210);
    ctx.lineTo(-52, beamY - 210);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Oncoming traffic downward-facing headlight cones
    for (const car of sim.traffic) {
      const frontY = car.y + car.height * 0.46;
      const coneLen = 135;
      const grad = ctx.createLinearGradient(car.x, frontY, car.x, frontY + coneLen);
      grad.addColorStop(0, car.color.beam);
      grad.addColorStop(0.6, 'rgba(255, 248, 225, 0.06)');
      grad.addColorStop(1, 'rgba(255, 248, 225, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(car.x - car.width * 0.34, frontY);
      ctx.lineTo(car.x + car.width * 0.34, frontY);
      ctx.lineTo(car.x + car.width * 0.92, frontY + coneLen);
      ctx.lineTo(car.x - car.width * 0.92, frontY + coneLen);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawPlayerCar(ctx, sim) {
    const p = sim.player;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.tilt);

    const w = p.width;
    const h = p.height;

    // Ground glow shadow
    ctx.shadowColor = 'rgba(255, 30, 86, 0.65)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    drawRoundedRect(ctx, -w * 0.52, -h * 0.48 + 4, w * 1.04, h * 0.98, 12);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Wheels
    ctx.fillStyle = '#07090f';
    ctx.fillRect(-w * 0.55, -h * 0.33, 5, 16);
    ctx.fillRect(w * 0.55 - 5, -h * 0.33, 5, 16);
    ctx.fillRect(-w * 0.55, h * 0.16, 5, 18);
    ctx.fillRect(w * 0.55 - 5, h * 0.16, 5, 18);

    // Sleek Red Sports Car Body (always red!)
    const bodyGrad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
    bodyGrad.addColorStop(0, '#FF476F');
    bodyGrad.addColorStop(0.5, PLAYER_CONFIG.COLOR_PRIMARY);
    bodyGrad.addColorStop(1, '#C70039');
    ctx.fillStyle = bodyGrad;
    drawRoundedRect(ctx, -w * 0.5, -h * 0.5, w, h, 11);
    ctx.fill();

    // Subtle specular racing highlight
    ctx.strokeStyle = 'rgba(255, 218, 219, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Sculpted aerodynamic hood lines
    ctx.fillStyle = 'rgba(103, 0, 28, 0.35)';
    drawRoundedRect(ctx, -w * 0.24, -h * 0.39, w * 0.48, h * 0.16, 3);
    ctx.fill();

    // Tinted sports windshield + roof cockpit
    ctx.fillStyle = '#0e1526';
    drawRoundedRect(ctx, -w * 0.36, -h * 0.18, w * 0.72, h * 0.34, 6);
    ctx.fill();

    // Windshield glass reflection
    ctx.fillStyle = 'rgba(0, 229, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(-w * 0.3, -h * 0.15);
    ctx.lineTo(w * 0.12, -h * 0.15);
    ctx.lineTo(-w * 0.08, -h * 0.01);
    ctx.lineTo(-w * 0.3, -h * 0.01);
    ctx.closePath();
    ctx.fill();

    // Rear engine louvers
    ctx.fillStyle = '#3b0010';
    drawRoundedRect(ctx, -w * 0.28, h * 0.2, w * 0.56, h * 0.12, 3);
    ctx.fill();

    // Rear carbon/crimson wing spoiler
    ctx.fillStyle = '#70001e';
    drawRoundedRect(ctx, -w * 0.48, h * 0.35, w * 0.96, 6, 2);
    ctx.fill();

    // Front headlights (bright white/cyan projectors facing up)
    ctx.fillStyle = '#E8FCFF';
    drawRoundedRect(ctx, -w * 0.38, -h * 0.47, 10, 5, 2);
    ctx.fill();
    drawRoundedRect(ctx, w * 0.38 - 10, -h * 0.47, 10, 5, 2);
    ctx.fill();

    // Glowing red taillights + subtle exhaust/light trail
    ctx.fillStyle = '#FF8FA3';
    drawRoundedRect(ctx, -w * 0.39, h * 0.43, 11, 4.5, 2);
    ctx.fill();
    drawRoundedRect(ctx, w * 0.39 - 11, h * 0.43, 11, 4.5, 2);
    ctx.fill();

    const trailGrad = ctx.createLinearGradient(0, h * 0.47, 0, h * 0.47 + 26);
    trailGrad.addColorStop(0, 'rgba(255, 45, 95, 0.55)');
    trailGrad.addColorStop(1, 'rgba(255, 45, 95, 0)');
    ctx.fillStyle = trailGrad;
    ctx.fillRect(-w * 0.34, h * 0.47, 6, 26);
    ctx.fillRect(w * 0.34 - 6, h * 0.47, 6, 26);

    ctx.restore();
  }

  drawTraffic(ctx, sim) {
    for (const car of sim.traffic) {
      this.drawTrafficCar(ctx, car);
    }
  }

  drawTrafficCar(ctx, car) {
    ctx.save();
    ctx.translate(car.x, car.y);

    const w = car.width;
    const h = car.height;
    const c = car.color;

    // Ground drop shadow + subtle neon underglow
    ctx.shadowColor = c.glow;
    ctx.shadowBlur = 14;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    drawRoundedRect(ctx, -w * 0.5, -h * 0.5, w, h, car.designId === 'van' ? 7 : 10);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Wheels
    ctx.fillStyle = '#07090f';
    ctx.fillRect(-w * 0.54, -h * 0.32, 4.5, 14);
    ctx.fillRect(w * 0.54 - 4.5, -h * 0.32, 4.5, 14);
    ctx.fillRect(-w * 0.54, h * 0.16, 4.5, 14);
    ctx.fillRect(w * 0.54 - 4.5, h * 0.16, 4.5, 14);

    // Main body shell
    const radius = car.designId === 'van' || car.designId === 'pickup' ? 7 : 10;
    const grad = ctx.createLinearGradient(0, -h * 0.5, 0, h * 0.5);
    grad.addColorStop(0, c.dark);
    grad.addColorStop(0.55, c.body);
    grad.addColorStop(1, c.body);
    ctx.fillStyle = grad;
    drawRoundedRect(ctx, -w * 0.5, -h * 0.5, w, h, radius);
    ctx.fill();

    // Design-specific roof/windshield/cargo detailing (facing downward!)
    if (car.designId === 'van') {
      // Long cargo roof
      ctx.fillStyle = 'rgba(10, 14, 24, 0.22)';
      drawRoundedRect(ctx, -w * 0.38, -h * 0.40, w * 0.76, h * 0.52, 4);
      ctx.fill();
      // Large lower windshield facing downward
      ctx.fillStyle = '#0d1424';
      drawRoundedRect(ctx, -w * 0.4, h * 0.16, w * 0.8, h * 0.19, 4);
      ctx.fill();
    } else if (car.designId === 'pickup') {
      // Open truck bed at top (rear)
      ctx.fillStyle = '#121826';
      drawRoundedRect(ctx, -w * 0.38, -h * 0.42, w * 0.76, h * 0.34, 3);
      ctx.fill();
      // Cab roof & forward windshield
      ctx.fillStyle = '#0d1424';
      drawRoundedRect(ctx, -w * 0.38, h * 0.08, w * 0.76, h * 0.22, 4);
      ctx.fill();
    } else if (car.designId === 'suv') {
      // Extended SUV roof rack
      ctx.fillStyle = '#0d1424';
      drawRoundedRect(ctx, -w * 0.38, -h * 0.26, w * 0.76, h * 0.52, 5);
      ctx.fill();
      ctx.fillStyle = c.body;
      drawRoundedRect(ctx, -w * 0.30, -h * 0.18, w * 0.60, h * 0.28, 3);
      ctx.fill();
    } else if (car.designId === 'supercar' || car.designId === 'coupe') {
      // Racing stripe
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(-3, -h * 0.46, 6, h * 0.92);
      // Sleek canopy
      ctx.fillStyle = '#0c1220';
      drawRoundedRect(ctx, -w * 0.35, -h * 0.16, w * 0.7, h * 0.36, 6);
      ctx.fill();
    } else {
      // Sedan / Hatchback
      ctx.fillStyle = '#0d1424';
      drawRoundedRect(ctx, -w * 0.36, -h * 0.22, w * 0.72, h * 0.44, 5);
      ctx.fill();
      ctx.fillStyle = c.body;
      drawRoundedRect(ctx, -w * 0.28, -h * 0.12, w * 0.56, h * 0.20, 3);
      ctx.fill();
    }

    // Downward-facing bright headlights (bottom edge of incoming car)
    ctx.fillStyle = '#FFFCE6';
    drawRoundedRect(ctx, -w * 0.39, h * 0.43, 9, 4.5, 2);
    ctx.fill();
    drawRoundedRect(ctx, w * 0.39 - 9, h * 0.43, 9, 4.5, 2);
    ctx.fill();

    // Subtle amber rear markers on top edge
    ctx.fillStyle = 'rgba(255, 196, 61, 0.75)';
    ctx.fillRect(-w * 0.35, -h * 0.48, 7, 3);
    ctx.fillRect(w * 0.35 - 7, -h * 0.48, 7, 3);

    ctx.restore();
  }

  drawSpeedLines(ctx, sim) {
    if (this.reducedMotion) return;
    ctx.lineWidth = 1.5;
    for (const line of sim.speedLines) {
      ctx.strokeStyle = `rgba(211, 251, 255, ${line.alpha})`;
      ctx.beginPath();
      ctx.moveTo(line.x, line.y);
      ctx.lineTo(line.x, line.y + line.length);
      ctx.stroke();
    }
  }

  drawParticles(ctx, sim) {
    for (const p of sim.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'spark') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalAlpha = alpha * 0.48;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (sim.state === GAME_STATES.GAME_OVER && sim.crashImpact) {
      // Brief glowing impact ring fading with screen shake
      if (sim.screenShake.timer > 0) {
        const t = 1 - sim.screenShake.timer / sim.screenShake.duration;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 186, 32, ${(1 - t) * 0.7})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sim.crashImpact.x, sim.crashImpact.y, 14 + t * 54, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  drawCallouts(ctx, sim) {
    for (const c of sim.callouts) {
      const alpha = Math.min(1, (c.life / c.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 14px Sora, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Pill badge backdrop
      const textWidth = ctx.measureText(c.text).width;
      ctx.fillStyle = 'rgba(18, 24, 41, 0.9)';
      drawRoundedRect(ctx, c.x - textWidth * 0.5 - 12, c.y - 14, textWidth + 24, 28, 14);
      ctx.fill();
      ctx.strokeStyle = '#FFD000';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = '#FFD000';
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }
  }
}
