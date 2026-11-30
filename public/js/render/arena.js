// Draws a bout: a 3/4 view of a candle-lit clearing, depth-sorted vessels and
// props, spell telegraphs and the closing ring, with particles, shake and
// hit flashes layered on top. Reads any world-like object (live sim or a
// network snapshot view) and never changes it.

import { ARENA_R, EDGE_R, BODY_R, ROLL, WEAPONS, SPELLS, DEFAULT_LOOK } from '../sim/constants.js';
import { drawVessel, drawSigil, INK, BONE, BLOOD, CANDLE, WISP, SIDE, TILT, alpha, mix } from './art.js';
import { Fx } from './fx.js';
import { play } from '../audio.js';
import { makeRng } from '../sim/rng.js';

const FLOOR_HALF = 700; // world units covered by the floor canvas, each way
const FLOOR_SCALE = 1.25; // floor canvas pixels per world unit
const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const easeOut = (k) => 1 - (1 - k) * (1 - k);
function lerpAngle(a, b, k) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * k;
}

// ---------------------------------------------------------------- static scene

let scene = null;
function buildScene() {
  if (scene) return scene;
  const rng = makeRng(1337);
  const size = Math.round(FLOOR_HALF * 2 * FLOOR_SCALE);
  const floor = document.createElement('canvas');
  floor.width = floor.height = size;
  const g = floor.getContext('2d');
  const W = (v) => (v + FLOOR_HALF) * FLOOR_SCALE; // world -> floor px
  const S = (v) => v * FLOOR_SCALE;

  g.fillStyle = '#17121c';
  g.fillRect(0, 0, size, size);
  // Mossy clearing.
  const base = g.createRadialGradient(W(0), W(0), S(40), W(0), W(0), S(EDGE_R + 30));
  base.addColorStop(0, '#41594b');
  base.addColorStop(0.75, '#34483f');
  base.addColorStop(1, '#25332e');
  g.fillStyle = base;
  g.beginPath(); g.arc(W(0), W(0), S(EDGE_R + 26), 0, TAU); g.fill();
  // Patches and specks.
  g.save();
  g.beginPath(); g.arc(W(0), W(0), S(EDGE_R + 26), 0, TAU); g.clip();
  for (let i = 0; i < 70; i++) {
    const a = rng.range(0, TAU), r = Math.sqrt(rng.next()) * EDGE_R;
    g.fillStyle = rng.chance(0.5) ? 'rgba(30,44,38,0.35)' : 'rgba(90,120,96,0.18)';
    g.beginPath(); g.ellipse(W(Math.cos(a) * r), W(Math.sin(a) * r), S(rng.range(18, 60)), S(rng.range(12, 40)), rng.range(0, 3), 0, TAU); g.fill();
  }
  for (let i = 0; i < 5000; i++) {
    const a = rng.range(0, TAU), r = Math.sqrt(rng.next()) * (EDGE_R + 20);
    g.fillStyle = rng.chance(0.55) ? 'rgba(22,32,28,0.5)' : 'rgba(150,180,140,0.22)';
    g.fillRect(W(Math.cos(a) * r), W(Math.sin(a) * r), S(rng.range(1, 2.6)), S(rng.range(1, 2.6)));
  }
  // Flat stones.
  for (let i = 0; i < 26; i++) {
    const a = rng.range(0, TAU), r = rng.range(90, EDGE_R - 20);
    const x = W(Math.cos(a) * r), y = W(Math.sin(a) * r), rx = S(rng.range(8, 20)), ry = rx * rng.range(0.6, 0.9);
    g.fillStyle = 'rgba(20,16,26,0.45)';
    g.beginPath(); g.ellipse(x + S(2), y + S(3), rx, ry, 0, 0, TAU); g.fill();
    g.fillStyle = '#5d5866';
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,240,220,0.08)';
    g.beginPath(); g.ellipse(x - rx * 0.2, y - ry * 0.25, rx * 0.6, ry * 0.45, 0, 0, TAU); g.fill();
  }
  g.restore();
  // Carved ritual ring where the fight starts.
  g.strokeStyle = 'rgba(214,200,180,0.22)';
  g.lineWidth = S(9);
  g.beginPath(); g.arc(W(0), W(0), S(ARENA_R - 4), 0, TAU); g.stroke();
  g.strokeStyle = 'rgba(20,14,24,0.45)';
  g.lineWidth = S(2);
  g.beginPath(); g.arc(W(0), W(0), S(ARENA_R - 10), 0, TAU); g.stroke();
  g.beginPath(); g.arc(W(0), W(0), S(ARENA_R + 2), 0, TAU); g.stroke();
  // Runes around the ring.
  g.strokeStyle = 'rgba(30,20,34,0.6)';
  g.lineWidth = S(2.2);
  g.lineCap = 'round';
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU;
    const cx = Math.cos(a) * (ARENA_R - 4), cy = Math.sin(a) * (ARENA_R - 4);
    const t = a + Math.PI / 2;
    const ux = Math.cos(t), uy = Math.sin(t), vx = Math.cos(a), vy = Math.sin(a);
    g.beginPath();
    const k = i % 4;
    g.moveTo(W(cx - ux * 4), W(cy - uy * 4)); g.lineTo(W(cx + ux * 4), W(cy + uy * 4));
    if (k === 0) { g.moveTo(W(cx), W(cy)); g.lineTo(W(cx + vx * 3.5), W(cy + vy * 3.5)); }
    if (k === 1) { g.moveTo(W(cx - ux * 4), W(cy - uy * 4)); g.lineTo(W(cx + vx * 3.5), W(cy + vy * 3.5)); }
    if (k === 2) { g.moveTo(W(cx + ux * 4), W(cy + uy * 4)); g.lineTo(W(cx - vx * 3.5), W(cy - vy * 3.5)); }
    g.stroke();
  }
  // Inner seven-point star.
  g.strokeStyle = 'rgba(214,200,180,0.13)';
  g.lineWidth = S(5);
  g.beginPath();
  for (let i = 0; i <= 7; i++) {
    const a = -Math.PI / 2 + (i * TAU * 3) / 7;
    const x = W(Math.cos(a) * 160), y = W(Math.sin(a) * 160);
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.stroke();
  g.beginPath(); g.arc(W(0), W(0), S(170), 0, TAU); g.stroke();
  g.fillStyle = 'rgba(214,200,180,0.07)';
  g.beginPath(); g.arc(W(0), W(0), S(46), 0, TAU); g.fill();
  // Edge darkening.
  const edge = g.createRadialGradient(W(0), W(0), S(EDGE_R - 60), W(0), W(0), S(EDGE_R + 40));
  edge.addColorStop(0, 'rgba(18,13,22,0)');
  edge.addColorStop(1, 'rgba(18,13,22,0.75)');
  g.fillStyle = edge;
  g.beginPath(); g.arc(W(0), W(0), S(EDGE_R + 60), 0, TAU); g.fill();

  // Props, placed once.
  const props = [];
  const nCandles = 14;
  for (let i = 0; i < nCandles; i++) {
    const a = (i / nCandles) * TAU + 0.11;
    const r = ARENA_R + 18;
    props.push({ kind: 'candle', x: Math.cos(a) * r, y: Math.sin(a) * r, h: rng.range(9, 15), phase: rng.range(0, 10) });
  }
  for (let i = 0; i < 7; i++) {
    const a = rng.range(0, TAU), r = EDGE_R + rng.range(-6, 18);
    props.push({ kind: 'stone', x: Math.cos(a) * r, y: Math.sin(a) * r, h: rng.range(34, 58), w: rng.range(18, 26), rune: rng.chance(0.5) });
  }
  for (let i = 0; i < 40; i++) {
    const a = rng.range(Math.PI * 1.02, Math.PI * 1.98), r = rng.range(EDGE_R + 50, EDGE_R + 220);
    props.push({ kind: 'tree', x: Math.cos(a) * r, y: Math.sin(a) * r, h: rng.range(170, 260), w: rng.range(14, 22), seed: rng.seed() });
  }
  for (let i = 0; i < 14; i++) {
    const a = rng.range(-0.05, Math.PI + 0.05), r = rng.range(EDGE_R + 40, EDGE_R + 120);
    props.push({ kind: 'bush', x: Math.cos(a) * r, y: Math.sin(a) * r, s: rng.range(40, 70), seed: rng.seed() });
  }
  for (let i = 0; i < 16; i++) {
    const a = rng.range(0, TAU), r = rng.range(ARENA_R - 30, EDGE_R + 8);
    props.push({ kind: 'mushroom', x: Math.cos(a) * r, y: Math.sin(a) * r, s: rng.range(0.7, 1.3) });
  }
  for (let i = 0; i < 4; i++) {
    const a = rng.range(0, TAU), r = rng.range(ARENA_R + 6, EDGE_R);
    props.push({ kind: 'skull', x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  for (let i = 0; i < 300; i++) {
    const a = rng.range(0, TAU), r = Math.sqrt(rng.next()) * (EDGE_R + 10);
    if (r < 190 && rng.chance(0.7)) continue;
    props.push({ kind: 'tuft', x: Math.cos(a) * r, y: Math.sin(a) * r, s: rng.range(0.7, 1.3), lean: rng.range(-0.3, 0.3) });
  }
  scene = { floor, props };
  return scene;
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
    this.scene = buildScene();
    this.decals = document.createElement('canvas');
    this.decals.width = this.decals.height = this.scene.floor.width;
    this.dctx = this.decals.getContext('2d');
    this.cam = { x: 0, y: 0, zoom: 0.7, focusX: 0, focusY: 0, focusT: 0 };
    this.anim = [newAnim(), newAnim()];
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
  }

  reset(snap = true) {
    this.fx.clear();
    this.dctx.clearRect(0, 0, this.decals.width, this.decals.height);
    this.anim = [newAnim(), newAnim()];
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

  // Screen point (CSS pixels on the canvas) to a spot on the ground.
  unproject(sx, sy) {
    const c = this.cam;
    return { x: c.x + (sx - this.W / 2) / c.zoom, y: c.y + (sy - this.H / 2) / (c.zoom * TILT) };
  }

  // ---------------------------------------------------------------- events

  onEvents(events, { sound = true } = {}) {
    const w = this.world;
    if (!w) return;
    const fx = this.fx;
    const shk = this.opts.shake;
    const snd = (name, o = {}) => { if (sound) play(name, o); };
    for (const e of events) {
      const pan = e.x !== undefined ? clamp((e.x - this.cam.x) / 700, -0.8, 0.8) : 0;
      switch (e.type) {
        case 'swing': {
          const f = w.fighters[e.who];
          const wpn = WEAPONS[e.weapon];
          fx.effect({ kind: 'slash', x: f.x, y: f.y, aim: e.aim, arc: Math.min(wpn.arc, 2.5), reach: wpn.reach + 6, dir: e.combo % 2 ? -1 : 1, dur: e.weapon === 'hammer' ? 0.2 : 0.14, color: SIDE[e.who], heavy: e.last, weapon: e.weapon, who: e.who });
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
        case 'dodge':
          fx.label(e.x, e.y, 'Dodged', WISP);
          fx.ring(e.x, e.y, 16, 44, 0.3, WISP, 2);
          snd('dodge', { pan });
          break;
        case 'roll': {
          fx.dust(e.x, e.y, 6, 10, '#9c9483', 7);
          const a = this.anim[e.who];
          a.vsx += 1.6; a.vsy -= 1.6;
          snd('roll', { pan });
          break;
        }
        case 'cast':
          snd('cast', { pan });
          break;
        case 'blast': {
          fx.effect({ kind: 'beam', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, dur: 0.24, color: SIDE[e.who] });
          fx.sparks(e.x2, e.y2, 24, e.x2 - e.x1, e.y2 - e.y1, 12, SIDE[e.who]);
          fx.pendingDecals.push({ kind: 'scorch', x: e.x1, y: e.y1, x2: e.x2, y2: e.y2, w: 16, color: SIDE[e.who] });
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
          fx.effect({ kind: 'spikes', x: e.x, y: e.y, r: e.r, dur: 0.7, spikes, color: SIDE[e.who] });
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
        case 'dash':
          fx.dust(e.x, e.y, 6, 8, '#9c9483', 8);
          snd('dash', { pan });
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
      }
    }
  }

  // ---------------------------------------------------------------- update

  updateAnims(dt) {
    const w = this.world;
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
        this.fx.effect({ kind: 'after', x: f.x, y: f.y, pose: this.poseFor(f, a), dur: 0.22, color: SIDE[i] });
      }
      if (f.st === 'roll' && Math.random() < 0.35) this.fx.dust(f.x, f.y, 1, 6, '#9c9483', 5);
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
      const wpn = WEAPONS[loadout.weapon];
      const step = wpn.combo[f.atk.i] || wpn.combo[0];
      const dir = (f.atk.i % 2 ? -1 : 1) * a.facing;
      const half = Math.min(wpn.arc, 2.4) / 2;
      const start = sa - dir * (half + 0.55), end = sa + dir * half;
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
    } else if (f.st === 'roll') {
      roll = clamp(f.stT / ROLL.dur, 0, 1) * TAU * a.facing;
      showWeapon = false;
      sx *= 0.92; sy *= 0.88;
    } else if (f.st === 'dash') {
      showWeapon = false;
      sx *= 1.25; sy *= 0.82;
    }
    const dead = f.st === 'dead';
    return {
      look, loadout, facing: a.facing,
      back: !dead && f.st !== 'roll' && Math.sin(aim) < -0.62,
      t: this.time + f.side * 1.7, walk: a.walk,
      hop: moving ? Math.abs(Math.sin(a.walk)) * 3.4 : Math.abs(Math.sin((this.time + f.side) * 2.4)) * 0.7,
      tilt, sx, sy,
      flash: f.flash > 0.02, hurt: f.st === 'hurt' || a.hurtT > 0.15, dead, deadT: a.deadT,
      blink: a.blinkT < 0, lookX: Math.cos(aim) * a.facing, lookY: Math.sin(aim) * 0.8,
      weaponAngle, showWeapon: showWeapon && !dead, weaponFront: Math.sin(aim) > -0.35,
      cast, castColor: SIDE[f.side], roll, mouth, glow: cast,
    };
  }

  updateCamera(dt, snap = false) {
    const w = this.world;
    const c = this.cam;
    const fs = w.fighters;
    let ax = fs[0].x, ay = fs[0].y, bx = fs[1].x, by = fs[1].y;
    let cx = (ax + bx) / 2, cy = (ay + by) / 2;
    const dx = Math.abs(ax - bx), dy = Math.abs(ay - by);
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
      if (p.kind !== 'candle') continue;
      const fl = 0.8 + Math.sin(this.time * 9 + p.phase) * 0.1 + Math.sin(this.time * 23 + p.phase) * 0.06;
      const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 95);
      gr.addColorStop(0, alpha(CANDLE, 0.22 * fl));
      gr.addColorStop(1, alpha(CANDLE, 0));
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(p.x, p.y, 95, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    this.drawRingGround(ctx);
    this.drawGroundMarks(ctx, w);
    // Shadows.
    for (const f of w.fighters) {
      const rx = f.st === 'dead' ? 26 : f.st === 'roll' ? 15 : 19;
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
      const n = Math.max(24, Math.round((TAU * w.borderR) / 30));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + w.borderR * 0.002;
        const r = w.borderR + 10;
        items.push({ y: Math.sin(a) * r, thorn: { x: Math.cos(a) * r, y: Math.sin(a) * r, h: 16 + ((i * 7919) % 13), i } });
      }
    }
    w.fighters.forEach((f, i) => { if (f.mark && f.st !== 'dead') items.push({ y: f.mark.y - 0.1, stake: { ...f.mark, side: i, card: f.cmd } }); });
    if (this.opts.ghostMark) items.push({ y: this.opts.ghostMark.y, stake: { ...this.opts.ghostMark, ghost: true } });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) {
      if (it.stake) this.drawStake(ctx, it.stake);
      else if (it.f) this.drawFighter(ctx, it.f, it.i);
      else if (it.block) this.drawWallBlock(ctx, it.block);
      else if (it.thorn) this.drawThorn(ctx, it.thorn);
      else this.drawProp(ctx, it.p, w);
    }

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
    ctx.save();
    ctx.beginPath();
    ctx.rect(-FLOOR_HALF * 2, -FLOOR_HALF * 2, FLOOR_HALF * 4, FLOOR_HALF * 4);
    ctx.arc(0, 0, Math.max(0.1, r), 0, TAU, true);
    ctx.fillStyle = 'rgba(16,8,18,0.66)';
    ctx.fill('evenodd');
    // Soft inner edge.
    const g = ctx.createRadialGradient(0, 0, Math.max(0, r - 40), 0, 0, r + 4);
    g.addColorStop(0, 'rgba(16,8,18,0)');
    g.addColorStop(1, 'rgba(16,8,18,0.45)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r + 4, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = alpha(BLOOD, 0.75);
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 10]);
    ctx.lineDashOffset = -this.time * 30;
    ctx.beginPath(); ctx.arc(0, 0, Math.max(0.1, r), 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = alpha(BLOOD, 0.25);
    ctx.lineWidth = 12;
    ctx.beginPath(); ctx.arc(0, 0, Math.max(0.1, r + 2), 0, TAU); ctx.stroke();
    ctx.restore();
  }

  drawGroundMarks(ctx, w) {
    // Markers planted for cards that need a place.
    const marks = w.fighters.map((f) => (f.mark && f.st !== 'dead' ? { ...f.mark, side: f.side, f } : null)).filter(Boolean);
    if (this.opts.ghostMark) marks.push({ ...this.opts.ghostMark, ghost: true });
    for (const m of marks) {
      const col = SIDE[m.side];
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
    // Bloom marks that are about to erupt.
    for (const h of w.hazards) {
      const k = clamp(h.t / h.delay, 0, 1);
      const col = SIDE[h.owner];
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
      const col = SIDE[f.side];
      // Charging beam telegraph.
      if (f.st === 'cast' && f.cast.phase === 0) {
        const sp = SPELLS[f.loadout.spell];
        const k = clamp(f.cast.t / sp.windup, 0, 1);
        const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
        if (f.loadout.spell === 'blast') {
          ctx.strokeStyle = alpha(col, 0.2 + 0.4 * k);
          ctx.lineWidth = 4 + 22 * k;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(f.x + ax * 24, f.y + ay * 24); ctx.lineTo(f.x + ax * sp.length, f.y + ay * sp.length); ctx.stroke();
          ctx.strokeStyle = alpha('#ffffff', 0.35 + 0.4 * Math.abs(Math.sin(this.time * 40)) * k);
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else if (f.loadout.spell === 'bloom' || f.loadout.spell === 'wall') {
          const d = sp.range;
          ctx.strokeStyle = alpha(col, 0.5 * k + 0.2);
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          if (f.loadout.spell === 'bloom') ctx.arc(f.x + ax * d, f.y + ay * d, sp.radius, 0, TAU);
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
    ctx.save();
    ctx.translate(sx, sy);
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
      ctx.fillStyle = k % 2 ? '#655d70' : '#746c80';
      ctx.beginPath();
      ctx.moveTo(...bot[k]); ctx.lineTo(...bot[k2]); ctx.lineTo(...top[k2]); ctx.lineTo(...top[k]); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#a49bad';
    ctx.beginPath();
    ctx.moveTo(...top[0]); for (let k = 1; k < 4; k++) ctx.lineTo(...top[k]); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = alpha(SIDE[wl.owner], 0.7);
    ctx.lineWidth = Math.max(1, this.cam.zoom * 1.4);
    const [mx, my] = P((x0 + x1) / 2, (y0 + y1) / 2, h * 0.55);
    ctx.beginPath(); ctx.moveTo(mx - 3 * this.cam.zoom, my - 5 * this.cam.zoom); ctx.lineTo(mx, my + 4 * this.cam.zoom); ctx.lineTo(mx + 3 * this.cam.zoom, my - 5 * this.cam.zoom); ctx.stroke();
  }

  // A planted stake with a banner that carries the card's sigil.
  drawStake(ctx, m) {
    const z = this.cam.zoom;
    const [sx, sy] = this.project(m.x, m.y, 0);
    const col = SIDE[m.side];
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

  drawProp(ctx, p, w) {
    const z = this.cam.zoom;
    const [sx, sy] = this.project(p.x, p.y, 0);
    if (sx < -200 || sx > this.W + 200 || sy < -320 || sy > this.H + 120) return;
    const ol = Math.max(1.1, z * 1.5);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    switch (p.kind) {
      case 'tuft': {
        let bend = Math.sin(this.time * 1.6 + p.x * 0.02) * 1.6 + p.lean * 6;
        for (const f of w.fighters) {
          const dx = p.x - f.x, dy = p.y - f.y, d = Math.hypot(dx, dy);
          if (d < 46) bend += (dx / (d || 1)) * (46 - d) * 0.22;
        }
        const h = 11 * p.s * z, b = bend * z;
        ctx.strokeStyle = '#2e4136';
        ctx.lineWidth = 2.4 * z;
        ctx.beginPath();
        for (const o of [-3, 0, 3]) {
          ctx.moveTo(sx + o * z, sy);
          ctx.quadraticCurveTo(sx + o * z * 1.2, sy - h * 0.6, sx + o * z * 1.6 + b, sy - h * (o === 0 ? 1.2 : 0.9));
        }
        ctx.stroke();
        ctx.strokeStyle = '#6c8a68';
        ctx.lineWidth = 1.2 * z;
        ctx.stroke();
        break;
      }
      case 'candle': {
        const h = p.h * z, wv = 4 * z;
        ctx.fillStyle = BONE;
        ctx.strokeStyle = INK;
        ctx.lineWidth = ol;
        ctx.beginPath(); ctx.roundRect(sx - wv, sy - h, wv * 2, h, 2 * z); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#cdb994';
        ctx.fillRect(sx + wv * 0.2, sy - h + ol, wv * 0.7, h - ol * 2);
        const fl = Math.sin(this.time * 11 + p.phase) * 1.2 * z;
        ctx.globalCompositeOperation = 'lighter';
        const gr = ctx.createRadialGradient(sx, sy - h - 6 * z, 0, sx, sy - h - 6 * z, 26 * z);
        gr.addColorStop(0, alpha(CANDLE, 0.55));
        gr.addColorStop(1, alpha(CANDLE, 0));
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(sx, sy - h - 6 * z, 26 * z, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = CANDLE;
        ctx.beginPath();
        ctx.moveTo(sx, sy - h - 12 * z + fl);
        ctx.quadraticCurveTo(sx + 4 * z, sy - h - 3 * z, sx, sy - h - 1 * z);
        ctx.quadraticCurveTo(sx - 4 * z, sy - h - 3 * z, sx, sy - h - 12 * z + fl);
        ctx.fill();
        ctx.fillStyle = '#fff3d6';
        ctx.beginPath(); ctx.arc(sx, sy - h - 4 * z, 1.6 * z, 0, TAU); ctx.fill();
        break;
      }
      case 'stone': {
        const h = p.h * z, wv = p.w * z / 2;
        ctx.fillStyle = '#4f4859';
        ctx.strokeStyle = INK;
        ctx.lineWidth = ol;
        ctx.beginPath();
        ctx.moveTo(sx - wv, sy);
        ctx.lineTo(sx - wv * 0.85, sy - h * 0.8);
        ctx.quadraticCurveTo(sx - wv * 0.2, sy - h * 1.05, sx + wv * 0.8, sy - h * 0.86);
        ctx.lineTo(sx + wv, sy);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#3d374a';
        ctx.fillRect(sx + wv * 0.3, sy - h * 0.8, wv * 0.6, h * 0.78);
        ctx.fillStyle = '#4a6646';
        ctx.beginPath(); ctx.ellipse(sx - wv * 0.1, sy - h * 0.92, wv * 0.7, 3.5 * z, -0.1, 0, TAU); ctx.fill();
        if (p.rune) {
          ctx.strokeStyle = alpha(CANDLE, 0.55 + 0.25 * Math.sin(this.time * 2 + p.x));
          ctx.lineWidth = 1.6 * z;
          ctx.beginPath();
          ctx.moveTo(sx - 3 * z, sy - h * 0.55); ctx.lineTo(sx, sy - h * 0.35); ctx.lineTo(sx + 3 * z, sy - h * 0.55);
          ctx.moveTo(sx, sy - h * 0.62); ctx.lineTo(sx, sy - h * 0.25);
          ctx.stroke();
        }
        break;
      }
      case 'tree': {
        const h = p.h * z, wv = p.w * z;
        const rng = makeRng(p.seed);
        ctx.fillStyle = '#211a28';
        ctx.strokeStyle = INK;
        ctx.lineWidth = ol;
        ctx.beginPath();
        ctx.moveTo(sx - wv, sy);
        ctx.quadraticCurveTo(sx - wv * 0.6, sy - h * 0.5, sx - wv * 0.4, sy - h);
        ctx.lineTo(sx + wv * 0.4, sy - h);
        ctx.quadraticCurveTo(sx + wv * 0.6, sy - h * 0.5, sx + wv, sy);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        const cols = ['#1a2421', '#20302b', '#172019'];
        for (let i = 0; i < 7; i++) {
          const ox = rng.range(-2.6, 2.6) * wv, oy = rng.range(0.6, 1.05) * h, r = rng.range(1.6, 2.8) * wv;
          ctx.fillStyle = cols[i % 3];
          ctx.beginPath(); ctx.arc(sx + ox, sy - oy, r, 0, TAU); ctx.fill(); ctx.stroke();
        }
        break;
      }
      case 'bush': {
        const rng = makeRng(p.seed);
        const s = p.s * z;
        ctx.strokeStyle = INK;
        ctx.lineWidth = ol;
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = i % 2 ? '#18201d' : '#1e2a25';
          const ox = rng.range(-1, 1) * s, oy = rng.range(0.1, 0.7) * s, r = rng.range(0.4, 0.7) * s;
          ctx.beginPath(); ctx.arc(sx + ox, sy - oy, r, 0, TAU); ctx.fill(); ctx.stroke();
        }
        break;
      }
      case 'mushroom': {
        const s = p.s * z;
        ctx.strokeStyle = INK;
        ctx.lineWidth = ol;
        ctx.fillStyle = BONE;
        ctx.beginPath(); ctx.roundRect(sx - 2 * s, sy - 8 * s, 4 * s, 8 * s, 1.5 * s); ctx.fill(); ctx.stroke();
        ctx.fillStyle = BLOOD;
        ctx.beginPath(); ctx.ellipse(sx, sy - 8 * s, 7 * s, 5 * s, 0, Math.PI, TAU); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = BONE;
        ctx.beginPath(); ctx.arc(sx - 2.5 * s, sy - 10.5 * s, 1.2 * s, 0, TAU); ctx.arc(sx + 2.4 * s, sy - 9.5 * s, 0.9 * s, 0, TAU); ctx.fill();
        break;
      }
      case 'skull': {
        ctx.strokeStyle = INK;
        ctx.lineWidth = ol;
        ctx.fillStyle = '#ddd0b4';
        ctx.beginPath(); ctx.ellipse(sx, sy - 5 * z, 6 * z, 5 * z, 0, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = INK;
        ctx.beginPath(); ctx.arc(sx - 2.2 * z, sy - 5 * z, 1.5 * z, 0, TAU); ctx.arc(sx + 2.2 * z, sy - 5 * z, 1.5 * z, 0, TAU); ctx.fill();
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
      ctx.fillStyle = SIDE[i];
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
