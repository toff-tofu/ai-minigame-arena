// Draws a bout: a 3/4 view of a candle-lit clearing, depth-sorted vessels and
// props, spell telegraphs and the closing ring, with particles, shake and
// hit flashes layered on top. Reads any world-like object (live sim or a
// network snapshot view) and never changes it.

import { ARENA_R, EDGE_R, BODY_R, WEAPONS, SPELLS, DEFAULT_LOOK, spellKind } from '../sim/constants.js';
import { drawVessel, drawSigil, shade3, cloud, taper, bez, INK, BONE, BLOOD, CANDLE, WISP, SIDE, TILT, alpha, mix } from './art.js';
import { Fx } from './fx.js';
import { AIR_KINDS, drawArcanaGround, drawCastTelegraph, drawArcanaItem, drawArcanaOver, cageThorns, arcanaEvent, drawConeEffect } from './arcana-art.js';
import { play } from '../audio.js';
import { makeRng } from '../sim/rng.js';
import { fieldFor, shapeNorm, shapePoints, trapPhase } from '../sim/field.js';
import { paintTerrain, paintDetails } from './terrain.js';

const FLOOR_HALF = 700; // world units covered by the floor canvas, each way
const FLOOR_SCALE = 1.25; // floor canvas pixels per world unit
const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const easeOut = (k) => 1 - (1 - k) * (1 - k);
const smoothFall = (k) => (k < 0.7 ? 0 : ((k - 0.7) / 0.3) ** 2);
function lerpAngle(a, b, k) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * k;
}

// ---------------------------------------------------------------- static scene

// Each arena is a palette plus a mix of props. They share the ritual ring.
export const THEMES = {
  grove: {
    floor: ['#41594b', '#34483f', '#25332e'], patch: ['rgba(30,44,38,0.35)', 'rgba(90,120,96,0.18)'], speck: ['rgba(22,32,28,0.5)', 'rgba(150,180,140,0.22)'],
    flat: '#5d5866', flame: CANDLE, leaf: ['#1d2a24', '#27392f', '#35503f'], trunk: '#2a2030', grass: ['#2e4136', '#6c8a68'], moss: '#4a6646', stone: ['#5b5468', '#3f384d', '#7a7287'],
    props: { tree: 40, bush: 14, mushroom: 16, skull: 4, tuft: 300, stone: 7 },
  },
  crypt: {
    floor: ['#4d4753', '#3c3644', '#28232f'], patch: ['rgba(26,20,30,0.35)', 'rgba(140,130,150,0.12)'], speck: ['rgba(20,14,24,0.5)', 'rgba(200,190,210,0.12)'],
    flat: '#615a6c', flame: '#f4c56a', leaf: ['#221c27', '#2b2333', '#382e42'], trunk: '#251c2b', grass: ['#2c2632', '#5e5468'], moss: '#4d5a4a', stone: ['#6a6374', '#48414f', '#8b8496'],
    tiles: true, bare: true,
    props: { tree: 14, grave: 16, skull: 16, bones: 12, tuft: 60, stone: 8 },
  },
  frost: {
    floor: ['#8b9fae', '#6f8396', '#475769'], patch: ['rgba(50,64,84,0.22)', 'rgba(230,240,248,0.14)'], speck: ['rgba(40,54,70,0.35)', 'rgba(240,248,255,0.35)'],
    flat: '#5f6f82', flame: '#9fe8ff', leaf: ['#3e5060', '#53677a', '#6e8599'], trunk: '#3a3444', grass: ['#7d8f9e', '#e8f2f6'], moss: '#d8e6ee', stone: ['#8796a6', '#5d6b7c', '#c8d6e2'],
    bare: true, snow: true,
    props: { tree: 30, crystal: 16, tuft: 120, stone: 9, skull: 2 },
  },
  ember: {
    floor: ['#4b3431', '#392725', '#231817'], patch: ['rgba(20,10,10,0.4)', 'rgba(160,80,50,0.14)'], speck: ['rgba(16,8,8,0.5)', 'rgba(255,150,90,0.18)'],
    flat: '#5e4a48', flame: '#ff8a3a', leaf: ['#2a1b1c', '#3a2424', '#4c2d2a'], trunk: '#21171a', grass: ['#3b2724', '#8a5a40'], moss: '#6b3a2a', stone: ['#5a4646', '#3a2a2c', '#7b6260'],
    bare: true, cracks: true,
    props: { tree: 16, stone: 12, skull: 6, tuft: 70, brazier: 6 },
  },
  bog: {
    floor: ['#3f4c36', '#313c2b', '#1f281d'], patch: ['rgba(20,30,18,0.4)', 'rgba(110,140,90,0.15)'], speck: ['rgba(16,24,14,0.5)', 'rgba(150,170,110,0.2)'],
    flat: '#555a52', flame: '#c6f07a', leaf: ['#1b261c', '#243323', '#30442e'], trunk: '#2a2226', grass: ['#2c3c26', '#7c9a5c'], moss: '#5c7a48', stone: ['#575f55', '#3a4039', '#788374'],
    pools: true,
    props: { tree: 44, bush: 18, mushroom: 34, reed: 60, tuft: 220, stone: 5 },
  },
};

const scenes = new Map();
function buildScene(id = 'grove') {
  const T = THEMES[id] || THEMES.grove;
  if (scenes.has(id)) return scenes.get(id);
  const field = fieldFor(id);
  const shape = field?.shape || null;
  const rng = makeRng(1337);
  const size = Math.round(FLOOR_HALF * 2 * FLOOR_SCALE);
  const floor = document.createElement('canvas');
  floor.width = floor.height = size;
  const g = floor.getContext('2d');
  const W = (v) => (v + FLOOR_HALF) * FLOOR_SCALE; // world -> floor px
  const S = (v) => v * FLOOR_SCALE;
  const norm = (x, y) => shapeNorm(shape, x, y);
  // Play area factor: solid inside the clearing, fading out past its edge.
  const inside = (x, y) => clamp(1 - (norm(x, y) - (EDGE_R - 10)) / 150, 0, 1) ** 1.4;
  const outline = (r, steps = 160) => {
    const pts = shapePoints(shape, r, steps);
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(W(x), W(y)) : g.moveTo(W(x), W(y))));
    g.closePath();
  };

  g.fillStyle = '#17121c';
  g.fillRect(0, 0, size, size);
  paintTerrain(g, size, FLOOR_HALF, FLOOR_SCALE, { id, seed: 11 + id.length * 7, inside, res: 0.5 });
  paintDetails(g, W, S, id, makeRng(91), inside, EDGE_R + 10);

  // Slowing ground (mud, brambles, slush) belongs to the arena's layout.
  for (const tr of field?.traps || []) {
    if (tr.type !== 'mire') continue;
    paintMire(g, W, S, tr, rng);
  }
  // A worn trench where the trees (or walls) stop you, following the shape.
  g.save();
  outline(EDGE_R + 4);
  g.strokeStyle = 'rgba(14,9,18,0.55)'; g.lineWidth = S(16); g.stroke();
  g.strokeStyle = 'rgba(14,9,18,0.35)'; g.lineWidth = S(34); g.stroke();
  g.restore();
  // Carved ritual ring where the fight starts, in the clearing's own shape.
  g.strokeStyle = 'rgba(214,200,180,0.2)';
  g.lineWidth = S(9);
  outline(ARENA_R - 4); g.stroke();
  g.strokeStyle = 'rgba(20,14,24,0.45)';
  g.lineWidth = S(2);
  outline(ARENA_R - 10); g.stroke();
  outline(ARENA_R + 2); g.stroke();
  g.strokeStyle = 'rgba(30,20,34,0.6)';
  g.lineWidth = S(2.2);
  g.lineCap = 'round';
  const runeAt = shapePoints(shape, ARENA_R - 4, 40);
  runeAt.forEach(([cx, cy], i) => {
    const a = Math.atan2(cy, cx), t = a + Math.PI / 2;
    const ux = Math.cos(t), uy = Math.sin(t), vx = Math.cos(a), vy = Math.sin(a);
    g.beginPath();
    const k = i % 4;
    g.moveTo(W(cx - ux * 4), W(cy - uy * 4)); g.lineTo(W(cx + ux * 4), W(cy + uy * 4));
    if (k === 0) { g.moveTo(W(cx), W(cy)); g.lineTo(W(cx + vx * 3.5), W(cy + vy * 3.5)); }
    if (k === 1) { g.moveTo(W(cx - ux * 4), W(cy - uy * 4)); g.lineTo(W(cx + vx * 3.5), W(cy + vy * 3.5)); }
    if (k === 2) { g.moveTo(W(cx + ux * 4), W(cy + uy * 4)); g.lineTo(W(cx - vx * 3.5), W(cy - vy * 3.5)); }
    g.stroke();
  });
  g.strokeStyle = 'rgba(214,200,180,0.12)';
  g.lineWidth = S(5);
  g.beginPath();
  for (let i = 0; i <= 7; i++) {
    const a = -Math.PI / 2 + (i * TAU * 3) / 7;
    const x = W(Math.cos(a) * 160), y = W(Math.sin(a) * 160);
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.stroke();
  g.beginPath(); g.arc(W(0), W(0), S(170), 0, TAU); g.stroke();
  g.fillStyle = 'rgba(214,200,180,0.06)';
  g.beginPath(); g.arc(W(0), W(0), S(46), 0, TAU); g.fill();
  // Pillars leave a ring of shadow and rubble at their feet.
  for (const p of field?.pillars || []) {
    const gr = g.createRadialGradient(W(p.x + 8), W(p.y + 10), S(p.r * 0.6), W(p.x + 8), W(p.y + 10), S(p.r * 2.2));
    gr.addColorStop(0, 'rgba(12,8,16,0.55)'); gr.addColorStop(1, 'rgba(12,8,16,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(W(p.x + 8), W(p.y + 10), S(p.r * 2.2), 0, TAU); g.fill();
    for (let i = 0; i < 6; i++) {
      const a = rng.range(0, TAU), r = p.r + rng.range(4, 18);
      g.fillStyle = mix(T.stone[1], '#1a1420', 0.3);
      g.beginPath(); g.ellipse(W(p.x + Math.cos(a) * r), W(p.y + Math.sin(a) * r), S(rng.range(2, 4.5)), S(rng.range(1.5, 3)), rng.range(0, 3), 0, TAU); g.fill();
    }
  }

  // Props, placed once, following the clearing's outline.
  const P = T.props;
  const props = [];
  const onEdge = (r0, r1, a) => { const n = shapeNorm(shape, Math.cos(a), Math.sin(a)) || 1; const r = rng.range(r0, r1) / n; return [Math.cos(a) * r, Math.sin(a) * r]; };
  const nCandles = 14;
  for (let i = 0; i < nCandles; i++) {
    const a = (i / nCandles) * TAU + 0.11;
    const n = shapeNorm(shape, Math.cos(a), Math.sin(a)) || 1, r = (ARENA_R + 18) / n;
    props.push({ kind: 'candle', x: Math.cos(a) * r, y: Math.sin(a) * r, h: rng.range(9, 15), phase: rng.range(0, 10) });
  }
  const ring = (n, kind, r0, r1, extra = () => ({}), a0 = 0, a1 = TAU) => {
    for (let i = 0; i < (n || 0); i++) {
      const [x, y] = onEdge(r0, r1, rng.range(a0, a1));
      props.push({ kind, x, y, seed: rng.seed(), ...extra() });
    }
  };
  ring(P.stone, 'stone', EDGE_R - 6, EDGE_R + 18, () => ({ h: rng.range(34, 58), w: rng.range(18, 26), rune: rng.chance(0.5) }));
  ring(P.tree, 'tree', EDGE_R + 50, EDGE_R + 220, () => ({ h: rng.range(170, 260), w: rng.range(14, 22) }), Math.PI * 1.02, Math.PI * 1.98);
  ring(P.bush, 'bush', EDGE_R + 40, EDGE_R + 120, () => ({ s: rng.range(40, 70) }), -0.05, Math.PI + 0.05);
  ring(P.mushroom, 'mushroom', ARENA_R - 30, EDGE_R + 8, () => ({ s: rng.range(0.7, 1.3) }));
  ring(P.skull, 'skull', ARENA_R + 6, EDGE_R, () => ({ s: rng.range(0.9, 1.2) }));
  ring(P.grave, 'grave', EDGE_R + 4, EDGE_R + 70, () => ({ h: rng.range(30, 46), w: rng.range(20, 28), lean: rng.range(-0.15, 0.15) }));
  ring(P.bones, 'bones', ARENA_R - 40, EDGE_R, () => ({ rot: rng.range(0, TAU) }));
  ring(P.crystal, 'crystal', ARENA_R + 10, EDGE_R + 40, () => ({ h: rng.range(22, 44), lean: rng.range(-0.3, 0.3) }));
  ring(P.brazier, 'brazier', ARENA_R + 30, ARENA_R + 34, () => ({ phase: rng.range(0, 10) }));
  ring(P.reed, 'reed', ARENA_R - 10, EDGE_R + 30, () => ({ s: rng.range(0.8, 1.4), lean: rng.range(-0.3, 0.3) }));
  for (let i = 0; i < (P.tuft || 0); i++) {
    const a = rng.range(0, TAU), r = Math.sqrt(rng.next()) * (EDGE_R + 10);
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (norm(x, y) > EDGE_R + 10) continue;
    if (r < 190 && rng.chance(0.7)) continue;
    props.push({ kind: 'tuft', x, y, s: rng.range(0.7, 1.3), lean: rng.range(-0.3, 0.3) });
  }
  for (const p of field?.pillars || []) props.push({ kind: 'pillar', x: p.x, y: p.y, r: p.r, seed: rng.seed(), h: p.r * 3.2 + rng.range(0, 20) });
  const scene = { floor, props, theme: T, id, field };
  scenes.set(id, scene);
  return scene;
}

// Mud, brambles and slush painted into the floor where a mire trap sits.
function paintMire(g, W, S, tr, rng) {
  const look = tr.look;
  g.save();
  g.translate(W(tr.x), W(tr.y));
  const rx = S(tr.rx), ry = S(tr.ry);
  if (look === 'mud') {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    gr.addColorStop(0, '#1c1a12'); gr.addColorStop(0.7, '#2a2618'); gr.addColorStop(1, 'rgba(42,38,24,0)');
    g.fillStyle = gr; g.scale(1, ry / rx); g.beginPath(); g.arc(0, 0, rx * 1.1, 0, TAU); g.fill(); g.scale(1, rx / ry);
    g.strokeStyle = 'rgba(200,220,170,0.22)'; g.lineWidth = S(1.4);
    for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(rng.range(-rx, rx) * 0.5, rng.range(-ry, ry) * 0.5, S(rng.range(5, 12)), S(rng.range(2, 5)), 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    for (let i = 0; i < 10; i++) { g.fillStyle = 'rgba(120,140,70,0.5)'; g.beginPath(); g.arc(rng.range(-rx, rx) * 0.7, rng.range(-ry, ry) * 0.7, S(rng.range(1, 2.4)), 0, TAU); g.fill(); }
  } else if (look === 'slush') {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    gr.addColorStop(0, 'rgba(120,150,175,0.75)'); gr.addColorStop(1, 'rgba(120,150,175,0)');
    g.fillStyle = gr; g.scale(1, ry / rx); g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.scale(1, rx / ry);
    g.fillStyle = 'rgba(230,240,248,0.5)';
    for (let i = 0; i < 18; i++) { g.beginPath(); g.ellipse(rng.range(-rx, rx) * 0.6, rng.range(-ry, ry) * 0.6, S(rng.range(2, 5)), S(rng.range(1, 2.5)), rng.range(0, 3), 0, TAU); g.fill(); }
  } else {
    // Brambles: a tangle of thorny stems over a dark patch.
    g.fillStyle = 'rgba(20,26,18,0.45)'; g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.fill();
    g.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const a = rng.range(0, TAU), r = rng.range(0, 0.8);
      let x = Math.cos(a) * rx * r, y = Math.sin(a) * ry * r, h = rng.range(0, TAU);
      g.strokeStyle = rng.chance(0.5) ? '#3a2a20' : '#4a3a24'; g.lineWidth = S(rng.range(1.4, 2.4));
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) { h += rng.range(-1, 1); x += Math.cos(h) * S(8); y += Math.sin(h) * S(5); g.lineTo(x, y); }
      g.stroke();
      g.fillStyle = '#c8b89a'; g.beginPath(); g.arc(x, y, S(0.9), 0, TAU); g.fill();
    }
    for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(160,40,60,0.8)'; g.beginPath(); g.arc(rng.range(-rx, rx) * 0.6, rng.range(-ry, ry) * 0.6, S(1.6), 0, TAU); g.fill(); }
  }
  g.restore();
}

// ---------------------------------------------------------------- arena view

function newAnim() {
  return { walk: 0, facing: 1, sx: 1, sy: 1, vsx: 0, vsy: 0, blinkT: 2 + Math.random() * 3, deadT: 0, footT: 0, hurtT: 0 };
}

export class Arena {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = { labels: false, aimLines: false, mine: 0, shake: 1, cardNames: [[], []], cardSigils: [[], []], ghostMark: null, ...opts };
    this.fx = new Fx();
    this.scene = buildScene(opts.arena || 'grove');
    this.decals = document.createElement('canvas');
    this.decals.width = this.decals.height = this.scene.floor.width;
    this.dctx = this.decals.getContext('2d');
    this.cam = { x: 0, y: 0, zoom: 0.7, focusX: 0, focusY: 0, focusT: 0 };
    this.anim = [];
    this.world = null;
    this.time = 0;
    this.screenFlash = 0;
    this.hurtPulse = 0;
    this.decalFade = 0;
    this.W = 1;
    this.H = 1;
    this.resize();
  }

  setWorld(w) {
    this.world = w;
    this.ensureAnims();
  }

  setArena(id) {
    if (this.scene.id === id) return;
    this.scene = buildScene(id);
  }

  ensureAnims() {
    const n = this.world?.fighters.length || 0;
    while (this.anim.length < n) this.anim.push(newAnim());
  }

  // Your team is candle gold and the other team is blood, whichever side you are on.
  col(i) {
    const fs = this.world?.fighters;
    if (!fs) return SIDE[i] || SIDE[1];
    const mine = fs[this.opts.mine]?.team ?? 0;
    const t = fs[i]?.team ?? i;
    return t === mine ? SIDE[0] : SIDE[1];
  }

  reset(snap = true) {
    this.fx.clear();
    this.dctx.clearRect(0, 0, this.decals.width, this.decals.height);
    this.anim = [];
    this.cam.focusT = 0;
    this.screenFlash = 0;
    this.hurtPulse = 0;
    if (snap && this.world) this.updateCamera(1, true);
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.maxDpr ??= Math.min(2, globalThis.devicePixelRatio || 1);
    const dpr = this.maxDpr;
    this.dpr = dpr;
    this.W = Math.max(1, r.width);
    this.H = Math.max(1, r.height);
    const w = Math.round(this.W * dpr), h = Math.round(this.H * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const ctx = this.ctx;
    this.vignette = ctx.createRadialGradient(this.W / 2, this.H * 0.48, Math.min(this.W, this.H) * 0.35, this.W / 2, this.H * 0.5, Math.max(this.W, this.H) * 0.78);
    this.vignette.addColorStop(0, 'rgba(20,12,26,0)');
    this.vignette.addColorStop(1, 'rgba(20,12,26,0.72)');
  }

  project(x, y, z = 0) {
    const c = this.cam;
    return [this.W / 2 + (x - c.x) * c.zoom, this.H / 2 + ((y - c.y) * TILT - z) * c.zoom];
  }

  // Screen point (CSS pixels on the canvas) to a spot at height z.
  unproject(sx, sy, z = 0) {
    const c = this.cam;
    return { x: c.x + (sx - this.W / 2) / c.zoom, y: c.y + ((sy - this.H / 2) / c.zoom + z) / TILT };
  }

  // ---------------------------------------------------------------- events

  onEvents(events, { sound = true } = {}) {
    const w = this.world;
    if (!w) return;
    this.ensureAnims();
    const fx = this.fx;
    const shk = this.opts.shake;
    const snd = (name, o = {}) => { if (sound) play(name, o); };
    for (const e of events) {
      const pan = e.x !== undefined ? clamp((e.x - this.cam.x) / 700, -0.8, 0.8) : 0;
      switch (e.type) {
        case 'swing': {
          const f = w.fighters[e.who];
          const wpn = WEAPONS[e.weapon];
          if (e.ranged) { this.anim[e.who].vsx += 1.2; break; }
          fx.effect({ kind: 'slash', x: f.x, y: f.y, aim: e.aim, arc: e.spin ? TAU * 0.98 : Math.min(wpn.arc, 2.5), reach: wpn.reach + 6, dir: e.combo % 2 ? -1 : 1, dur: e.weapon === 'hammer' ? 0.2 : 0.14, color: this.col(e.who), heavy: e.last, weapon: e.weapon, who: e.who });
          const a = this.anim[e.who];
          a.vsx += 2.2; a.vsy -= 2.2;
          fx.dust(f.x - Math.cos(e.aim) * 8, f.y - Math.sin(e.aim) * 8, 2, 6, '#8f8a7c', 5);
          snd('swing', { weapon: e.weapon, pan });
          break;
        }
        case 'hit': {
          const target = w.fighters[e.to];
          if (e.kind === 'burn') {
            fx.embers(e.x, e.y, 2, BLOOD);
            fx.dust(e.x, e.y, 1, 10, '#2a1f2c', 9);
            snd('burn', { pan, gap: 0.2 });
            if (e.to === this.opts.mine) this.hurtPulse = Math.max(this.hurtPulse, 0.35);
            break;
          }
          if (e.tick) {
            // Bleeding, witchfire, leeching: small and steady.
            fx.drops(e.x, e.y, 26, 0, -1, 2, e.kind === 'flame' ? '#7fe0a0' : BLOOD);
            if (e.to === this.opts.mine) this.hurtPulse = Math.max(this.hurtPulse, 0.25);
            break;
          }
          const heavy = e.heavy;
          const z = 28;
          fx.impact(e.x - e.dx * 10, e.y - e.dy * 10, z, heavy ? 1.5 : 1);
          fx.sparks(e.x, e.y, z, e.dx, e.dy, heavy ? 16 : 9);
          fx.drops(e.x, e.y, z, e.dx, e.dy, heavy ? 12 : 6);
          fx.tufts(e.x, e.y, 40, e.dx, e.dy, heavy ? 5 : 3, target.look?.wool || BONE);
          fx.shake((heavy ? 0.42 : 0.26) * shk, e.dx * (heavy ? 10 : 5) * shk, e.dy * TILT * (heavy ? 10 : 5) * shk);
          if (heavy) fx.ring(e.x, e.y, 12, 70, 0.26, BONE, 3);
          const a = this.anim[e.to];
          a.vsx -= 3.2; a.vsy += 3.2; a.hurtT = 0.3;
          if (e.to === this.opts.mine) this.hurtPulse = 1;
          snd('hit', { heavy, pan });
          break;
        }
        case 'cast':
          snd('cast', { pan });
          break;
        case 'blast': {
          fx.effect({ kind: 'beam', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, dur: 0.24, color: this.col(e.who) });
          fx.sparks(e.x2, e.y2, 24, e.x2 - e.x1, e.y2 - e.y1, 12, this.col(e.who));
          fx.pendingDecals.push({ kind: 'scorch', x: e.x1, y: e.y1, x2: e.x2, y2: e.y2, w: 16, color: this.col(e.who) });
          if (e.blocked) fx.chunks(e.x2, e.y2, 6);
          fx.shake(0.32 * shk, -(e.x2 - e.x1) / 120 * shk, 0);
          this.screenFlash = Math.max(this.screenFlash, 0.12);
          snd('blast', { pan });
          break;
        }
        case 'bloomMark':
          snd('mark', { pan });
          break;
        case 'bloomErupt': {
          const spikes = [];
          for (let i = 0; i < 13; i++) {
            const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * e.r * 0.85;
            spikes.push({ dx: Math.cos(a) * r, dy: Math.sin(a) * r, h: 26 + Math.random() * 30, w: 6 + Math.random() * 5, lean: (Math.random() - 0.5) * 0.5 });
          }
          spikes.sort((p, q) => p.dy - q.dy);
          fx.effect({ kind: 'spikes', x: e.x, y: e.y, r: e.r, dur: 0.7, spikes, color: this.col(e.who) });
          fx.dust(e.x, e.y, 12, e.r * 0.7, '#6d6158', 12);
          fx.chunks(e.x, e.y, 7, '#4a3a42');
          fx.pendingDecals.push({ kind: 'crack', x: e.x, y: e.y, r: e.r });
          fx.shake(0.3 * shk);
          snd('bloom', { pan });
          break;
        }
        case 'quake':
          fx.ring(e.x, e.y, 14, e.r, 0.34, BONE, 5);
          fx.dust(e.x, e.y, 14, e.r * 0.6, '#8f8a7c', 10);
          fx.pendingDecals.push({ kind: 'crack', x: e.x, y: e.y, r: e.r * 0.8 });
          fx.shake(0.34 * shk, 0, 6 * shk);
          snd('bloom', { pan });
          break;
        case 'wallRise':
          fx.chunks(e.x, e.y, 10);
          fx.dust(e.x, e.y, 10, 60, '#8f8a7c', 10);
          fx.shake(0.2 * shk);
          snd('wall', { pan });
          break;
        case 'wallFall':
          fx.chunks(e.x, e.y, 9);
          fx.dust(e.x, e.y, 8, 60, '#8f8a7c', 10);
          snd('wallFall', { pan });
          break;
        case 'seeker':
          fx.ring(e.x, e.y, 10, 40, 0.3, this.col(e.who), 2);
          snd('seeker', { pan });
          break;
        case 'shotPop':
          fx.sparks(e.x, e.y, 22, 0, -1, 7, this.col(e.who), 220);
          fx.ring(e.x, e.y, 4, 26, 0.25, this.col(e.who), 2);
          snd('pop', { pan, gap: 0.03 });
          break;
        case 'grasp': {
          fx.effect({ kind: 'tendril', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, caught: e.caught, dur: e.caught ? 0.45 : 0.3, color: this.col(e.who), seed: Math.random() * 10 });
          if (e.caught) { fx.shake(0.28 * shk); fx.dust(e.x2, e.y2, 6, 14, '#8f8a7c', 8); }
          snd('grasp', { pan });
          break;
        }
        case 'mend': {
          fx.ring(e.x, e.y, 8, 54, 0.5, '#9fe8a4', 3);
          if (e.r) fx.ring(e.x, e.y, 30, e.r, 0.6, alpha('#9fe8a4', 0.6), 2);
          for (let i = 0; i < 3; i++) fx.wisp(e.x + (Math.random() - 0.5) * 30, e.y + (Math.random() - 0.5) * 20, '#9fe8a4');
          if (e.amount > 0.5) fx.label(e.x, e.y, `+${Math.round(e.amount)}`, '#9fe8a4');
          snd('mend', { pan });
          break;
        }
        case 'dash':
          fx.dust(e.x, e.y, 6, 8, '#9c9483', 8);
          snd('dash', { pan });
          break;
        case 'trapSpikes':
          fx.dust(e.x, e.y, 6, e.r, '#8f8a7c', 8);
          snd('clang', { pan, gap: 0.05 });
          break;
        case 'trapDrop':
          if (e.look === 'icicle') { fx.chunks(e.x, e.y, 10, '#d8f0ff'); fx.ring(e.x, e.y, 6, e.r, 0.3, '#d8f0ff', 3); snd('clang', { pan }); }
          else { fx.ring(e.x, e.y, 6, e.r, 0.35, '#c6f07a', 3); fx.sparks(e.x, e.y, 6, 0, -1, 10, '#9fbf5a', 180); snd('pop', { pan }); }
          fx.shake(0.15 * shk);
          break;
        case 'trapVent':
          for (let i = 0; i < 5; i++) fx.embers(e.x + (e.x2 - e.x) * i / 5, e.y + (e.y2 - e.y) * i / 5, 2, '#ff8a3a');
          snd('blast', { pan, gap: 0.1 });
          break;
        case 'clang':
          fx.sparks(e.x, e.y, 30, 0, -1, 12, CANDLE, 360);
          fx.label(e.x, e.y, 'Blocked', BONE);
          snd('clang', { pan });
          break;
        case 'ko': {
          fx.shake(0.85 * shk);
          fx.drops(e.x, e.y, 30, 0, 1, 18);
          fx.tufts(e.x, e.y, 40, 0, -1, 10, w.fighters[e.who].look?.wool || BONE);
          fx.wisp(e.x, e.y, WISP);
          fx.ring(e.x, e.y, 10, 140, 0.6, BONE, 4);
          this.screenFlash = 0.5;
          this.cam.focusX = e.x;
          this.cam.focusY = e.y;
          this.cam.focusT = 1.6;
          snd('ko');
          break;
        }
        case 'begin':
          snd('begin');
          break;
        case 'ringMoves':
        case 'sudden':
          snd('ring');
          break;
        default:
          arcanaEvent(this, e, snd, pan, shk);
      }
    }
  }

  // ---------------------------------------------------------------- update

  updateAnims(dt) {
    const w = this.world;
    this.ensureAnims();
    w.fighters.forEach((f, i) => {
      const a = this.anim[i];
      const vx = f.vx + (f.kx || 0), vy = f.vy + (f.ky || 0);
      const speed = Math.hypot(vx, vy);
      const c = Math.cos(f.aim);
      if (f.st !== 'dead') {
        if (c > 0.22) a.facing = 1;
        else if (c < -0.22) a.facing = -1;
      }
      if ((f.st === 'free' || f.st === 'attack' || f.st === 'cast') && speed > 30) {
        a.walk += dt * (7 + (speed / 235) * 9);
        a.footT += dt;
        if (a.footT > 0.26) {
          a.footT = 0;
          this.fx.dust(f.x, f.y + 2, 1, 4, '#8a8476', 4);
        }
      } else {
        a.walk += (Math.round(a.walk / Math.PI) * Math.PI - a.walk) * Math.min(1, dt * 10);
      }
      a.vsx += (-(a.sx - 1) * 260 - a.vsx * 16) * dt;
      a.vsy += (-(a.sy - 1) * 260 - a.vsy * 16) * dt;
      a.sx = clamp(a.sx + a.vsx * dt, 0.7, 1.35);
      a.sy = clamp(a.sy + a.vsy * dt, 0.7, 1.35);
      a.blinkT -= dt;
      if (a.blinkT < -0.12) a.blinkT = 2 + Math.random() * 3.5;
      a.deadT = f.st === 'dead' ? a.deadT + dt : 0;
      if (a.hurtT > 0) a.hurtT -= dt;
      if (f.st === 'dash' && Math.random() < 0.9) {
        this.fx.effect({ kind: 'after', x: f.x, y: f.y, pose: this.poseFor(f, a), dur: 0.22, color: this.col(i) });
      }
    });
  }

  poseFor(f, a) {
    const look = f.look || DEFAULT_LOOK;
    const loadout = f.loadout;
    const aim = f.aim;
    const sa = Math.atan2(Math.sin(aim) * TILT, Math.cos(aim));
    const rest = a.facing > 0 ? -0.55 : Math.PI + 0.55;
    let weaponAngle = rest, showWeapon = true, mouth = 0, cast = false, roll = 0;
    const moving = Math.hypot(f.vx, f.vy) > 30 && (f.st === 'free' || f.st === 'attack' || f.st === 'cast');
    let tilt = moving ? Math.sin(a.walk) * 0.06 : 0;
    let sx = a.sx, sy = a.sy;
    if (f.st === 'attack') {
      const wpn = f.weapon || WEAPONS[loadout.weapon];
      const step = wpn.combo[f.atk.i] || wpn.combo[0];
      const dir = (f.atk.i % 2 ? -1 : 1) * a.facing;
      const half = Math.min(wpn.arc, 2.4) / 2;
      const start = sa - dir * (half + 0.55), end = step.spin ? start + dir * TAU : sa + dir * half;
      if (f.atk.phase === 0) {
        const k = clamp(f.atk.t / step.windup, 0, 1);
        weaponAngle = lerpAngle(rest, start, easeOut(k));
        sx *= 1 + 0.08 * k; sy *= 1 - 0.08 * k;
      } else if (f.atk.phase === 1) {
        const k = clamp(f.atk.t / step.active, 0, 1);
        weaponAngle = start + (end - start) * easeOut(k);
        mouth = 1;
        tilt += Math.cos(aim) * 0.12 * a.facing;
      } else {
        const k = clamp(f.atk.t / step.recover, 0, 1);
        weaponAngle = lerpAngle(end, rest, k * k);
      }
    } else if (f.st === 'cast') {
      cast = f.cast.phase === 0;
      weaponAngle = a.facing > 0 ? 0.9 : Math.PI - 0.9;
    } else if (f.st === 'dash') {
      showWeapon = false;
      sx *= 1.25; sy *= 0.82;
    }
    const special = WEAPONS[loadout.weapon]?.special;
    if (f.st === 'attack' && (special === 'bow' || special === 'draw')) weaponAngle = sa; // draw and loose along the aim
    if (f.chakOut || f.rodOut) showWeapon = false;
    const dead = f.st === 'dead';
    return {
      look, loadout, facing: a.facing,
      back: !dead && Math.sin(aim) < -0.62,
      t: this.time + f.side * 1.7, walk: a.walk,
      hop: moving ? Math.abs(Math.sin(a.walk)) * 3.4 : Math.abs(Math.sin((this.time + f.side) * 2.4)) * 0.7,
      tilt, sx, sy,
      flash: f.flash > 0.02, hurt: f.st === 'hurt' || a.hurtT > 0.15, dead, deadT: a.deadT,
      blink: a.blinkT < 0, lookX: Math.cos(aim) * a.facing, lookY: Math.sin(aim) * 0.8,
      weaponAngle, showWeapon: showWeapon && !dead, weaponFront: Math.sin(aim) > -0.35,
      cast, castColor: this.col(f.side), roll, mouth, glow: cast,
    };
  }

  updateCamera(dt, snap = false) {
    const w = this.world;
    const c = this.cam;
    // Frame everyone still standing (or everyone, once the fight is over).
    let fs = w.fighters.filter((f) => f.st !== 'dead');
    if (fs.length < 2) fs = w.fighters;
    const xs = fs.map((f) => f.x), ys = fs.map((f) => f.y);
    const ax = Math.min(...xs), bx = Math.max(...xs), ay = Math.min(...ys), by = Math.max(...ys);
    let cx = (ax + bx) / 2, cy = (ay + by) / 2;
    const dx = bx - ax, dy = by - ay;
    const base = Math.min(this.W / 1240, this.H / (1240 * TILT + 150));
    let tz = Math.min((this.W - 160) / (dx + 300), (this.H - 120) / (dy * TILT + 260));
    tz = clamp(tz, base, base * (this.opts.maxZoom ?? 1.75));
    if (c.focusT > 0) {
      c.focusT -= dt;
      const k = Math.min(1, c.focusT);
      cx += (c.focusX - cx) * k;
      cy += (c.focusY - cy) * k;
      tz *= 1 + 0.3 * k;
    }
    // Keep the view from drifting far past the clearing.
    const lim = Math.max(0, EDGE_R - this.W / 2 / tz + 120);
    cx = clamp(cx, -lim, lim);
    const limY = Math.max(0, EDGE_R - (this.H / 2 / tz) / TILT + 160);
    cy = clamp(cy, -limY, limY);
    // Screens with panels on the left push the subject to the right.
    cx -= (this.opts.viewShift || 0) * this.W / tz;
    if (snap) { c.x = cx; c.y = cy; c.zoom = tz; return; }
    const k1 = 1 - Math.exp(-dt * 3.2), k2 = 1 - Math.exp(-dt * 2.2);
    c.x += (cx - c.x) * k1;
    c.y += (cy - c.y) * k1;
    c.zoom += (tz - c.zoom) * k2;
  }

  // ---------------------------------------------------------------- draw

  frame(dt) {
    if (!this.world) return;
    this.time += dt;
    // If frames run slow while the page is in view, draw at a lower resolution.
    if (!document.hidden && dt > 0) {
      this.perfT = (this.perfT || 0) + dt;
      this.perfN = (this.perfN || 0) + 1;
      if (this.perfT > 3) {
        const fps = this.perfN / this.perfT;
        if (fps < 40 && fps > 8 && this.maxDpr > 1) { this.maxDpr = Math.max(1, this.maxDpr - 0.25); this.resize(); }
        this.perfT = 0;
        this.perfN = 0;
      }
    }
    this.fx.update(dt);
    this.updateAnims(dt);
    this.updateCamera(dt);
    this.fx.bakeDecals(this.dctx, FLOOR_SCALE, FLOOR_HALF);
    this.decalFade += dt;
    if (this.decalFade > 1.5) {
      this.decalFade = 0;
      this.dctx.globalCompositeOperation = 'destination-out';
      this.dctx.fillStyle = 'rgba(0,0,0,0.035)';
      this.dctx.fillRect(0, 0, this.decals.width, this.decals.height);
      this.dctx.globalCompositeOperation = 'source-over';
    }
    if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - dt * 2.5);
    if (this.hurtPulse > 0) this.hurtPulse = Math.max(0, this.hurtPulse - dt * 1.8);
    this.draw();
  }

  draw() {
    this.ensureAnims();
    const ctx = this.ctx;
    const { W, H, dpr } = this;
    const c = this.cam, z = c.zoom;
    const w = this.world;
    const sh = this.fx.shakeOffset(1);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#120d17');
    bg.addColorStop(1, '#1d1622');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Everything in the world shakes together.
    ctx.translate(W / 2 + sh.x, H / 2 + sh.y);
    ctx.rotate(sh.rot);
    ctx.translate(-W / 2, -H / 2);
    const base = ctx.getTransform();
    const ground = () => {
      ctx.setTransform(base);
      ctx.transform(z, 0, 0, z * TILT, W / 2 - c.x * z, H / 2 - c.y * z * TILT);
    };

    // Floor and stains.
    ground();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.scene.floor, -FLOOR_HALF, -FLOOR_HALF, FLOOR_HALF * 2, FLOOR_HALF * 2);
    ctx.drawImage(this.decals, -FLOOR_HALF, -FLOOR_HALF, FLOOR_HALF * 2, FLOOR_HALF * 2);

    // Candle light pools.
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.scene.props) {
      if (p.kind !== 'candle' && p.kind !== 'brazier') continue;
      const fl = 0.8 + Math.sin(this.time * 9 + p.phase) * 0.1 + Math.sin(this.time * 23 + p.phase) * 0.06;
      const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 95);
      gr.addColorStop(0, alpha(this.scene.theme.flame, 0.22 * fl));
      gr.addColorStop(1, alpha(this.scene.theme.flame, 0));
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(p.x, p.y, 95, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    this.drawRingGround(ctx);
    this.drawFieldTraps(ctx, w);
    this.drawGroundMarks(ctx, w);
    // Shadows.
    for (const f of w.fighters) {
      const rx = f.st === 'dead' ? 26 : 19;
      ctx.fillStyle = 'rgba(14,8,18,0.42)';
      ctx.beginPath(); ctx.ellipse(f.x, f.y + 2, rx, rx * 0.7, 0, 0, TAU); ctx.fill();
    }
    ctx.setTransform(base);
    this.fx.drawParticles(ctx, (x, y, zz) => this.project(x, y, zz), z, true);

    // Depth-sorted things standing on the floor.
    const items = [];
    for (const p of this.scene.props) items.push({ y: p.y, p });
    w.fighters.forEach((f, i) => items.push({ y: f.y + 0.5, f, i }));
    for (const wl of w.walls) {
      const n = 5;
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        const x0 = wl.x1 + (wl.x2 - wl.x1) * t0, y0 = wl.y1 + (wl.y2 - wl.y1) * t0;
        const x1 = wl.x1 + (wl.x2 - wl.x1) * t1, y1 = wl.y1 + (wl.y2 - wl.y1) * t1;
        items.push({ y: (y0 + y1) / 2, block: { x0, y0, x1, y1, wl, k } });
      }
    }
    if (w.borderR < ARENA_R - 2) {
      const shape = w.shape ?? this.scene.field?.shape ?? null;
      const n = Math.max(24, Math.round((TAU * w.borderR) / 30));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + w.borderR * 0.002;
        const k = (w.borderR + 10) / (shapeNorm(shape, Math.cos(a), Math.sin(a)) || 1);
        items.push({ y: Math.sin(a) * k, thorn: { x: Math.cos(a) * k, y: Math.sin(a) * k, h: 16 + ((i * 7919) % 13), i } });
      }
    }
    for (const tr of w.fieldTraps || []) if (tr.type === 'spikes' || tr.type === 'drop') items.push({ y: tr.y, trap: tr });
    for (const sh of w.shots || []) items.push({ y: sh.y, shot: sh });
    for (const a of w.arcana || []) if (AIR_KINDS.has(a.kind)) items.push({ y: a.y, arc: a });
    items.push(...cageThorns(w));
    w.fighters.forEach((f, i) => { if (f.mark && f.st !== 'dead') items.push({ y: f.mark.y - 0.1, stake: { ...f.mark, side: i, card: f.cmd } }); });
    if (this.opts.ghostMark) items.push({ y: this.opts.ghostMark.y, stake: { ...this.opts.ghostMark, ghost: true } });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) {
      if (it.shot) this.drawShot(ctx, it.shot);
      else if (it.arc) drawArcanaItem(this, ctx, it.arc);
      else if (it.stake) this.drawStake(ctx, it.stake);
      else if (it.f) this.drawFighter(ctx, it.f, it.i);
      else if (it.block) this.drawWallBlock(ctx, it.block);
      else if (it.thorn) this.drawThorn(ctx, it.thorn);
      else if (it.trap) this.drawTrapStanding(ctx, it.trap, w);
      else this.drawProp(ctx, it.p, w);
    }

    ctx.setTransform(base);
    drawArcanaOver(this, ctx, w);
    // Air effects and particles.
    this.drawEffects(ctx, base, ground);
    ctx.setTransform(base);
    this.fx.drawParticles(ctx, (x, y, zz) => this.project(x, y, zz), z, false);

    // Labels over heads (training view).
    if (this.opts.labels) this.drawLabels(ctx, w);

    // Screen-space overlays, not shaken.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawFog(ctx);
    ctx.fillStyle = this.vignette;
    ctx.fillRect(0, 0, W, H);
    if (this.hurtPulse > 0) {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      g.addColorStop(0, alpha(BLOOD, 0));
      g.addColorStop(1, alpha(BLOOD, 0.4 * this.hurtPulse));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.screenFlash > 0) {
      ctx.fillStyle = alpha('#fff6e6', this.screenFlash * 0.5);
      ctx.fillRect(0, 0, W, H);
    }
  }

  drawRingGround(ctx) {
    const r = this.world.borderR;
    if (r >= ARENA_R - 1) return;
    const shape = this.world.shape ?? this.scene.field?.shape ?? null;
    const path = (rr) => {
      const pts = shapePoints(shape, Math.max(0.1, rr), 96);
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(-FLOOR_HALF * 2, -FLOOR_HALF * 2, FLOOR_HALF * 4, FLOOR_HALF * 4);
    const pts = shapePoints(shape, Math.max(0.1, r), 96);
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = 'rgba(16,8,18,0.66)';
    ctx.fill('evenodd');
    // Soft inner edge.
    ctx.strokeStyle = 'rgba(16,8,18,0.3)';
    for (const [d, lw] of [[6, 14], [16, 22]]) { ctx.lineWidth = lw; path(r - d); ctx.stroke(); }
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = alpha(BLOOD, 0.75);
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 10]);
    ctx.lineDashOffset = -this.time * 30;
    path(r); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = alpha(BLOOD, 0.25);
    ctx.lineWidth = 12;
    path(r + 2); ctx.stroke();
    ctx.restore();
  }

  // Beat traps on the ground: grates, vents and the red warning before they fire.
  drawFieldTraps(ctx, w) {
    const list = w.fieldTraps;
    if (!list?.length) return;
    const time = w.time || 0;
    const T = this.scene.theme;
    for (const tr of list) {
      if (tr.type === 'mire') continue;
      const st = trapPhase(tr, time);
      ctx.save();
      ctx.translate(tr.x, tr.y);
      if (tr.type === 'spikes') {
        const thorns = tr.look === 'thorns';
        // The plate: iron grate (or a ring of roots) with holes.
        ctx.fillStyle = thorns ? 'rgba(30,24,18,0.75)' : mix(T.stone[1], '#14101a', 0.45);
        ctx.beginPath(); ctx.arc(0, 0, tr.r, 0, TAU); ctx.fill();
        ctx.strokeStyle = thorns ? '#3a2a20' : mix(T.stone[2], '#14101a', 0.3); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, tr.r - 1.5, 0, TAU); ctx.stroke();
        ctx.fillStyle = 'rgba(8,4,10,0.85)';
        for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + (i % 2) * 0.2, rr = i % 2 ? tr.r * 0.62 : tr.r * 0.32; ctx.beginPath(); ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, 3, 0, TAU); ctx.fill(); }
      } else if (tr.type === 'vent') {
        // A cracked fissure that breathes fire along a line.
        ctx.rotate(tr.ang);
        ctx.fillStyle = 'rgba(10,4,4,0.8)';
        ctx.beginPath(); ctx.ellipse(0, 0, 18, 10, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = alpha('#ff7a2a', 0.5 + 0.3 * Math.sin(this.time * 6)); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-4, 2); ctx.lineTo(6, -2); ctx.lineTo(15, 1); ctx.stroke();
      } else if (tr.type === 'drop' && tr.look === 'bubble') {
        ctx.fillStyle = 'rgba(20,28,22,0.5)';
        ctx.beginPath(); ctx.ellipse(0, 0, tr.r * 0.8, tr.r * 0.6, 0, 0, TAU); ctx.fill();
      }
      // The warning: a red mark that fills as the moment nears.
      if (st.warn || st.up) {
        const k = st.up ? 1 : st.k;
        if (tr.type === 'vent') {
          ctx.fillStyle = alpha(BLOOD, 0.12 + 0.25 * k);
          ctx.fillRect(0, -24, tr.len, 48);
          ctx.strokeStyle = alpha(BLOOD, 0.5 + 0.4 * k); ctx.lineWidth = 2; ctx.setLineDash([10, 6]);
          ctx.strokeRect(0, -24, tr.len, 48); ctx.setLineDash([]);
          if (st.up) {
            ctx.globalCompositeOperation = 'lighter';
            const g = ctx.createLinearGradient(0, 0, tr.len, 0);
            g.addColorStop(0, alpha('#fff0c0', 0.9)); g.addColorStop(0.4, alpha('#ff8a3a', 0.7)); g.addColorStop(1, alpha('#c4263d', 0));
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.moveTo(0, -10); ctx.quadraticCurveTo(tr.len * 0.5, -26 - Math.sin(this.time * 20) * 6, tr.len, 0); ctx.quadraticCurveTo(tr.len * 0.5, 26 + Math.sin(this.time * 17) * 6, 0, 10); ctx.closePath(); ctx.fill();
          }
        } else {
          const r = tr.r;
          ctx.fillStyle = alpha(BLOOD, 0.1 + 0.25 * k);
          ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
          ctx.strokeStyle = alpha(BLOOD, 0.55 + 0.4 * k); ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
          ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, r * (1 - k * 0.85), 0, TAU); ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  // Spikes standing up, an icicle about to fall, bubbles about to burst.
  drawTrapStanding(ctx, tr, w) {
    const st = trapPhase(tr, w.time || 0);
    const z = this.cam.zoom;
    if (tr.type === 'spikes' && st.up) {
      const thorns = tr.look === 'thorns';
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * TAU + (i % 2) * 0.2, rr = i % 2 ? tr.r * 0.62 : tr.r * 0.32;
        const [x, y] = this.project(tr.x + Math.cos(a) * rr, tr.y + Math.sin(a) * rr, 0);
        const h = (thorns ? 22 : 26) * z;
        ctx.fillStyle = thorns ? '#4a3a24' : '#c8c0b0'; ctx.strokeStyle = INK; ctx.lineWidth = 1.4 * z;
        ctx.beginPath(); ctx.moveTo(x - 3.4 * z, y); ctx.lineTo(x, y - h); ctx.lineTo(x + 3.4 * z, y); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    } else if (tr.type === 'drop' && st.warn && tr.look === 'icicle') {
      // The icicle hangs high above, shivering, and drops in the last moment.
      const fall = smoothFall(st.k);
      const [x, y] = this.project(tr.x, tr.y, 260 * (1 - fall) + 10);
      ctx.save(); ctx.translate(x, y); ctx.scale(z, z);
      ctx.translate(Math.sin(this.time * 40) * (1 - fall) * 1.5, 0);
      ctx.fillStyle = '#d8f0ff'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-8, -40); ctx.lineTo(8, -40); ctx.lineTo(0, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.moveTo(-4, -38); ctx.lineTo(-1, -38); ctx.lineTo(-1, -6); ctx.closePath(); ctx.fill();
      ctx.restore();
    } else if (tr.type === 'drop' && st.warn && tr.look === 'bubble') {
      for (let i = 0; i < 4; i++) {
        const a = i * 1.7 + this.time * 2, rr = tr.r * 0.4 * ((i * 37) % 10) / 10;
        const [x, y] = this.project(tr.x + Math.cos(a) * rr, tr.y + Math.sin(a) * rr, 4 + st.k * 8);
        ctx.strokeStyle = alpha('#c6f07a', 0.7); ctx.lineWidth = 1.4 * z;
        ctx.beginPath(); ctx.arc(x, y, (3 + st.k * 5) * z, 0, TAU); ctx.stroke();
      }
    }
  }

  drawGroundMarks(ctx, w) {
    // Markers planted for cards that need a place.
    const marks = w.fighters.map((f) => (f.mark && f.st !== 'dead' ? { ...f.mark, side: f.side, f } : null)).filter(Boolean);
    if (this.opts.ghostMark) marks.push({ ...this.opts.ghostMark, ghost: true });
    for (const m of marks) {
      const col = this.col(m.side);
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.globalAlpha = m.ghost ? 0.55 : 1;
      ctx.fillStyle = alpha(col, 0.12);
      ctx.beginPath(); ctx.arc(0, 0, 34, 0, TAU); ctx.fill();
      ctx.rotate(this.time * 0.8);
      ctx.strokeStyle = alpha(col, 0.85);
      ctx.lineWidth = 2.5;
      ctx.setLineDash([9, 6]);
      ctx.beginPath(); ctx.arc(0, 0, 34, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * 40, Math.sin(a) * 40); ctx.lineTo(Math.cos(a) * 46, Math.sin(a) * 46); ctx.stroke();
      }
      ctx.restore();
      if (m.f) {
        // A faint thread from the vessel to its spot.
        ctx.strokeStyle = alpha(col, 0.22);
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 9]);
        ctx.beginPath(); ctx.moveTo(m.f.x, m.f.y); ctx.lineTo(m.x, m.y); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    drawArcanaGround(this, ctx, w);
    // Bloom marks that are about to erupt.
    for (const h of w.hazards) {
      const k = clamp(h.t / h.delay, 0, 1);
      const col = this.col(h.owner);
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.fillStyle = alpha(col, 0.1 + 0.25 * k);
      ctx.beginPath(); ctx.arc(0, 0, h.r * (0.25 + 0.75 * k), 0, TAU); ctx.fill();
      ctx.strokeStyle = alpha(col, 0.55 + 0.4 * Math.sin(this.time * 30) * k);
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 7]);
      ctx.rotate(this.time * 1.5);
      ctx.beginPath(); ctx.arc(0, 0, h.r, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.rotate(-this.time * 3);
      ctx.strokeStyle = alpha(col, 0.5);
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= 5; i++) {
        const a = (i * TAU * 2) / 5;
        const x = Math.cos(a) * h.r * 0.55, y = Math.sin(a) * h.r * 0.55;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }
    for (const f of w.fighters) {
      if (f.st === 'dead') continue;
      const col = this.col(f.side);
      // Charging beam telegraph.
      if (f.st === 'cast' && f.cast.phase === 0) {
        const sp = f.spell || SPELLS[f.loadout.spell];
        const k = clamp(f.cast.t / sp.windup, 0, 1);
        const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
        if (drawCastTelegraph(this, ctx, f, k, col)) { /* a higher-level spell */ }
        else if (spellKind(f.loadout.spell) === 'blast') {
          ctx.strokeStyle = alpha(col, 0.2 + 0.4 * k);
          ctx.lineWidth = 4 + 22 * k;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(f.x + ax * 24, f.y + ay * 24); ctx.lineTo(f.x + ax * sp.length, f.y + ay * sp.length); ctx.stroke();
          ctx.strokeStyle = alpha('#ffffff', 0.35 + 0.4 * Math.abs(Math.sin(this.time * 40)) * k);
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else if (spellKind(f.loadout.spell) === 'grasp') {
          ctx.strokeStyle = alpha(col, 0.15 + 0.35 * k);
          ctx.lineWidth = 3 + 8 * k;
          ctx.setLineDash([4, 8]);
          ctx.beginPath(); ctx.moveTo(f.x + ax * 22, f.y + ay * 22); ctx.lineTo(f.x + ax * (22 + sp.length * k), f.y + ay * (22 + sp.length * k)); ctx.stroke();
          ctx.setLineDash([]);
        } else if (spellKind(f.loadout.spell) === 'mend') {
          ctx.fillStyle = alpha('#9fe8a4', 0.12 + 0.2 * k);
          ctx.beginPath(); ctx.arc(f.x, f.y, 26 + 20 * k, 0, TAU); ctx.fill();
        } else if (spellKind(f.loadout.spell) === 'bloom' || spellKind(f.loadout.spell) === 'wall') {
          const d = sp.range;
          ctx.strokeStyle = alpha(col, 0.5 * k + 0.2);
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          if (spellKind(f.loadout.spell) === 'bloom') ctx.arc(f.x + ax * d, f.y + ay * d, sp.radius, 0, TAU);
          else {
            const px = -ay * sp.length / 2, py = ax * sp.length / 2;
            ctx.moveTo(f.x + ax * d - px, f.y + ay * d - py); ctx.lineTo(f.x + ax * d + px, f.y + ay * d + py);
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }
        // Sigil under the caster.
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(this.time * 3);
        ctx.strokeStyle = alpha(col, 0.8 * (0.4 + k));
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.stroke();
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TAU;
          ctx.beginPath(); ctx.moveTo(Math.cos(a) * 30, Math.sin(a) * 30); ctx.lineTo(Math.cos(a) * 38, Math.sin(a) * 38); ctx.stroke();
        }
        ctx.restore();
      }
      // Aim chevron so you can see where it points.
      const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
      if (this.opts.aimLines) {
        ctx.strokeStyle = alpha(col, 0.28);
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 7]);
        ctx.beginPath(); ctx.moveTo(f.x + ax * 44, f.y + ay * 44); ctx.lineTo(f.x + ax * 150, f.y + ay * 150); ctx.stroke();
        ctx.setLineDash([]);
      }
      const cx = f.x + ax * 34, cy = f.y + ay * 34;
      const px = -ay, py = ax;
      ctx.fillStyle = alpha(col, 0.85);
      ctx.beginPath();
      ctx.moveTo(cx + ax * 9, cy + ay * 9);
      ctx.lineTo(cx + px * 7 - ax * 2, cy + py * 7 - ay * 2);
      ctx.lineTo(cx + ax * 2, cy + ay * 2);
      ctx.lineTo(cx - px * 7 - ax * 2, cy - py * 7 - ay * 2);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawFighter(ctx, f, i) {
    const a = this.anim[i];
    const [sx, sy] = this.project(f.x, f.y, 0);
    const s = this.cam.zoom * 1.18;
    const pose = this.poseFor(f, a);
    if (pose.dead) pose.alpha = clamp(1.6 - a.deadT * 0.35, 0.45, 1);
    // Abyss states: a faded wraith, a phasing body, a night-maul leap in the air.
    if (f.fadeK > 0) pose.alpha = (pose.alpha ?? 1) * (1 - f.fadeK * (i === this.opts.mine ? 0.5 : 0.82));
    if (f.phaseT > 0) pose.alpha = (pose.alpha ?? 1) * (0.45 + 0.15 * Math.sin(this.time * 30));
    const leap = f.st !== 'dead' && (this.world?.arcana || []).find((x) => x.kind === 'leap' && x.owner === f.side);
    ctx.save();
    ctx.translate(sx, sy);
    if (leap) ctx.translate(0, -Math.sin(clamp(leap.t / leap.life, 0, 1) * Math.PI) * 90 * this.cam.zoom);
    if (f.spinT > 0) pose.tilt += this.time * 20 % TAU;
    if (f.st === 'hurt') ctx.translate((Math.random() - 0.5) * 3, 0);
    ctx.scale(s, s);
    drawVessel(ctx, pose, Math.max(1.5, 2.2 / s));
    ctx.restore();
  }

  drawWallBlock(ctx, b) {
    const { wl } = b;
    const life = wl.life || 4;
    const rise = clamp(wl.t / 0.14, 0, 1);
    const sink = clamp((life - wl.t) / 0.35, 0, 1);
    const h = 54 * easeOut(rise) * sink * (0.92 + ((b.k * 37) % 9) / 100);
    if (h < 1) return;
    const len = Math.hypot(wl.x2 - wl.x1, wl.y2 - wl.y1) || 1;
    const nx = -(wl.y2 - wl.y1) / len * (wl.thick / 2), ny = (wl.x2 - wl.x1) / len * (wl.thick / 2);
    const gap = 0.06;
    const x0 = b.x0 + (b.x1 - b.x0) * gap, y0 = b.y0 + (b.y1 - b.y0) * gap;
    const x1 = b.x1 - (b.x1 - b.x0) * gap, y1 = b.y1 - (b.y1 - b.y0) * gap;
    const corners = [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]];
    const P = (x, y, zz) => this.project(x, y, zz);
    const top = corners.map(([x, y]) => P(x, y, h));
    const bot = corners.map(([x, y]) => P(x, y, 0));
    const ol = Math.max(1.2, this.cam.zoom * 1.6);
    // Tomb doors and bastion walls (abyss kit) are told apart by their id range.
    const door = wl.door || (wl.id >= 2e7 && wl.id < 3e7), fort = wl.fort || wl.id >= 3e7;
    const faces = door ? ['#5e5866', '#6e6878', '#8a8494'] : fort ? ['#6a5a4a', '#7a6a58', '#9a8a74'] : ['#655d70', '#746c80', '#a49bad'];
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = ol;
    // Side faces that face the camera (lower on screen).
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      if (bot[k][1] + bot[k2][1] < top[k][1] + top[k2][1] - 1e9) continue;
      const midY = (corners[k][1] + corners[k2][1]) / 2;
      const cy = (corners[0][1] + corners[2][1]) / 2;
      if (midY < cy - 0.5) continue;
      ctx.fillStyle = k % 2 ? faces[0] : faces[1];
      ctx.beginPath();
      ctx.moveTo(...bot[k]); ctx.lineTo(...bot[k2]); ctx.lineTo(...top[k2]); ctx.lineTo(...top[k]); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = faces[2];
    ctx.beginPath();
    ctx.moveTo(...top[0]); for (let k = 1; k < 4; k++) ctx.lineTo(...top[k]); ctx.closePath();
    ctx.fill(); ctx.stroke();
    if (door) {
      const [cx, cy] = P((x0 + x1) / 2, (y0 + y1) / 2, h * 0.5), zz = this.cam.zoom;
      ctx.strokeStyle = alpha('#ead7b2', 0.85); ctx.lineWidth = 2.4 * zz;
      ctx.beginPath(); ctx.moveTo(cx, cy - 14 * zz); ctx.lineTo(cx, cy + 14 * zz); ctx.moveTo(cx - 8 * zz, cy - 5 * zz); ctx.lineTo(cx + 8 * zz, cy - 5 * zz); ctx.stroke();
    }
    ctx.strokeStyle = alpha(this.col(wl.owner), 0.7);
    ctx.lineWidth = Math.max(1, this.cam.zoom * 1.4);
    const [mx, my] = P((x0 + x1) / 2, (y0 + y1) / 2, h * 0.55);
    ctx.beginPath(); ctx.moveTo(mx - 3 * this.cam.zoom, my - 5 * this.cam.zoom); ctx.lineTo(mx, my + 4 * this.cam.zoom); ctx.lineTo(mx + 3 * this.cam.zoom, my - 5 * this.cam.zoom); ctx.stroke();
  }

  // A planted stake with a banner that carries the card's sigil.
  // A seeker wisp: a glowing orb with a short fading tail of where it has been.
  drawShot(ctx, s) {
    const z = this.cam.zoom;
    const trails = this.trails || (this.trails = new Map());
    let t = trails.get(s.id);
    if (!t) { t = []; trails.set(s.id, t); if (trails.size > 60) trails.delete(trails.keys().next().value); }
    if (!t.length || Math.hypot(t[t.length - 1][0] - s.x, t[t.length - 1][1] - s.y) > 6) t.push([s.x, s.y]);
    if (t.length > 10) t.shift();
    const col = this.col(s.owner);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 1; i < t.length; i++) {
      const [ax, ay] = this.project(t[i - 1][0], t[i - 1][1], 22), [bx, by] = this.project(t[i][0], t[i][1], 22);
      ctx.strokeStyle = alpha(col, 0.5 * i / t.length);
      ctx.lineWidth = (2 + 8 * i / t.length) * z;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
    const [x, y] = this.project(s.x, s.y, 22);
    const g = ctx.createRadialGradient(x, y, 0, x, y, 20 * z);
    g.addColorStop(0, alpha('#ffffff', 0.95)); g.addColorStop(0.3, alpha(col, 0.8)); g.addColorStop(1, alpha(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, 20 * z, 0, TAU); ctx.fill();
    ctx.restore();
    const [gx, gy] = this.project(s.x, s.y, 0);
    ctx.fillStyle = 'rgba(14,8,18,0.3)';
    ctx.beginPath(); ctx.ellipse(gx, gy, 7 * z, 7 * z * TILT, 0, 0, TAU); ctx.fill();
  }

  drawStake(ctx, m) {
    const z = this.cam.zoom;
    const [sx, sy] = this.project(m.x, m.y, 0);
    const col = this.col(m.side);
    const h = 58 * z, ol = Math.max(1.2, 1.6 * z);
    ctx.save();
    if (m.ghost) ctx.globalAlpha = 0.6;
    const sway = Math.sin(this.time * 2.4 + m.x * 0.01) * 0.06;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = ol;
    // Pole.
    ctx.fillStyle = '#4a3530';
    ctx.beginPath(); ctx.roundRect(sx - 2 * z, sy - h, 4 * z, h, 1.5 * z); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3a2a2a';
    ctx.beginPath(); ctx.ellipse(sx, sy, 6 * z, 2.4 * z, 0, 0, TAU); ctx.fill();
    // Crossbar and a swallowtail banner.
    ctx.fillStyle = '#4a3530';
    ctx.beginPath(); ctx.roundRect(sx - 11 * z, sy - h + 4 * z, 22 * z, 3.2 * z, 1.2 * z); ctx.fill(); ctx.stroke();
    ctx.save();
    ctx.translate(sx, sy - h + 7 * z);
    ctx.rotate(sway);
    const bw = 18 * z, bh = 24 * z;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-bw / 2, 0); ctx.lineTo(bw / 2, 0); ctx.lineTo(bw / 2, bh); ctx.lineTo(0, bh - 6 * z); ctx.lineTo(-bw / 2, bh); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = alpha('#000000', 0.18);
    ctx.beginPath(); ctx.moveTo(bw * 0.1, 0); ctx.lineTo(bw / 2, 0); ctx.lineTo(bw / 2, bh); ctx.lineTo(bw * 0.1, bh - 4 * z); ctx.closePath(); ctx.fill();
    const sigil = m.ghost ? m.sigil : this.opts.cardSigils?.[m.side]?.[m.card];
    if (sigil) { ctx.translate(0, bh * 0.42); drawSigil(ctx, sigil, 15 * z, INK); }
    ctx.restore();
    // Wisp light on top.
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(sx, sy - h - 3 * z, 0, sx, sy - h - 3 * z, 12 * z);
    g.addColorStop(0, alpha('#ffffff', 0.9)); g.addColorStop(0.35, alpha(WISP, 0.6)); g.addColorStop(1, alpha(WISP, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(sx, sy - h - 3 * z, 12 * z, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    const name = m.ghost ? m.name : this.opts.cardNames?.[m.side]?.[m.card];
    if (name) {
      ctx.font = `700 ${Math.round(11 + 2 * z)}px "Alegreya Sans", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeText(name, sx, sy - h - 12 * z);
      ctx.fillStyle = BONE;
      ctx.fillText(name, sx, sy - h - 12 * z);
    }
    ctx.restore();
  }

  drawThorn(ctx, t) {
    const [sx, sy] = this.project(t.x, t.y, 0);
    const z = this.cam.zoom;
    const h = t.h * z * (0.9 + 0.1 * Math.sin(this.time * 3 + t.i));
    const wv = 5 * z;
    ctx.fillStyle = '#2a1726';
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1, z * 1.3);
    ctx.beginPath();
    ctx.moveTo(sx - wv, sy);
    ctx.quadraticCurveTo(sx - wv * 0.3, sy - h * 0.6, sx + (t.i % 2 ? 3 : -3) * z, sy - h);
    ctx.quadraticCurveTo(sx + wv * 0.2, sy - h * 0.4, sx + wv, sy);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = alpha(BLOOD, 0.9);
    ctx.beginPath(); ctx.arc(sx + (t.i % 2 ? 3 : -3) * z, sy - h, 1.6 * z, 0, TAU); ctx.fill();
  }

  // Props share the vessels' look: one ink outline, a hard cel shadow on the
  // lower right and a rim of light on the upper left.
  drawProp(ctx, p, w) {
    const z = this.cam.zoom;
    const T = this.scene.theme;
    const [sx, sy] = this.project(p.x, p.y, 0);
    if (sx < -200 || sx > this.W + 200 || sy < -320 || sy > this.H + 120) return;
    const ol = Math.max(1.1, z * 1.5);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const cel = (path, [base, dark, lit], sd = 3, ld = 1.4) => {
      ctx.strokeStyle = INK; ctx.lineWidth = ol * 1.6; ctx.stroke(path);
      shade3(ctx, path, base, dark, lit, sd * z, ld * z);
    };
    const flame = (x, y, size, color, phase) => {
      const fl = Math.sin(this.time * 11 + phase) * 1.2 * z;
      ctx.globalCompositeOperation = 'lighter';
      const gr = ctx.createRadialGradient(x, y - 6 * size, 0, x, y - 6 * size, 26 * size);
      gr.addColorStop(0, alpha(color, 0.55));
      gr.addColorStop(1, alpha(color, 0));
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(x, y - 6 * size, 26 * size, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, y - 12 * size + fl);
      ctx.quadraticCurveTo(x + 4 * size, y - 3 * size, x, y - 1 * size);
      ctx.quadraticCurveTo(x - 4 * size, y - 3 * size, x, y - 12 * size + fl);
      ctx.fill();
      ctx.fillStyle = '#fff3d6';
      ctx.beginPath(); ctx.arc(x, y - 4 * size, 1.6 * size, 0, TAU); ctx.fill();
    };
    switch (p.kind) {
      case 'tuft': {
        let bend = Math.sin(this.time * 1.6 + p.x * 0.02) * 1.6 + p.lean * 6;
        for (const f of w.fighters) {
          const dx = p.x - f.x, dy = p.y - f.y, d = Math.hypot(dx, dy);
          if (d < 46) bend += (dx / (d || 1)) * (46 - d) * 0.22;
        }
        const h = 11 * p.s * z, b = bend * z;
        ctx.strokeStyle = T.grass[0];
        ctx.lineWidth = 2.4 * z;
        ctx.beginPath();
        for (const o of [-3, 0, 3]) {
          ctx.moveTo(sx + o * z, sy);
          ctx.quadraticCurveTo(sx + o * z * 1.2, sy - h * 0.6, sx + o * z * 1.6 + b, sy - h * (o === 0 ? 1.2 : 0.9));
        }
        ctx.stroke();
        ctx.strokeStyle = T.grass[1];
        ctx.lineWidth = 1.2 * z;
        ctx.stroke();
        break;
      }
      case 'reed': {
        const sway = Math.sin(this.time * 1.3 + p.x * 0.03) * 2 * z + p.lean * 8 * z;
        const h = 30 * p.s * z;
        ctx.strokeStyle = INK; ctx.lineWidth = 3 * z;
        for (const o of [-3, 2, 5]) { ctx.beginPath(); ctx.moveTo(sx + o * z, sy); ctx.quadraticCurveTo(sx + o * z, sy - h * 0.6, sx + o * z + sway, sy - h * (o === 2 ? 1.1 : 0.85)); ctx.stroke(); }
        ctx.strokeStyle = T.grass[1]; ctx.lineWidth = 1.4 * z;
        for (const o of [-3, 2, 5]) { ctx.beginPath(); ctx.moveTo(sx + o * z, sy); ctx.quadraticCurveTo(sx + o * z, sy - h * 0.6, sx + o * z + sway, sy - h * (o === 2 ? 1.1 : 0.85)); ctx.stroke(); }
        const cat = new Path2D(); cat.ellipse(sx + 2 * z + sway * 0.95, sy - h * 1.02, 2.2 * z, 5.5 * z, 0.1, 0, TAU);
        cel(cat, ['#5a3a2a', '#3a2418', '#8a6040'], 1, 0.6);
        break;
      }
      case 'candle': {
        const h = p.h * z, wv = 4 * z;
        const body = new Path2D(); body.roundRect(sx - wv, sy - h, wv * 2, h, 2 * z);
        cel(body, [BONE, '#b9a27c', '#fff6e2'], 1.4, 0.8);
        ctx.strokeStyle = alpha('#b9a27c', 0.9); ctx.lineWidth = 1 * z;
        ctx.beginPath(); ctx.moveTo(sx - wv * 0.5, sy - h + 1 * z); ctx.quadraticCurveTo(sx - wv * 0.6, sy - h + 4 * z, sx - wv * 0.3, sy - h + 6 * z); ctx.stroke();
        flame(sx, sy - h, z, T.flame, p.phase);
        break;
      }
      case 'brazier': {
        const bowl = new Path2D();
        bowl.moveTo(sx - 14 * z, sy - 22 * z); bowl.quadraticCurveTo(sx, sy - 8 * z, sx + 14 * z, sy - 22 * z); bowl.closePath();
        const legs = new Path2D();
        legs.moveTo(sx - 8 * z, sy); legs.lineTo(sx - 3 * z, sy - 14 * z); legs.lineTo(sx + 3 * z, sy - 14 * z); legs.lineTo(sx + 8 * z, sy); legs.lineTo(sx + 5 * z, sy); legs.lineTo(sx, sy - 10 * z); legs.lineTo(sx - 5 * z, sy); legs.closePath();
        cel(legs, ['#3a2c30', '#21171a', '#5a4448'], 1.4, 0.8);
        cel(bowl, ['#4a3438', '#2a1c20', '#7a5a5e'], 1.6, 0.8);
        flame(sx - 4 * z, sy - 22 * z, z * 1.3, T.flame, p.phase);
        flame(sx + 5 * z, sy - 21 * z, z * 1.1, T.flame, p.phase + 2);
        break;
      }
      case 'pillar': {
        // A standing obstacle in the clearing, dressed for each arena.
        const id = this.scene.id;
        const rw = p.r * z, h = p.h * z, ry = rw * TILT;
        const col = id === 'frost' ? ['#a8c8de', '#5d7f9c', '#e8f6ff'] : id === 'ember' ? ['#3a2a2a', '#1e1414', '#6a4a40'] : id === 'bog' ? ['#4a3a2a', '#2a2018', '#6a5a40'] : id === 'crypt' ? ['#7a7286', '#4a4352', '#a8a0b4'] : T.stone;
        const body = new Path2D();
        if (id === 'frost') {
          // A cluster of ice crystals.
          body.moveTo(sx - rw, sy); body.lineTo(sx - rw * 0.9, sy - h * 0.55); body.lineTo(sx - rw * 0.35, sy - h * 1.05); body.lineTo(sx + rw * 0.1, sy - h * 0.7);
          body.lineTo(sx + rw * 0.45, sy - h * 0.95); body.lineTo(sx + rw, sy - h * 0.5); body.lineTo(sx + rw, sy); body.closePath();
        } else if (id === 'bog') {
          // A drowned stump with broken roots.
          body.moveTo(sx - rw * 1.15, sy); body.quadraticCurveTo(sx - rw * 0.8, sy - h * 0.1, sx - rw * 0.8, sy - h * 0.55);
          body.lineTo(sx - rw * 0.5, sy - h * 0.62); body.lineTo(sx - rw * 0.2, sy - h * 0.5); body.lineTo(sx + rw * 0.2, sy - h * 0.66); body.lineTo(sx + rw * 0.8, sy - h * 0.55);
          body.quadraticCurveTo(sx + rw * 0.8, sy - h * 0.1, sx + rw * 1.15, sy); body.closePath();
        } else {
          // Carved columns in the crypt, rough standing stones and basalt elsewhere.
          const top = id === 'crypt' ? 1 : 0.94;
          body.moveTo(sx - rw, sy); body.lineTo(sx - rw * 0.92, sy - h * top); body.quadraticCurveTo(sx, sy - h * (top + 0.06), sx + rw * 0.92, sy - h * top); body.lineTo(sx + rw, sy); body.closePath();
        }
        ctx.fillStyle = 'rgba(14,8,18,0.35)';
        ctx.beginPath(); ctx.ellipse(sx + 6 * z, sy + 2 * z, rw * 1.15, ry * 1.1, 0, 0, TAU); ctx.fill();
        cel(body, col, 5, 2);
        ctx.save(); ctx.clip(body);
        if (id === 'crypt') {
          ctx.strokeStyle = alpha(INK, 0.35); ctx.lineWidth = 1.2 * z;
          for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(sx + i * rw * 0.35, sy); ctx.lineTo(sx + i * rw * 0.33, sy - h); ctx.stroke(); }
          ctx.fillStyle = col[1]; ctx.fillRect(sx - rw, sy - h * 0.12, rw * 2, h * 0.12); ctx.fillRect(sx - rw, sy - h, rw * 2, h * 0.1);
        } else if (id === 'ember') {
          ctx.strokeStyle = alpha('#ff7a2a', 0.65 + 0.2 * Math.sin(this.time * 3 + p.x)); ctx.lineWidth = 1.6 * z;
          ctx.beginPath(); ctx.moveTo(sx - rw * 0.3, sy); ctx.lineTo(sx - rw * 0.1, sy - h * 0.4); ctx.lineTo(sx + rw * 0.25, sy - h * 0.55); ctx.lineTo(sx + rw * 0.1, sy - h * 0.85); ctx.stroke();
        } else if (id === 'frost') {
          ctx.fillStyle = alpha('#ffffff', 0.45); ctx.beginPath(); ctx.moveTo(sx - rw * 0.5, sy - h * 0.8); ctx.lineTo(sx - rw * 0.3, sy - h * 0.95); ctx.lineTo(sx - rw * 0.35, sy - h * 0.2); ctx.closePath(); ctx.fill();
        } else if (id === 'bog') {
          ctx.strokeStyle = alpha(INK, 0.4); ctx.lineWidth = 1 * z;
          for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(sx - rw * 0.6 + i * rw * 0.4, sy - h * 0.55); ctx.quadraticCurveTo(sx - rw * 0.5 + i * rw * 0.4, sy - h * 0.25, sx - rw * 0.7 + i * rw * 0.45, sy); ctx.stroke(); }
          ctx.fillStyle = alpha('#6a8a3a', 0.7); ctx.beginPath(); ctx.ellipse(sx, sy - h * 0.58, rw * 0.7, 4 * z, 0, 0, TAU); ctx.fill();
        } else {
          ctx.fillStyle = T.moss; ctx.beginPath(); ctx.ellipse(sx - rw * 0.1, sy - h * 0.93, rw * 0.9, 5 * z, -0.1, 0, TAU); ctx.fill();
          ctx.strokeStyle = alpha(T.flame, 0.5 + 0.25 * Math.sin(this.time * 2 + p.x)); ctx.lineWidth = 1.8 * z;
          ctx.beginPath(); ctx.moveTo(sx - 4 * z, sy - h * 0.6); ctx.lineTo(sx, sy - h * 0.36); ctx.lineTo(sx + 4 * z, sy - h * 0.6); ctx.moveTo(sx, sy - h * 0.68); ctx.lineTo(sx, sy - h * 0.24); ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case 'stone': {
        const h = p.h * z, wv = p.w * z / 2;
        const path = new Path2D();
        path.moveTo(sx - wv, sy);
        path.lineTo(sx - wv * 0.85, sy - h * 0.8);
        path.quadraticCurveTo(sx - wv * 0.2, sy - h * 1.05, sx + wv * 0.8, sy - h * 0.86);
        path.lineTo(sx + wv, sy);
        path.closePath();
        cel(path, T.stone, 4, 1.6);
        ctx.save(); ctx.clip(path);
        ctx.strokeStyle = alpha(INK, 0.45); ctx.lineWidth = 1 * z;
        ctx.beginPath(); ctx.moveTo(sx - wv * 0.4, sy - h * 0.2); ctx.lineTo(sx - wv * 0.1, sy - h * 0.45); ctx.lineTo(sx - wv * 0.3, sy - h * 0.6); ctx.stroke();
        ctx.fillStyle = T.moss;
        ctx.beginPath(); ctx.ellipse(sx - wv * 0.1, sy - h * 0.95, wv * 0.9, 4.5 * z, -0.1, 0, TAU); ctx.fill();
        ctx.restore();
        if (p.rune) {
          ctx.strokeStyle = alpha(T.flame, 0.55 + 0.25 * Math.sin(this.time * 2 + p.x));
          ctx.lineWidth = 1.6 * z;
          ctx.beginPath();
          ctx.moveTo(sx - 3 * z, sy - h * 0.55); ctx.lineTo(sx, sy - h * 0.35); ctx.lineTo(sx + 3 * z, sy - h * 0.55);
          ctx.moveTo(sx, sy - h * 0.62); ctx.lineTo(sx, sy - h * 0.25);
          ctx.stroke();
        }
        break;
      }
      case 'grave': {
        const h = p.h * z, wv = p.w * z / 2;
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(p.lean);
        const path = new Path2D();
        path.moveTo(-wv, 0); path.lineTo(-wv, -h + wv); path.arc(0, -h + wv, wv, Math.PI, 0); path.lineTo(wv, 0); path.closePath();
        cel(path, T.stone, 3.5, 1.4);
        ctx.strokeStyle = alpha(INK, 0.6); ctx.lineWidth = 1.4 * z;
        ctx.beginPath(); ctx.moveTo(0, -h * 0.72); ctx.lineTo(0, -h * 0.35); ctx.moveTo(-wv * 0.4, -h * 0.6); ctx.lineTo(wv * 0.4, -h * 0.6); ctx.stroke();
        ctx.restore();
        break;
      }
      case 'crystal': {
        const h = p.h * z;
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(p.lean);
        for (const [ox, k, r] of [[-6, 0.6, -0.35], [0, 1, 0], [6, 0.7, 0.3]]) {
          const path = new Path2D();
          const hh = h * k;
          path.moveTo(ox * z - 4 * z, 0); path.lineTo(ox * z - 4 * z + r * 10 * z, -hh * 0.75); path.lineTo(ox * z + r * 14 * z, -hh); path.lineTo(ox * z + 4 * z + r * 10 * z, -hh * 0.75); path.lineTo(ox * z + 4 * z, 0); path.closePath();
          cel(path, ['#a9d8ef', '#5a86b0', '#f2fbff'], 2.4, 1);
        }
        ctx.restore();
        ctx.globalCompositeOperation = 'lighter';
        const gr = ctx.createRadialGradient(sx, sy - h * 0.6, 0, sx, sy - h * 0.6, 26 * z);
        gr.addColorStop(0, 'rgba(160,230,255,0.25)'); gr.addColorStop(1, 'rgba(160,230,255,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(sx, sy - h * 0.6, 26 * z, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        break;
      }
      case 'tree': {
        const h = p.h * z, wv = p.w * z;
        const rng = makeRng(p.seed);
        // A tapered, slightly crooked trunk with a couple of branches.
        const lean = rng.range(-0.25, 0.25) * wv * 2;
        const trunk = taper(bez([sx, sy], [sx - wv * 0.3, sy - h * 0.4], [sx + lean, sy - h * 0.7], [sx + lean * 1.4, sy - h * 1.02], 12), wv * 2, wv * 0.6);
        const branches = [];
        for (let i = 0; i < (T.bare ? 4 : 2); i++) {
          const y0 = sy - h * rng.range(0.45, 0.85), dir = i % 2 ? 1 : -1, len = wv * rng.range(2.4, 4);
          branches.push(taper(bez([sx + lean * 0.6, y0], [sx + dir * len * 0.4, y0 - len * 0.2], [sx + dir * len * 0.8, y0 - len * 0.6], [sx + dir * len, y0 - len * rng.range(0.7, 1.1)], 8), wv * 0.7, wv * 0.15));
        }
        const bark = [T.trunk, mix(T.trunk, '#000000', 0.4), mix(T.trunk, '#a08aa8', 0.35)];
        for (const b of branches) cel(b, bark, 2, 1);
        cel(trunk, bark, 3, 1.2);
        if (!T.bare) {
          // Scalloped leaf clumps, darkest at the back.
          const clumps = [];
          for (let i = 0; i < 6; i++) clumps.push([sx + lean + rng.range(-2.4, 2.4) * wv, sy - h * rng.range(0.8, 1.12), rng.range(1.7, 2.6) * wv, i]);
          clumps.sort((a, b) => a[1] - b[1]);
          for (const [cx, cy, r, i] of clumps) cel(cloud(cx, cy, r, 9, 0.85, i + p.seed % 7), [T.leaf[1], T.leaf[0], T.leaf[2]], 5, 2.2);
        } else if (T.snow) {
          ctx.fillStyle = '#eef6fa';
          for (const b of branches) { ctx.save(); ctx.clip(b); ctx.fillRect(sx - 80 * z, sy - h * 1.2, 160 * z, 3 * z); ctx.restore(); }
        }
        break;
      }
      case 'bush': {
        const rng = makeRng(p.seed);
        const s = p.s * z;
        const blobs = [];
        for (let i = 0; i < 5; i++) blobs.push([sx + rng.range(-1, 1) * s, sy - rng.range(0.1, 0.6) * s, rng.range(0.4, 0.62) * s, i]);
        blobs.sort((a, b) => a[1] - b[1]);
        for (const [cx, cy, r, i] of blobs) cel(cloud(cx, cy, r, 8, 0.85, i + 3), [T.leaf[1], T.leaf[0], T.leaf[2]], 4, 1.8);
        break;
      }
      case 'mushroom': {
        const s = p.s * z;
        const stem = new Path2D(); stem.roundRect(sx - 2 * s, sy - 8 * s, 4 * s, 8 * s, 1.5 * s);
        cel(stem, [BONE, '#b9a27c', '#fff6e2'], 1, 0.6);
        const cap = new Path2D();
        cap.moveTo(sx - 7.5 * s, sy - 7.5 * s); cap.bezierCurveTo(sx - 7 * s, sy - 15 * s, sx + 7 * s, sy - 15 * s, sx + 7.5 * s, sy - 7.5 * s);
        cap.quadraticCurveTo(sx, sy - 5.5 * s, sx - 7.5 * s, sy - 7.5 * s); cap.closePath();
        const capC = T.pools ? ['#7a4a8a', '#4a2a5a', '#b07ac0'] : [BLOOD, '#7a1424', '#ef6a7e'];
        cel(cap, capC, 2, 1);
        ctx.fillStyle = BONE;
        ctx.beginPath(); ctx.arc(sx - 2.5 * s, sy - 11 * s, 1.2 * s, 0, TAU); ctx.arc(sx + 2.4 * s, sy - 10 * s, 0.9 * s, 0, TAU); ctx.fill();
        break;
      }
      case 'skull': {
        const k = (p.s || 1) * z;
        const head = new Path2D();
        head.moveTo(sx - 6 * k, sy - 3 * k); head.bezierCurveTo(sx - 7 * k, sy - 12 * k, sx + 7 * k, sy - 12 * k, sx + 6 * k, sy - 3 * k);
        head.lineTo(sx + 4 * k, sy - 1 * k); head.lineTo(sx + 4 * k, sy + 1 * k); head.lineTo(sx - 4 * k, sy + 1 * k); head.lineTo(sx - 4 * k, sy - 1 * k); head.closePath();
        cel(head, ['#ddd0b4', '#a8987a', '#fff6e2'], 1.6, 0.8);
        ctx.fillStyle = INK;
        ctx.beginPath(); ctx.ellipse(sx - 2.4 * k, sy - 5 * k, 1.7 * k, 2 * k, 0, 0, TAU); ctx.ellipse(sx + 2.4 * k, sy - 5 * k, 1.7 * k, 2 * k, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 0.8 * k;
        ctx.beginPath(); ctx.moveTo(sx - 1.5 * k, sy - 0.5 * k); ctx.lineTo(sx - 1.5 * k, sy + 1 * k); ctx.moveTo(sx + 1.5 * k, sy - 0.5 * k); ctx.lineTo(sx + 1.5 * k, sy + 1 * k); ctx.stroke();
        break;
      }
      case 'bones': {
        ctx.save(); ctx.translate(sx, sy - 2 * z); ctx.scale(1, TILT); ctx.rotate(p.rot);
        for (const r of [0, 1.1]) {
          ctx.save(); ctx.rotate(r);
          const b = new Path2D();
          b.roundRect(-9 * z, -1.4 * z, 18 * z, 2.8 * z, 1.4 * z);
          for (const e of [-1, 1]) { b.moveTo(e * 9 * z + 2.4 * z, -1.6 * z); b.arc(e * 9 * z, -1.6 * z, 2.4 * z, 0, TAU); b.moveTo(e * 9 * z + 2.4 * z, 1.6 * z); b.arc(e * 9 * z, 1.6 * z, 2.4 * z, 0, TAU); }
          ctx.strokeStyle = INK; ctx.lineWidth = ol * 1.4; ctx.stroke(b);
          ctx.fillStyle = '#d8cbb0'; ctx.fill(b);
          ctx.restore();
        }
        ctx.restore();
        break;
      }
    }
  }

  drawEffects(ctx, base, ground) {
    const z = this.cam.zoom;
    for (const e of this.fx.effects) {
      const k = e.t / e.dur;
      switch (e.kind) {
        case 'slash': {
          ground();
          ctx.translate(0, -26 / TILT);
          const sweep = Math.min(1, k * 2.4);
          const a0 = e.aim - e.dir * e.arc / 2;
          const a1 = a0 + e.dir * e.arc * sweep;
          const R = e.reach, r = R * (e.weapon === 'hammer' ? 0.5 : 0.62);
          const fade = 1 - Math.max(0, (k - 0.35) / 0.65);
          ctx.save();
          ctx.translate(e.x, e.y);
          ctx.beginPath();
          ctx.arc(0, 0, R, a0, a1, e.dir < 0);
          ctx.arc(0, 0, r, a1, a0, e.dir > 0);
          ctx.closePath();
          ctx.fillStyle = alpha('#fff8ec', 0.85 * fade);
          ctx.fill();
          ctx.strokeStyle = alpha(e.color, 0.95 * fade);
          ctx.lineWidth = e.heavy ? 5 : 3.5;
          ctx.beginPath(); ctx.arc(0, 0, R, a0, a1, e.dir < 0); ctx.stroke();
          ctx.restore();
          break;
        }
        case 'cone':
          ground();
          drawConeEffect(this, ctx, e, k);
          break;
        case 'ring': {
          ground();
          ctx.strokeStyle = alpha(e.color, 0.8 * (1 - k));
          ctx.lineWidth = e.width * (1 - k) + 0.5;
          ctx.beginPath(); ctx.arc(e.x, e.y, e.r0 + (e.r1 - e.r0) * easeOut(k), 0, TAU); ctx.stroke();
          break;
        }
        case 'beam': {
          ctx.setTransform(base);
          const [x1, y1] = this.project(e.x1, e.y1, 24);
          const [x2, y2] = this.project(e.x2, e.y2, 24);
          const wv = (1 - k) * z;
          ctx.globalCompositeOperation = 'lighter';
          ctx.lineCap = 'round';
          ctx.strokeStyle = alpha(e.color, 0.35);
          ctx.lineWidth = 44 * wv;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.strokeStyle = alpha(e.color, 0.8);
          ctx.lineWidth = 22 * wv;
          ctx.stroke();
          ctx.strokeStyle = alpha('#ffffff', 0.95);
          ctx.lineWidth = 9 * wv + Math.random() * 3 * wv;
          ctx.stroke();
          ctx.globalCompositeOperation = 'source-over';
          break;
        }
        case 'impact': {
          ctx.setTransform(base);
          const [sx, sy] = this.project(e.x, e.y, e.z);
          const s = e.size * z * (0.6 + k * 0.9);
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(e.rot);
          ctx.globalAlpha = 1 - k * k;
          ctx.fillStyle = e.color;
          ctx.strokeStyle = INK;
          ctx.lineWidth = Math.max(1.5, 2 * z);
          ctx.beginPath();
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * TAU, rr = i % 2 ? s * 0.28 : s * (i % 4 ? 0.75 : 1);
            if (i) ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.moveTo(rr, 0);
          }
          ctx.closePath();
          ctx.stroke(); ctx.fill();
          ctx.restore();
          break;
        }
        case 'spikes': {
          ctx.setTransform(base);
          const up = k < 0.15 ? easeOut(k / 0.15) : k > 0.65 ? 1 - (k - 0.65) / 0.35 : 1;
          for (const s of e.spikes) {
            const [sx, sy] = this.project(e.x + s.dx, e.y + s.dy, 0);
            const h = s.h * up * z, wv = s.w * z;
            if (h < 1) continue;
            const tipX = sx + s.lean * h;
            ctx.fillStyle = '#2e1a2a';
            ctx.strokeStyle = INK;
            ctx.lineWidth = Math.max(1.2, 1.6 * z);
            ctx.beginPath();
            ctx.moveTo(sx - wv, sy);
            ctx.quadraticCurveTo(sx - wv * 0.4, sy - h * 0.5, tipX, sy - h);
            ctx.quadraticCurveTo(sx + wv * 0.3, sy - h * 0.45, sx + wv, sy);
            ctx.closePath();
            ctx.fill(); ctx.stroke();
            ctx.fillStyle = e.color;
            ctx.beginPath(); ctx.arc(tipX, sy - h, 2 * z, 0, TAU); ctx.fill();
          }
          break;
        }
        case 'tendril': {
          // A thorny tendril that lashes out, then drags back.
          ctx.setTransform(base);
          const out = k < 0.35 ? easeOut(k / 0.35) : 1 - (k - 0.35) / 0.65 * 0.9;
          const x2 = e.x1 + (e.x2 - e.x1) * out, y2 = e.y1 + (e.y2 - e.y1) * out;
          const pts = [];
          for (let i = 0; i <= 14; i++) {
            const t = i / 14;
            const wob = Math.sin(t * 9 + e.seed + this.time * 20) * 10 * (1 - t) * t * 4;
            const nx = -(e.y2 - e.y1), ny = e.x2 - e.x1, nd = Math.hypot(nx, ny) || 1;
            pts.push(this.project(e.x1 + (x2 - e.x1) * t + nx / nd * wob, e.y1 + (y2 - e.y1) * t + ny / nd * wob, 20));
          }
          const path = taper(pts, 10 * z, 3 * z);
          ctx.strokeStyle = INK; ctx.lineWidth = 3 * z; ctx.stroke(path);
          shade3(ctx, path, '#4a2640', '#2b1428', '#7a3a5e', 2 * z, 1 * z);
          ctx.fillStyle = e.color;
          for (let i = 3; i < pts.length; i += 3) { ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1] - 3 * z, 1.8 * z, 0, TAU); ctx.fill(); }
          break;
        }
        case 'after': {
          ctx.setTransform(base);
          const [sx, sy] = this.project(e.x, e.y, 0);
          ctx.save();
          ctx.translate(sx, sy);
          ctx.scale(z * 1.18, z * 1.18);
          ctx.globalAlpha = 0.32 * (1 - k);
          drawVessel(ctx, { ...e.pose, flash: true }, 1.4);
          ctx.restore();
          break;
        }
        case 'label': {
          ctx.setTransform(base);
          const [sx, sy] = this.project(e.x, e.y, e.z + k * 30);
          ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
          ctx.font = `700 ${Math.round(13 + 3 * z)}px "Alegreya Sans", system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 4;
          ctx.strokeStyle = INK;
          ctx.strokeText(e.text, sx, sy);
          ctx.fillStyle = e.color;
          ctx.fillText(e.text, sx, sy);
          ctx.globalAlpha = 1;
          break;
        }
      }
    }
    ctx.setTransform(base);
  }

  drawLabels(ctx, w) {
    const z = this.cam.zoom;
    w.fighters.forEach((f, i) => {
      if (f.st === 'dead') return;
      const [sx, sy] = this.project(f.x, f.y, 76);
      const bw = 46, bh = 5;
      ctx.fillStyle = 'rgba(20,12,26,0.75)';
      ctx.fillRect(sx - bw / 2 - 1, sy - 1, bw + 2, bh + 2);
      ctx.fillStyle = this.col(i);
      ctx.fillRect(sx - bw / 2, sy, bw * clamp(f.hp / (f.maxHp || 100), 0, 1), bh);
      const card = this.opts.cardNames?.[i]?.[f.cmd];
      ctx.font = `700 ${12}px "Alegreya Sans", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.strokeText(f.name, sx, sy - 5);
      ctx.fillStyle = i === this.opts.mine ? BONE : '#e2b9c0';
      ctx.fillText(f.name, sx, sy - 5);
      if (card) {
        ctx.font = `700 ${11}px "Alegreya Sans", system-ui, sans-serif`;
        ctx.strokeText(card, sx, sy - 19);
        ctx.fillStyle = WISP;
        ctx.fillText(card, sx, sy - 19);
      }
    });
  }

  drawFog(ctx) {
    const t = this.time;
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 4; i++) {
      const x = ((t * (8 + i * 3) + i * 400) % (this.W + 600)) - 300;
      const y = this.H * (0.2 + i * 0.2);
      const r = 240 + i * 40;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(120,110,150,0.06)');
      g.addColorStop(1, 'rgba(120,110,150,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
