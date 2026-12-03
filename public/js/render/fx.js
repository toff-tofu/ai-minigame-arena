// Particles, decals and screen shake. Particles live in world space with a
// height (z), so drops can arc, land and leave a stain on the floor.

import { INK, BLOOD, BONE, WISP, CANDLE, alpha, mix } from './art.js';

const MAX_SHAKE_OFFSET = 3; // CSS pixels from the camera center
const rand = (a, b) => a + Math.random() * (b - a);

export class Fx {
  constructor() {
    this.parts = [];
    this.max = 1100;
    this.trauma = 0;
    this.kickX = 0;
    this.kickY = 0;
    this.time = 0;
    this.effects = []; // timed shapes: slashes, beams, rings, impacts, spikes, afterimages, labels
    this.pendingDecals = [];
  }

  clear() {
    this.parts.length = 0;
    this.effects.length = 0;
    this.trauma = 0;
    this.kickX = 0;
    this.kickY = 0;
    this.pendingDecals.length = 0;
  }

  add(p) {
    if (this.parts.length >= this.max) this.parts.shift();
    p.t = 0;
    p.z ??= 0; p.vz ??= 0; p.g ??= 0; p.drag ??= 2; p.rot ??= 0; p.vr ??= 0; p.a ??= 1;
    this.parts.push(p);
    return p;
  }

  effect(e) {
    e.t = 0;
    this.effects.push(e);
    return e;
  }

  shake(amount, kx = 0, ky = 0) {
    this.trauma = Math.min(1, this.trauma + amount);
    this.kickX += kx;
    this.kickY += ky;
  }

  // ---------------------------------------------------------------- bursts

  sparks(x, y, z, dx, dy, n = 10, color = '#fff6dc', speed = 420) {
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(dy, dx) + rand(-1.1, 1.1);
      const s = rand(0.35, 1) * speed;
      this.add({ kind: 'spark', x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-60, 160), g: 300, drag: 6, life: rand(0.12, 0.28), size: rand(2, 3.5), color });
    }
  }

  drops(x, y, z, dx, dy, n = 8, color = BLOOD) {
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(dy, dx) + rand(-0.8, 0.8);
      const s = rand(80, 330);
      this.add({ kind: 'drop', x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(60, 260), g: 900, drag: 1.2, life: 2, size: rand(2.2, 4.2), color, stain: true });
    }
  }

  tufts(x, y, z, dx, dy, n = 4, color = BONE) {
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(dy, dx) + rand(-1.4, 1.4);
      const s = rand(40, 200);
      this.add({ kind: 'tuft', x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(60, 200), g: 140, drag: 3.5, life: rand(0.6, 1.1), size: rand(3, 5.5), color, vr: rand(-6, 6) });
    }
  }

  dust(x, y, n = 5, spread = 14, color = '#b8b0a0', size = 7) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      this.add({ kind: 'puff', x: x + Math.cos(a) * rand(0, spread), y: y + Math.sin(a) * rand(0, spread), z: rand(0, 4), vx: Math.cos(a) * rand(10, 60), vy: Math.sin(a) * rand(10, 60), vz: rand(10, 40), g: 0, drag: 3, life: rand(0.35, 0.6), size: rand(size * 0.6, size), grow: 1.8, color });
    }
  }

  embers(x, y, n = 6, color = CANDLE) {
    for (let i = 0; i < n; i++) {
      this.add({ kind: 'ember', x: x + rand(-14, 14), y: y + rand(-8, 8), z: rand(4, 30), vx: rand(-20, 20), vy: rand(-20, 20), vz: rand(30, 90), g: -20, drag: 1.5, life: rand(0.5, 1.1), size: rand(1.4, 2.6), color });
    }
  }

  wisp(x, y, color = WISP) {
    this.add({ kind: 'wisp', x, y, z: 30, vx: rand(-8, 8), vy: 0, vz: 46, g: -10, drag: 0.6, life: 2.2, size: 9, color });
  }

  chunks(x, y, n = 8, color = '#8a8290') {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(40, 220);
      this.add({ kind: 'chunk', x, y, z: rand(4, 30), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(80, 300), g: 900, drag: 1, life: 1.4, size: rand(2.5, 5), color, vr: rand(-10, 10), bounce: true });
    }
  }

  impact(x, y, z, size = 1, color = '#fffaf0') {
    this.effect({ kind: 'impact', x, y, z, dur: 0.12, size: 26 * size, rot: rand(0, Math.PI), color });
  }

  ring(x, y, r0, r1, dur = 0.35, color = BONE, width = 4) {
    this.effect({ kind: 'ring', x, y, r0, r1, dur, color, width });
  }

  label(x, y, text, color = WISP) {
    this.effect({ kind: 'label', x, y, z: 70, dur: 0.9, text, color });
  }

  // ---------------------------------------------------------------- update

  update(dt) {
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const kd = Math.exp(-dt * 14);
    this.kickX *= kd;
    this.kickY *= kd;
    const ps = this.parts;
    let w = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.t += dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.vz -= p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.vr * dt;
      if (p.z < 0 && p.g > 0) {
        if (p.stain) {
          this.pendingDecals.push({ kind: 'splat', x: p.x, y: p.y, r: p.size * rand(1.1, 2.2), color: p.color });
          continue;
        }
        if (p.bounce && p.vz < -60) { p.z = 0; p.vz *= -0.35; p.vx *= 0.6; p.vy *= 0.6; }
        else { p.z = 0; p.vz = 0; p.vx *= 0.8; p.vy *= 0.8; }
      }
      if (p.t < p.life) ps[w++] = p;
    }
    ps.length = w;
    let k = 0;
    for (const e of this.effects) {
      e.t += dt;
      if (e.t < e.dur) this.effects[k++] = e;
    }
    this.effects.length = k;
  }

  shakeOffset(scale = 1) {
    const s = this.trauma * this.trauma * scale;
    const t = this.time * 38;
    // Smooth pseudo-noise so the shake reads as a jolt, not static.
    const n = (o) => Math.sin(t + o) * 0.6 + Math.sin(t * 1.7 + o * 2.3) * 0.4;
    const x = n(1) * 16 * s + this.kickX * scale;
    const y = n(5) * 12 * s + this.kickY * scale;
    const distance = Math.hypot(x, y);
    const limit = distance > MAX_SHAKE_OFFSET ? MAX_SHAKE_OFFSET / distance : 1;
    return { x: x * limit, y: y * limit, rot: n(9) * 0.0045 * s };
  }

  // Draw the particles. project(x, y, z) -> [sx, sy]; zoom scales sizes.
  drawParticles(ctx, project, zoom, ground) {
    for (const p of this.parts) {
      const isGround = p.kind === 'puff';
      if (isGround !== ground) continue;
      const k = p.t / p.life;
      const [sx, sy] = project(p.x, p.y, p.z);
      const s = p.size * zoom;
      switch (p.kind) {
        case 'spark': {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = s * (1 - k);
          ctx.lineCap = 'round';
          const [ex, ey] = project(p.x - p.vx * 0.03, p.y - p.vy * 0.03, p.z - p.vz * 0.03);
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
          break;
        }
        case 'drop':
          ctx.fillStyle = p.color;
          ctx.strokeStyle = INK;
          ctx.lineWidth = Math.max(1, zoom * 1.2);
          ctx.beginPath(); ctx.arc(sx, sy, s, 0, Math.PI * 2); ctx.stroke(); ctx.fill();
          break;
        case 'tuft':
          ctx.globalAlpha = 1 - k * k;
          ctx.fillStyle = p.color;
          ctx.strokeStyle = INK;
          ctx.lineWidth = Math.max(1, zoom * 1.2);
          ctx.beginPath();
          for (let i = 0; i < 3; i++) {
            const a = p.rot + i * 2.1;
            ctx.moveTo(sx + Math.cos(a) * s * 0.6 + s * 0.7, sy + Math.sin(a) * s * 0.6);
            ctx.arc(sx + Math.cos(a) * s * 0.6, sy + Math.sin(a) * s * 0.6, s * 0.7, 0, Math.PI * 2);
          }
          ctx.stroke(); ctx.fill();
          ctx.globalAlpha = 1;
          break;
        case 'puff':
          ctx.globalAlpha = (1 - k) * 0.55;
          ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.ellipse(sx, sy, s * (1 + k * (p.grow || 1)), s * (1 + k * (p.grow || 1)) * 0.75, 0, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
          break;
        case 'ember':
        case 'wisp': {
          ctx.globalCompositeOperation = 'lighter';
          const a = p.kind === 'wisp' ? Math.sin(k * Math.PI) : 1 - k;
          const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, s * 2.2);
          g.addColorStop(0, alpha('#ffffff', 0.9 * a));
          g.addColorStop(0.3, alpha(p.color, 0.7 * a));
          g.addColorStop(1, alpha(p.color, 0));
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(sx, sy, s * 2.2, 0, Math.PI * 2); ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
          break;
        }
        case 'chunk':
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(p.rot);
          ctx.globalAlpha = Math.min(1, (1 - k) * 3);
          ctx.fillStyle = p.color;
          ctx.strokeStyle = INK;
          ctx.lineWidth = Math.max(1, zoom);
          ctx.beginPath(); ctx.rect(-s, -s * 0.8, s * 2, s * 1.6); ctx.stroke(); ctx.fill();
          ctx.restore();
          break;
      }
    }
  }

  // Bake landed drops and scorch marks into the decal layer (world coords).
  bakeDecals(dctx, scale, offset) {
    if (!this.pendingDecals.length) return;
    for (const d of this.pendingDecals) {
      const x = (d.x + offset) * scale, y = (d.y + offset) * scale;
      if (d.kind === 'splat') {
        dctx.fillStyle = alpha(mix(d.color, INK, 0.3), 0.78);
        dctx.beginPath();
        dctx.arc(x, y, d.r * scale, 0, Math.PI * 2);
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * Math.PI * 2, rr = d.r * scale * rand(0.8, 1.8);
          dctx.moveTo(x + Math.cos(a) * rr + d.r * scale * 0.4, y + Math.sin(a) * rr);
          dctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr, d.r * scale * 0.4, 0, Math.PI * 2);
        }
        dctx.fill();
      } else if (d.kind === 'scorch') {
        dctx.strokeStyle = alpha(INK, 0.35);
        dctx.lineCap = 'round';
        dctx.lineWidth = d.w * scale;
        dctx.beginPath(); dctx.moveTo((d.x + offset) * scale, (d.y + offset) * scale); dctx.lineTo((d.x2 + offset) * scale, (d.y2 + offset) * scale); dctx.stroke();
        dctx.strokeStyle = alpha(d.color, 0.25);
        dctx.lineWidth = d.w * scale * 0.3;
        dctx.stroke();
      } else if (d.kind === 'crack') {
        dctx.strokeStyle = alpha(INK, 0.55);
        dctx.lineWidth = 2 * scale;
        dctx.lineCap = 'round';
        for (let i = 0; i < 7; i++) {
          let a = Math.random() * Math.PI * 2, px = x, py = y;
          dctx.beginPath(); dctx.moveTo(px, py);
          for (let j = 0; j < 4; j++) {
            a += rand(-0.6, 0.6);
            const l = d.r * scale * rand(0.15, 0.32);
            px += Math.cos(a) * l; py += Math.sin(a) * l;
            dctx.lineTo(px, py);
          }
          dctx.stroke();
        }
        dctx.fillStyle = alpha(INK, 0.25);
        dctx.beginPath(); dctx.arc(x, y, d.r * scale * 0.35, 0, Math.PI * 2); dctx.fill();
      }
    }
    this.pendingDecals.length = 0;
  }
}
