// Ring arena layouts. Each clearing has its own outline (not just a circle),
// a few standing pillars that block bodies, shots and swings, and some traps
// that fire on a fixed beat with a red warning first, so minds can learn to
// step out of them. Everything here is deterministic from world.time, so the
// server, the page and training workers all see the same traps.
//
// Shapes are written as a "norm": the distance from the middle measured in
// that shape. A point is inside the clearing when fieldNorm <= EDGE_R and
// inside the closing ring when fieldNorm <= borderR. Every norm scales
// linearly (norm(kx, ky) = k * norm(x, y)), so pulling a point back inside is
// just a matter of scaling it toward the middle.

import { DT, EDGE_R, BODY_R } from './constants.js';
import { applyDamage } from './sim.js';
import { inTurn } from './turns.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const emit = (world, e) => world.events.push(e);

// One layout per arena. Pillars are { x, y, r }. Traps:
//   spikes: { x, y, r, period, warn, up, offset, dmg }   pop up on a beat
//   vent:   { x, y, ang, len, period, warn, up, offset, dps }  a jet of flame along a line
//   drop:   { x, y, r, period, warn, offset, dmg, look }  icicles or bog bubbles that burst
//   mire:   { x, y, rx, ry, slow, look }  mud, brambles or slush that slows
export const FIELDS = {
  grove: {
    name: 'a ring of standing stones',
    shape: { kind: 'lobes', n: 5, amp: 0.07, rot: 0.3 },
    pillars: [{ x: -250, y: -150, r: 30 }, { x: 260, y: -120, r: 26 }, { x: 10, y: 285, r: 30 }],
    traps: [
      { type: 'mire', x: -300, y: 170, rx: 78, ry: 52, slow: 0.72, look: 'brambles' },
      { type: 'mire', x: 330, y: 160, rx: 66, ry: 46, slow: 0.72, look: 'brambles' },
      { type: 'spikes', x: 0, y: -300, r: 44, period: 5.5, warn: 1, up: 0.45, offset: 0, dmg: 12, look: 'thorns' },
    ],
  },
  crypt: {
    name: 'a square hall of columns',
    shape: { kind: 'squircle', p: 4.5, k: 1.04 },
    pillars: [{ x: -235, y: -235, r: 34 }, { x: 235, y: -235, r: 34 }, { x: -235, y: 235, r: 34 }, { x: 235, y: 235, r: 34 }],
    traps: [
      { type: 'spikes', x: 0, y: -330, r: 46, period: 4.2, warn: 0.9, up: 0.45, offset: 0, dmg: 12 },
      { type: 'spikes', x: 330, y: 0, r: 46, period: 4.2, warn: 0.9, up: 0.45, offset: 1.05, dmg: 12 },
      { type: 'spikes', x: 0, y: 330, r: 46, period: 4.2, warn: 0.9, up: 0.45, offset: 2.1, dmg: 12 },
      { type: 'spikes', x: -330, y: 0, r: 46, period: 4.2, warn: 0.9, up: 0.45, offset: 3.15, dmg: 12 },
    ],
  },
  frost: {
    name: 'a long frozen pond',
    shape: { kind: 'oval', a: 1.17, b: 0.84 },
    pillars: [{ x: -190, y: 0, r: 28 }, { x: 190, y: 0, r: 28 }],
    traps: [
      { type: 'drop', x: -380, y: -150, r: 50, period: 5, warn: 1.1, offset: 0, dmg: 15, look: 'icicle' },
      { type: 'drop', x: 0, y: -260, r: 50, period: 5, warn: 1.1, offset: 1.7, dmg: 15, look: 'icicle' },
      { type: 'drop', x: 380, y: 150, r: 50, period: 5, warn: 1.1, offset: 3.3, dmg: 15, look: 'icicle' },
      { type: 'drop', x: 0, y: 260, r: 50, period: 5, warn: 1.1, offset: 2.5, dmg: 15, look: 'icicle' },
      { type: 'mire', x: -410, y: 90, rx: 70, ry: 40, slow: 0.7, look: 'slush' },
      { type: 'mire', x: 410, y: -90, rx: 70, ry: 40, slow: 0.7, look: 'slush' },
    ],
  },
  ember: {
    name: 'a six-sided shrine floor',
    shape: { kind: 'poly', n: 6, rot: Math.PI / 6 },
    pillars: [{ x: 0, y: -210, r: 30 }, { x: -182, y: 105, r: 30 }, { x: 182, y: 105, r: 30 }],
    traps: [
      { type: 'vent', x: 0, y: 80, ang: Math.PI / 2, len: 260, period: 4.6, warn: 0.9, up: 0.9, offset: 0, dps: 32 },
      { type: 'vent', x: -70, y: -40, ang: Math.PI * 7 / 6, len: 260, period: 4.6, warn: 0.9, up: 0.9, offset: 1.53, dps: 32 },
      { type: 'vent', x: 70, y: -40, ang: -Math.PI / 6, len: 260, period: 4.6, warn: 0.9, up: 0.9, offset: 3.06, dps: 32 },
    ],
  },
  bog: {
    name: 'a three-lobed mire',
    shape: { kind: 'lobes', n: 3, amp: 0.13, rot: -Math.PI / 2 },
    pillars: [{ x: -120, y: 60, r: 26 }, { x: 150, y: -40, r: 24 }],
    traps: [
      { type: 'mire', x: -310, y: -170, rx: 92, ry: 58, slow: 0.6, look: 'mud' },
      { type: 'mire', x: 300, y: -200, rx: 84, ry: 54, slow: 0.6, look: 'mud' },
      { type: 'mire', x: 20, y: 330, rx: 96, ry: 56, slow: 0.6, look: 'mud' },
      { type: 'drop', x: -60, y: -250, r: 54, period: 5.6, warn: 1.1, offset: 0.6, dmg: 13, look: 'bubble' },
      { type: 'drop', x: 260, y: 160, r: 54, period: 5.6, warn: 1.1, offset: 2.5, dmg: 13, look: 'bubble' },
      { type: 'drop', x: -260, y: 180, r: 54, period: 5.6, warn: 1.1, offset: 4.3, dmg: 13, look: 'bubble' },
    ],
  },
};

export const fieldFor = (id) => FIELDS[id] || null;

// ---------------------------------------------------------------- shape

export function shapeNorm(shape, x, y) {
  if (!shape) return Math.hypot(x, y);
  switch (shape.kind) {
    case 'oval': return Math.hypot(x / shape.a, y / shape.b);
    case 'poly': {
      // A regular polygon whose sides sit a little inside the circle and whose corners poke out.
      const n = shape.n, k = (1 + Math.cos(Math.PI / n)) / 2;
      let m = 0;
      for (let i = 0; i < n; i++) {
        const a = shape.rot + (i + 0.5) * TAU / n;
        const v = x * Math.cos(a) + y * Math.sin(a);
        if (v > m) m = v;
      }
      return m / (Math.cos(Math.PI / n) / k);
    }
    case 'squircle': {
      const p = shape.p;
      return (Math.abs(x) ** p + Math.abs(y) ** p) ** (1 / p) * shape.k;
    }
    case 'lobes': {
      const d = Math.hypot(x, y);
      if (d < 1e-6) return 0;
      return d / (1 + shape.amp * Math.cos(shape.n * (Math.atan2(y, x) - shape.rot)));
    }
    default: return Math.hypot(x, y);
  }
}
export const fieldNorm = (world, x, y) => shapeNorm(world.shape, x, y);

// Outline points of the shape at norm `r`, for drawing.
export function shapePoints(shape, r, steps = 120) {
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * TAU;
    const c = Math.cos(a), s = Math.sin(a);
    const n = shapeNorm(shape, c, s) || 1;
    pts.push([c * r / n, s * r / n]);
  }
  return pts;
}

// Earliest pillar crossing along p->q, as a fraction of the path (1 if clear).
export function fieldPillarsCut(world, px, py, qx, qy) {
  let best = 1;
  const dx = qx - px, dy = qy - py, a = dx * dx + dy * dy;
  if (a < 1e-9) return 1;
  for (const p of world.pillars) {
    const fx = px - p.x, fy = py - p.y;
    const b = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - p.r * p.r;
    if (c < 0) continue; // starting inside a pillar: let it through
    const disc = b * b - 4 * a * c;
    if (disc < 0) continue;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t >= 0 && t <= 1 && t < best) best = t;
  }
  return best;
}

// ---------------------------------------------------------------- traps

// Where a beat trap is in its cycle: { warn, up, k } (k = how far into the warning).
export function trapPhase(tr, time) {
  const ph = ((time + tr.offset) % tr.period + tr.period) % tr.period;
  const up = tr.up ?? 0.12;
  const start = tr.period - up - tr.warn;
  if (ph >= tr.period - up) return { warn: false, up: true, k: 1, fresh: ph - (tr.period - up) < DT * 1.01 };
  if (ph >= start) return { warn: true, up: false, k: (ph - start) / tr.warn };
  return { warn: false, up: false, k: 0 };
}

function segDist(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1;
  const t = clamp(((x - x1) * dx + (y - y1) * dy) / l2, 0, 1);
  return Math.hypot(x - x1 - dx * t, y - y1 - dy * t);
}

// Per step: traps fire, mires slow, and the minds' danger list is rebuilt.
export function updateField(world) {
  const time = world.time;
  const fs = inTurn(world);
  for (const f of fs) f.fieldSlow = 1;
  const dangers = world.room ? null : (world.dangers = world.dangers || []);
  if (dangers) dangers.length = 0;
  for (const tr of world.fieldTraps) {
    if (tr.type === 'mire') {
      for (const f of fs) {
        if (f.st === 'dead' || f.hidden) continue;
        if (Math.hypot(f.x - tr.x, (f.y - tr.y) * tr.rx / tr.ry) < tr.rx) f.fieldSlow = Math.min(f.fieldSlow, f.cloak.oak ? 1 : tr.slow);
      }
      if (dangers) dangers.push({ x: tr.x, y: tr.y, r: tr.rx * 0.85, k: 0.35, team: -1 });
      continue;
    }
    const st = trapPhase(tr, time);
    if (tr.type === 'spikes') {
      if (dangers && (st.warn || st.up)) dangers.push({ x: tr.x, y: tr.y, r: tr.r, k: st.up ? 1 : 0.5 + 0.5 * st.k, team: -1 });
      if (st.up && st.fresh) {
        emit(world, { type: 'trapSpikes', x: tr.x, y: tr.y, r: tr.r, look: tr.look || 'spikes' });
        for (const f of fs) {
          if (f.st === 'dead' || f.hidden || Math.hypot(f.x - tr.x, f.y - tr.y) > tr.r + BODY_R * 0.4) continue;
          applyDamage(world, f, null, tr.dmg, 0, 0, 140, 0.25, 'spikes');
        }
      }
    } else if (tr.type === 'drop') {
      if (dangers && st.warn) dangers.push({ x: tr.x, y: tr.y, r: tr.r, k: 0.5 + 0.5 * st.k, team: -1 });
      if (st.up && st.fresh) {
        emit(world, { type: 'trapDrop', x: tr.x, y: tr.y, r: tr.r, look: tr.look });
        for (const f of fs) {
          if (f.st === 'dead' || f.hidden) continue;
          const dx = f.x - tr.x, dy = f.y - tr.y, d = Math.hypot(dx, dy);
          if (d > tr.r + BODY_R * 0.4) continue;
          applyDamage(world, f, null, tr.dmg, d > 1 ? dx / d : 1, d > 1 ? dy / d : 0, 220, 0.3, 'spikes');
        }
      }
    } else if (tr.type === 'vent') {
      const x2 = tr.x + Math.cos(tr.ang) * tr.len, y2 = tr.y + Math.sin(tr.ang) * tr.len;
      if (dangers && (st.warn || st.up)) dangers.push({ x: tr.x, y: tr.y, x2, y2, r: 24, k: st.up ? 1 : 0.5 + 0.5 * st.k, team: -1 });
      if (st.up) {
        tr.tick = (tr.tick || 0) + DT;
        if (st.fresh) emit(world, { type: 'trapVent', x: tr.x, y: tr.y, x2, y2 });
        if (tr.tick >= 0.2) {
          tr.tick -= 0.2;
          for (const f of fs) {
            if (f.st === 'dead' || f.hidden || segDist(f.x, f.y, tr.x, tr.y, x2, y2) > 24 + BODY_R * 0.5) continue;
            applyDamage(world, f, null, tr.dps * 0.2, 0, 0, 0, 0, 'trap');
          }
        }
      } else tr.tick = 0;
    }
  }
}

// A safe spot near (x, y): inside the shape, out of pillars.
export function fieldSafeSpot(world, x, y, margin = 40) {
  let px = x, py = y;
  const n = shapeNorm(world.shape, px, py), lim = EDGE_R - margin;
  if (n > lim) { px *= lim / n; py *= lim / n; }
  for (const p of world.pillars || []) {
    const dx = px - p.x, dy = py - p.y, d = Math.hypot(dx, dy), min = p.r + BODY_R + 8;
    if (d < min) { const k = d > 1e-3 ? min / d : 1; px = p.x + (d > 1e-3 ? dx : min) * (d > 1e-3 ? k : 1); py = p.y + (d > 1e-3 ? dy * k : 0); }
  }
  return { x: px, y: py };
}
