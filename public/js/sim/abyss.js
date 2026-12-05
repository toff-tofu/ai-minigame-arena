// The abyss kit (levels 92 to 200): twenty-three weapons, twenty spells and
// twenty cloaks, each with a rule of its own. Their numbers live in
// constants.js; this file is where they act. Like arcana.js, everything is
// plain data in world.arcana plus plain numbers on fighters, so worlds stay
// clone-friendly and the network snapshot can carry them.
//
// sim.js, arcana.js and cloaks.js call in here through a handful of hooks:
//   weapon release / hit / whiff / damage, spell release, arcana updates,
//   damage intercepts (parries, shields, held-back hurt), cloak ticks and
//   per-fighter statuses.

import { DT, BODY_R, EDGE_R, SPIRIT_MAX, SPIRIT_REGEN, KNOCK_DECAY, WEAPONS, SPELLS } from './constants.js';
import {
  tryHit, applyDamage, enemies, wallCut, closestOnSegment, clampToBounds, outOfBounds, rad, angleDiff, wrapAngle, swingReaches, releaseSpell,
} from './sim.js';
import { weaponHit, slow, bounce, addArc, dropArc, mineArc, TICK_KINDS, WEAPON_KINDS } from './arcana.js';
import { fieldNorm } from './field.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const emit = (world, e) => world.events.push(e);
const alive = (t) => t && t.st !== 'dead' && !t.hidden;
const boss = (t) => !!(t.mon && t.mon.boss);
const hyp = Math.hypot;
const seg = { x: 0, y: 0, t: 0 };

export { ABYSS_WEAPON_KINDS, ABYSS_TICK_KINDS, ABYSS_SPELL_KINDS, ABYSS_SHOTS, ABYSS_LOBS } from './abyss-kinds.js';
import { ABYSS_SHOTS } from './abyss-kinds.js';

// ---------------------------------------------------------------- helpers

const spellOf = (src, id) => (src?.loadout?.spell === id ? src.spell : SPELLS[id]);
const weaponOf = (src, id) => (src?.loadout?.weapon === id ? src.weapon : WEAPONS[id]);

function spellHit(world, src, t, dmg, dx, dy, kb, stun, kind) {
  if (tryHit(world, src, t, dmg, dx, dy, kb, stun, kind)) { emit(world, { type: 'spellHit', who: src.side, dmg }); return true; }
  return false;
}
// The nearest living foe inside a cone ahead.
function aimedFoe(world, f, half, range) {
  let best = null, bd = Infinity;
  for (const o of enemies(world, f)) {
    if (!alive(o)) continue;
    const dx = o.x - f.x, dy = o.y - f.y, d = hyp(dx, dy) || 1;
    if (d > range + rad(o) || Math.abs(angleDiff(Math.atan2(dy, dx), f.aim)) > half + rad(o) / d) continue;
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
function nearestFoe(world, f, x, y, range, not = null) {
  let best = null, bd = range;
  for (const o of enemies(world, f)) {
    if (!alive(o) || o === not) continue;
    const d = hyp(o.x - x, o.y - y);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
// Where a lob lands: on the nearest foe ahead in range, else most of the way out.
function lobPoint(world, f, c) {
  let dist = c.max * 0.8;
  const o = aimedFoe(world, f, 0.45, c.max + 30);
  if (o) dist = clamp(hyp(o.x - f.x, o.y - f.y), c.min, c.max);
  const p = clampToBounds(world, f.x + Math.cos(f.aim) * dist, f.y + Math.sin(f.aim) * dist, 10);
  p.d = dist;
  return p;
}
// Knock t so that it travels to (x, y) and stops (knockback decays exponentially).
function sendTo(t, x, y) {
  const k = KNOCK_DECAY * Math.sqrt(t.cloak?.kbMul ?? 1) / Math.sqrt(t.mass ?? 1);
  t.kx = (x - t.x) * k; t.ky = (y - t.y) * k;
}
function burst(world, src, x, y, r, fn) {
  for (const o of enemies(world, src)) {
    if (!alive(o)) continue;
    const dx = o.x - x, dy = o.y - y, d = hyp(dx, dy);
    if (d < r + rad(o) * 0.6) fn(o, d > 1 ? dx / d : 1, d > 1 ? dy / d : 0, d);
  }
}
const step = (world, a, spd) => { a.px = a.x; a.py = a.y; return [a.x + Math.cos(a.ang) * spd * DT, a.y + Math.sin(a.ang) * spd * DT]; };
const blocked = (world, a, nx, ny) => outOfBounds(world, nx, ny) || wallCut(world, a.x, a.y, nx, ny) < 1;
function struck(world, src, x, y, r, skip) {
  for (const o of enemies(world, src)) if (alive(o) && !(skip && skip.includes(o.side)) && hyp(o.x - x, o.y - y) < rad(o) + r) return o;
  return null;
}
// Bounce off pillars too (arcana.bounce handles walls and the edge).
function reflect(world, a, nx, ny) {
  for (const p of world.pillars || []) {
    const dx = nx - p.x, dy = ny - p.y, d = hyp(dx, dy);
    if (d > p.r + 12) continue;
    const ux = dx / (d || 1), uy = dy / (d || 1);
    let vx = Math.cos(a.ang), vy = Math.sin(a.ang);
    const dot = vx * ux + vy * uy;
    if (dot >= 0) continue;
    vx -= 2 * dot * ux; vy -= 2 * dot * uy;
    a.ang = Math.atan2(vy, vx);
    return true;
  }
  return bounce(world, a, nx, ny);
}
function inTriangle(px, py, P) {
  const s = (a, b) => (px - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (py - b[1]);
  const d1 = s(P[0], P[1]), d2 = s(P[1], P[2]), d3 = s(P[2], P[0]);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}
export function starPoints(a) {
  return [0, 1, 2].map((k) => { const g = a.ang + Math.PI / 2 + k * TAU / 3; return [a.x + Math.cos(g) * a.r, a.y + Math.sin(g) * a.r]; });
}

// ---------------------------------------------------------------- per-fighter state

export function freshAbyssState() {
  return {
    sawRev: 0, emberN: 0, emberT: 0, emberTick: 0, emberHop: 0, emberBy: -1, toxT: 0, toxDmg: 0, toxBy: -1,
    drumN: 0, drumLast: -9, rodOut: false, starRot: 0, hexN: 0, hexExp: 0, hexSeen: 0, hexCd: 0, hexBy: -1, hexFlare: 0,
    twinT: 0, twinBy: -1, twinSign: 0, webT: 0, parryT: 0, riposteT: 0, riposteTo: -1, momN: 0, momLast: -9,
    moonTo: -1, moonT: 0, moonLen: 0, air: false, zipT: 0,
    iceT: 0, sanctT: 0, debt: 0, debtTick: 0, airT: 0, fearT: 0, fearX: 0, fearY: 0, spinT: 0, spinBy: -1, spinA: 0, spinCd: 0,
    trailT: 0, trailX: 0, trailY: 0, oathTo: -1, oathT: 0, oathN: 0, phaseT: 0, phaseX: 0, phaseY: 0, phaseHit: [], echoQ: null, echoing: false,
    abyInit: 0, abySpeed: 1, laneT: 0, auroraD: 0, auroraX: 0, auroraY: 0, staticN: 0, staticD: 0, staticX: 0, staticY: 0, cryptUsed: 0, foreT: 0,
    shield: 0, fadeT: 0, fadeK: 0, fadeX: 0, fadeY: 0, coins: 0, bark: 0, barkT: 0, iceHp: 0, iceBroken: 0, flareT: 0, saintCd: 0,
    cryN: 0, cryT: 0, cryCd: 0, darkT: 0, eclipseUsed: 0,
  };
}

// ---------------------------------------------------------------- weapons

export const ABYSS_WEAPON = {
  saw: {
    release(world, f, st) {
      f.atk.hitDone = true;
      for (const o of mineArc(world, f, 'saw')) dropArc(world, o);
      addArc(world, { kind: 'saw', owner: f.side, team: f.team, x: f.x, y: f.y, ang: f.aim, life: st.active + 0.02, tick: 0, n: Math.floor(f.sawRev), r: f.weapon.reach });
      emit(world, { type: 'sawRev', who: f.side, x: f.x, y: f.y });
    },
  },
  grapple: {
    release(world, f, st) {
      f.atk.hitDone = true;
      const c = f.weapon.hook, ax = Math.cos(f.aim), ay = Math.sin(f.aim);
      for (const o of mineArc(world, f, 'hook')) dropArc(world, o);
      addArc(world, { kind: 'hook', owner: f.side, team: f.team, x: f.x + ax * 24, y: f.y + ay * 24, x0: f.x, y0: f.y, ang: f.aim, life: c.range / c.speed, dmg: st.dmg, spd: c.speed, danger: 12 });
      emit(world, { type: 'throw', who: f.side, x: f.x, y: f.y });
    },
  },
  ember: {
    hit(world, f, st, t) {
      const c = f.weapon.ember;
      if (st.flare && t.emberN >= c.need) {
        const n = t.emberN;
        t.emberN = 0; t.emberT = 0;
        emit(world, { type: 'emberFlare', who: f.side, x: t.x, y: t.y, n });
        weaponHit(world, f, t, c.flare * n, 0, 0, 160, 0.3, 'emberFlare');
        burst(world, f, t.x, t.y, 90, (o, nx, ny) => { if (o !== t) weaponHit(world, f, o, c.flare * n * 0.5, nx, ny, 160, 0.2, 'emberFlare'); });
        return;
      }
      t.emberN = Math.min(c.max, t.emberN + 1); t.emberT = c.dur; t.emberBy = f.side;
    },
  },
  starsling: {
    release(world, f, st) {
      f.atk.hitDone = true;
      const c = f.weapon.lob, p = lobPoint(world, f, c);
      f.starRot ^= 1;
      addArc(world, { kind: 'starlob', owner: f.side, team: f.team, x: p.x, y: p.y, x0: f.x, y0: f.y, r: c.r, life: c.flight + p.d / 1600, n: f.starRot, ang: f.aim + f.starRot * Math.PI / 4, dmg: st.dmg, kb: st.kb, stun: st.stun, danger: c.r });
      emit(world, { type: 'loose', who: f.side, x: f.x, y: f.y, heavy: true });
    },
  },
  drum: {
    release(world, f, st) {
      const c = f.weapon.drum, ph = world.time % c.period;
      if (ph < c.window || c.period - ph < c.window) {
        f.drumN = world.time - f.drumLast < c.period * 2.2 ? Math.min(c.max, f.drumN + 1) : 1;
        f.drumLast = world.time;
        const R = c.r0 + c.rPer * (f.drumN - 1);
        addArc(world, { kind: 'drumwave', owner: f.side, team: f.team, x: f.x, y: f.y, r: 20, x2: R, y2: 0, n: f.drumN, life: 0.36, hit: [], danger: R });
        emit(world, { type: 'drumBeat', who: f.side, x: f.x, y: f.y, n: f.drumN, r: R });
      } else {
        f.drumN = 0;
        emit(world, { type: 'offBeat', who: f.side, x: f.x, y: f.y });
      }
    },
  },
  rod: {
    release(world, f, st) {
      f.atk.hitDone = true;
      const c = f.weapon.rod;
      const old = mineArc(world, f, 'trident')[0];
      if (old) {
        // Call the thunder down on the rod; the trident comes home with it.
        emit(world, { type: 'rodStrike', who: f.side, x: old.x, y: old.y, r: c.strikeR });
        burst(world, f, old.x, old.y, c.strikeR, (o, nx, ny) => weaponHit(world, f, o, c.strike, nx, ny, 260, 0.35, 'rodStrike'));
        dropArc(world, old);
        f.rodOut = false;
        return;
      }
      const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
      f.rodOut = true;
      addArc(world, { kind: 'trident', owner: f.side, team: f.team, x: f.x + ax * 24, y: f.y + ay * 24, x0: f.x, y0: f.y, ang: f.aim, life: c.range / c.speed, back: 0, tick: c.every, dmg: st.dmg, spd: c.speed, danger: 14 });
      emit(world, { type: 'throw', who: f.side, x: f.x, y: f.y });
    },
  },
  sting: {
    release(world, f, st) {
      f.atk.hitDone = true;
      const c = f.weapon.sting;
      const p = clampToBounds(world, f.x + Math.cos(f.aim) * c.at, f.y + Math.sin(f.aim) * c.at, 10);
      addArc(world, { kind: 'sting', owner: f.side, team: f.team, x: p.x, y: p.y, x2: f.x, y2: f.y, r: c.r, life: c.delay, dmg: st.dmg, danger: c.r });
    },
  },
  sun: {
    release(world, f, st) {
      f.atk.hitDone = true;
      const c = f.weapon.sun;
      for (const o of mineArc(world, f, 'sunglaive')) { emit(world, { type: 'sunFade', who: f.side, x: o.x, y: o.y }); dropArc(world, o); }
      const o = aimedFoe(world, f, 0.5, c.range + 40);
      const d = o ? clamp(hyp(o.x - f.x, o.y - f.y), 60, c.range) : c.range;
      const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
      const cut = wallCut(world, f.x, f.y, f.x + ax * d, f.y + ay * d);
      const q = clampToBounds(world, f.x + ax * Math.max(30, d * cut - 20), f.y + ay * Math.max(30, d * cut - 20), 20);
      addArc(world, { kind: 'sunglaive', owner: f.side, team: f.team, x: f.x + ax * 20, y: f.y + ay * 20, ang: f.aim, cx: q.x, cy: q.y, x2: q.x, y2: q.y, back: 0, life: 2, hit: [], cd: {}, dmg: st.dmg, spd: c.speed, danger: 24 });
      emit(world, { type: 'throw', who: f.side, x: f.x, y: f.y });
    },
  },
  door: {
    release(world, f, st) {
      if (!st.door) return;
      const c = f.weapon.door, ax = Math.cos(f.aim), ay = Math.sin(f.aim);
      const mine = world.walls.filter((w) => w.owner === f.side && w.door);
      const near = mine.find((w) => hyp((w.x1 + w.x2) / 2 - f.x, (w.y1 + w.y2) / 2 - f.y) < c.kickR);
      if (near) {
        // Kick the door: it slides off, carrying whoever it meets.
        const cx = (near.x1 + near.x2) / 2, cy = (near.y1 + near.y2) / 2;
        world.walls.splice(world.walls.indexOf(near), 1);
        emit(world, { type: 'wallFall', x: cx, y: cy, id: near.id, quiet: true });
        let ang = Math.atan2(cy - f.y, cx - f.x);
        if (Math.abs(angleDiff(ang, f.aim)) > 1.2) ang = f.aim;
        addArc(world, { kind: 'slab', owner: f.side, team: f.team, x: cx, y: cy, ang, r: c.len / 2, life: c.slide, hit: [], spd: c.speed, danger: 50 });
        emit(world, { type: 'doorKick', who: f.side, x: cx, y: cy });
        f.atk.hitDone = true;
        return;
      }
      for (const w of mine) { world.walls.splice(world.walls.indexOf(w), 1); emit(world, { type: 'wallFall', x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2, id: w.id }); }
      const d = rad(f) + 34, cx = f.x + ax * d, cy = f.y + ay * d, px = -ay * c.len / 2, py = ax * c.len / 2;
      const wall = { owner: f.side, door: true, x1: cx - px, y1: cy - py, x2: cx + px, y2: cy + py, len: c.len, thick: c.thick, t: 0, life: c.life, id: 2e7 + world.tick * 2 + f.side };
      world.walls.push(wall);
      emit(world, { type: 'wallRise', who: f.side, x: cx, y: cy, id: wall.id, door: true });
    },
  },
  moon: {
    dmg(world, f, st, t, d, dmg) { return { dmg: f.moonT > 0 && f.moonTo === t.side ? dmg + f.weapon.moon.bonus : dmg, stun: st.stun }; },
    hit(world, f, st, t) {
      const c = f.weapon.moon;
      if (f.moonT > 0 && f.moonTo === t.side) { f.moonLen = Math.max(c.min, f.moonLen - c.shorten); emit(world, { type: 'moonTighten', who: f.side, x: t.x, y: t.y }); return; }
      if (!st.bind || boss(t)) return;
      f.moonTo = t.side; f.moonT = c.life; f.moonLen = c.len;
      for (const o of mineArc(world, f, 'moonlink')) dropArc(world, o);
      addArc(world, { kind: 'moonlink', owner: f.side, team: f.team, tgt: t.side, x: t.x, y: t.y, x2: f.x, y2: f.y, life: c.life, r: c.len });
      emit(world, { type: 'moonBind', who: f.side, x: t.x, y: t.y });
    },
  },
  leap: {
    release(world, f, st) {
      if (!st.leap) return;
      f.atk.hitDone = true;
      const c = f.weapon.leap, ax = Math.cos(f.aim), ay = Math.sin(f.aim);
      const o = aimedFoe(world, f, 0.5, c.range + 60);
      let d = o ? clamp(hyp(o.x - f.x, o.y - f.y) - 10, 40, c.range) : c.range;
      d = Math.max(0, d * wallCut(world, f.x, f.y, f.x + ax * d, f.y + ay * d) - rad(f));
      const p = clampToBounds(world, f.x + ax * d, f.y + ay * d, rad(f) + 2);
      f.air = true;
      addArc(world, { kind: 'leap', owner: f.side, team: f.team, x: p.x, y: p.y, x0: f.x, y0: f.y, r: c.r, life: c.time, danger: c.r });
      emit(world, { type: 'leapUp', who: f.side, x: f.x, y: f.y });
    },
  },
  hex: {
    release(world, f, st) {
      if (st.flare) { f.hexFlare = f.weapon.hex.flareT; emit(world, { type: 'hexFlare', who: f.side, x: f.x, y: f.y }); }
    },
    hit(world, f, st, t) { t.hexExp += 0.45; t.hexBy = f.side; },
  },
  draw: {
    release(world, f, st) {
      f.atk.hitDone = true;
      const c = f.weapon.draw, d = clamp(f.atk.draw || 0, 0, 1);
      const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
      const base = { kind: 'bonearrow', owner: f.side, team: f.team, x: f.x + ax * 26, y: f.y + ay * 26, x0: f.x, y0: f.y, hit: [] };
      if (d < 0.5) {
        for (let i = 0; i < c.fan; i++) {
          const ang = f.aim + (i - (c.fan - 1) / 2) * c.spread;
          addArc(world, { ...base, hit: [], ang, life: c.fanRange / c.fanSpeed, dmg: c.fanDmg, spd: c.fanSpeed, n: 0, danger: 12 });
        }
      } else {
        addArc(world, { ...base, ang: f.aim, life: c.pierceRange / c.pierceSpeed, dmg: c.pierceDmg + c.pierceAdd * d, spd: c.pierceSpeed, n: 1, pin: d >= 0.95 ? 1 : 0, danger: 18 });
      }
      emit(world, { type: 'loose', who: f.side, x: f.x, y: f.y, heavy: d >= 0.5 });
    },
  },
  twin: {
    release(world, f, st) {
      f.atk.hitDone = true;
      const c = f.weapon.twin;
      const o = aimedFoe(world, f, 0.5, c.range + 40);
      const d = o ? clamp(hyp(o.x - f.x, o.y - f.y), 90, c.range) : c.range;
      const ex = f.x + Math.cos(f.aim) * d, ey = f.y + Math.sin(f.aim) * d;
      for (const s of [1, 2]) addArc(world, { kind: 'twinblade', owner: f.side, team: f.team, x: f.x, y: f.y, sx: f.x, sy: f.y, ex, ey, ang: f.aim, n: s, life: c.time * 1.3, hit: [], dmg: st.dmg, danger: 16 });
      emit(world, { type: 'throw', who: f.side, x: f.x, y: f.y });
    },
  },
  drag: {
    release(world, f, st) {
      f.atk.hitDone = true;
      const w = weight(world, f);
      w.back = 1; w.ht = 0; w.hdur = st.active; w.hA0 = Math.atan2(w.y - f.y, w.x - f.x); w.hit = []; w.hdmg = st.dmg; w.hkb = st.kb; w.hstun = st.stun;
      // Swing the way that brings it across the aim first.
      w.hdir = angleDiff(f.aim, w.hA0) >= 0 ? 1 : -1;
      emit(world, { type: 'heave', who: f.side, x: f.x, y: f.y });
    },
  },
  parry: {
    release(world, f, st) {
      if (!st.guard) return;
      f.atk.hitDone = true;
      f.parryT = st.active;
      emit(world, { type: 'guardUp', who: f.side, x: f.x, y: f.y });
    },
  },
  web: {
    dmg(world, f, st, t, d, dmg) { return t.webT > 0 ? { dmg: dmg * f.weapon.web.crit, stun: Math.max(st.stun, 0.3) } : { dmg, stun: st.stun }; },
    hit(world, f, st, t) { if (t.webT > 0) { t.webT = 0; emit(world, { type: 'webCrit', who: f.side, x: t.x, y: t.y }); } },
    whiff(world, f) {
      const c = f.weapon.web;
      const p = clampToBounds(world, f.x + Math.cos(f.aim) * f.weapon.reach * 0.85, f.y + Math.sin(f.aim) * f.weapon.reach * 0.85, 10);
      const webs = mineArc(world, f, 'web');
      if (webs.some((w) => hyp(w.x - p.x, w.y - p.y) < c.r)) return;
      if (webs.length >= c.max) dropArc(world, webs[0]);
      addArc(world, { kind: 'web', owner: f.side, team: f.team, x: p.x, y: p.y, r: c.r, life: c.life, ang: f.aim, danger: c.r * 0.8 });
      emit(world, { type: 'webSpin', who: f.side, x: p.x, y: p.y });
    },
  },
  seed: {
    release(world, f, st) {
      const c = f.weapon.seed, ax = Math.cos(f.aim), ay = Math.sin(f.aim);
      const reach = f.weapon.reach * 0.85 * wallCut(world, f.x, f.y, f.x + ax * f.weapon.reach * 0.85, f.y + ay * f.weapon.reach * 0.85);
      const tx = f.x + ax * reach, ty = f.y + ay * reach;
      let seeds = mineArc(world, f, 'briarseed');
      for (const b of seeds) {
        if (b.t < c.grow) continue;
        closestOnSegment(b.x, b.y, f.x, f.y, tx, ty, seg);
        if (hyp(b.x - seg.x, b.y - seg.y) > 28) continue;
        emit(world, { type: 'briarBurst', who: f.side, x: b.x, y: b.y });
        for (let i = 0; i < c.thorns; i++) {
          const ang = f.aim - c.spread + (i * 2 * c.spread) / (c.thorns - 1);
          addArc(world, { kind: 'thorn', owner: f.side, team: f.team, x: b.x, y: b.y, ang, life: c.flight, dmg: c.dmg, spd: c.speed, hit: [], danger: 10 });
        }
        dropArc(world, b);
      }
      seeds = mineArc(world, f, 'briarseed');
      const p = clampToBounds(world, tx, ty, 10);
      if (seeds.some((b) => hyp(b.x - p.x, b.y - p.y) < 30)) return;
      if (seeds.length >= c.max) dropArc(world, seeds[0]);
      addArc(world, { kind: 'briarseed', owner: f.side, team: f.team, x: p.x, y: p.y, r: 18, life: c.life, x2: c.grow, y2: 0 });
    },
  },
  momentum: {
    dmg(world, f, st, t, d, dmg) { return { dmg: dmg * (1 + f.weapon.momentum.per * f.momN), stun: st.stun }; },
    release(world, f, st) {
      const c = f.weapon.momentum;
      f.momN = world.time - f.momLast > c.keep ? 1 : Math.min(c.max, f.momN + 1);
      f.momLast = world.time;
      if (f.momN >= 3) emit(world, { type: 'momentum', who: f.side, x: f.x, y: f.y, n: f.momN });
      if (st.fling && f.momN >= c.need) {
        const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
        addArc(world, { kind: 'boulder', owner: f.side, team: f.team, x: f.x + ax * 30, y: f.y + ay * 30, ang: f.aim, life: c.life, cd: {}, dmg: c.dmg, spd: c.roll, n: 0, danger: 26 });
        emit(world, { type: 'fling', who: f.side, x: f.x, y: f.y });
        f.momN = 0;
      }
    },
  },
  refract: {
    release(world, f, st) { if (st.ray) prismRay(world, f); },
  },
  frog: {
    release(world, f, st) {
      f.atk.hitDone = true;
      const c = f.weapon.lob, p = lobPoint(world, f, c);
      addArc(world, { kind: 'frog', owner: f.side, team: f.team, x: p.x, y: p.y, x0: f.x, y0: f.y, r: c.r, life: c.flight + p.d / 1800, n: 0, dmg: st.dmg, kb: st.kb, ang: f.aim, danger: c.r });
      emit(world, { type: 'loose', who: f.side, x: f.x, y: f.y, heavy: false });
    },
  },
  tar: {
    release(world, f, st) {
      f.atk.hitDone = true;
      const c = f.weapon.lob, p = lobPoint(world, f, c);
      addArc(world, { kind: 'tar', owner: f.side, team: f.team, x: p.x, y: p.y, x0: f.x, y0: f.y, r: c.r, life: c.flight + p.d / 1600, back: 0, tgt: -1, dmg: st.dmg, kb: st.kb, danger: c.burst });
      emit(world, { type: 'loose', who: f.side, x: f.x, y: f.y, heavy: true });
    },
  },
  ants: {
    release(world, f, st) {
      f.atk.hitDone = true;
      const c = f.weapon.lob, p = lobPoint(world, f, c);
      addArc(world, { kind: 'antlob', owner: f.side, team: f.team, x: p.x, y: p.y, x0: f.x, y0: f.y, r: c.r, life: c.flight + p.d / 1700, dmg: st.dmg, danger: c.r });
      emit(world, { type: 'loose', who: f.side, x: f.x, y: f.y, heavy: false });
    },
  },
};

// The anchor that drags behind a grave-anchor wielder (made on first need).
function weight(world, f) {
  let w = mineArc(world, f, 'weight')[0];
  if (!w) {
    const c = f.weapon.drag;
    w = addArc(world, { kind: 'weight', owner: f.side, team: f.team, x: f.x - Math.cos(f.aim) * c.len, y: f.y - Math.sin(f.aim) * c.len, life: 1e6, back: 0, cd: {}, sp: 0, danger: 22 });
  }
  return w;
}

// The prism ray: a thin ray that bounces off stone and splits at each bounce.
function prismRay(world, f) {
  const c = f.weapon.ray, segs = [], hit = [];
  const trace = (x, y, ang, len, depth) => {
    let px = x, py = y, gone = 0;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    while (gone < len) {
      const nx = px + dx * 8, ny = py + dy * 8;
      let normal = null;
      for (const p of world.pillars || []) {
        const ox = nx - p.x, oy = ny - p.y, od = hyp(ox, oy);
        if (od < p.r) { normal = [ox / (od || 1), oy / (od || 1)]; break; }
      }
      if (!normal) for (const w of world.walls) {
        if (wallCut({ walls: [w] }, px, py, nx, ny) < 1) {
          let ux = -(w.y2 - w.y1) / w.len, uy = (w.x2 - w.x1) / w.len;
          if (ux * dx + uy * dy > 0) { ux = -ux; uy = -uy; }
          normal = [ux, uy]; break;
        }
      }
      if (!normal && outOfBounds(world, nx, ny, -6)) { const d = hyp(nx, ny) || 1; normal = [-nx / d, -ny / d]; }
      if (normal) {
        segs.push([x, y, px, py]);
        if (depth > 0 && len - gone > 20) {
          const dot = dx * normal[0] + dy * normal[1];
          const ra = Math.atan2(dy - 2 * dot * normal[1], dx - 2 * dot * normal[0]);
          trace(px, py, ra - c.split, len - gone, depth - 1);
          trace(px, py, ra + c.split, len - gone, depth - 1);
        }
        return;
      }
      px = nx; py = ny; gone += 8;
      for (const o of enemies(world, f)) {
        if (!alive(o) || hit.includes(o.side) || hyp(o.x - px, o.y - py) > rad(o) + c.width) continue;
        hit.push(o.side);
        weaponHit(world, f, o, c.dmg, dx, dy, 120, 0.15, 'ray');
      }
    }
    segs.push([x, y, px, py]);
  };
  trace(f.x + Math.cos(f.aim) * 24, f.y + Math.sin(f.aim) * 24, f.aim, c.len, c.depth);
  emit(world, { type: 'prismRays', who: f.side, segs: segs.map((s) => s.map((v) => Math.round(v))) });
}

// ---------------------------------------------------------------- spells

export const ABYSS_SPELL = {
  sunbeam(world, f, sp) {
    for (const o of mineArc(world, f, 'sunray')) dropArc(world, o);
    addArc(world, { kind: 'sunray', owner: f.side, team: f.team, x: f.x, y: f.y, x2: f.x, y2: f.y, ang: f.aim, r: sp.width / 2, life: sp.recover + 0.05, tick: 0, seg: true, danger: sp.width / 2 });
    emit(world, { type: 'sunbeam', who: f.side, x: f.x, y: f.y });
  },
  rootburst(world, f, sp) {
    addArc(world, { kind: 'burrow', owner: f.side, team: f.team, x: f.x + Math.cos(f.aim) * 30, y: f.y + Math.sin(f.aim) * 30, ang: f.aim, life: sp.life, spd: sp.speed, r: sp.r, danger: sp.r });
    emit(world, { type: 'burrowStart', who: f.side, x: f.x, y: f.y });
  },
  bastion(world, f, sp) {
    for (let k = 0; k < 4; k++) {
      const g = f.aim + k * Math.PI / 2, nx = Math.cos(g), ny = Math.sin(g);
      const cx = f.x + nx * sp.half, cy = f.y + ny * sp.half, px = -ny * sp.len / 2, py = nx * sp.len / 2;
      const wall = { owner: f.side, fort: true, nx, ny, x1: cx - px, y1: cy - py, x2: cx + px, y2: cy + py, len: sp.len, thick: sp.thick, t: 0, life: sp.life, id: 3e7 + world.tick * 8 + f.side * 4 + k };
      world.walls.push(wall);
      emit(world, { type: 'wallRise', who: f.side, x: cx, y: cy, id: wall.id });
      for (const o of enemies(world, f)) {
        if (!alive(o)) continue;
        closestOnSegment(o.x, o.y, wall.x1, wall.y1, wall.x2, wall.y2, seg);
        if (hyp(o.x - seg.x, o.y - seg.y) < sp.thick / 2 + rad(o)) sendTo(o, o.x + nx * 60, o.y + ny * 60);
      }
    }
  },
  comet(world, f, sp) {
    for (const o of mineArc(world, f, 'comet')) dropArc(world, o);
    addArc(world, { kind: 'comet', owner: f.side, team: f.team, x: f.x + Math.cos(f.aim) * sp.orbit, y: f.y + Math.sin(f.aim) * sp.orbit, ang: f.aim, oa: f.aim, back: 0, life: sp.circle, cd: {}, spd: sp.speed, danger: 18 });
    emit(world, { type: 'cometCall', who: f.side, x: f.x, y: f.y });
  },
  swarm(world, f, sp) {
    for (const o of mineArc(world, f, 'moths')) dropArc(world, o);
    addArc(world, { kind: 'moths', owner: f.side, team: f.team, x: f.x + Math.cos(f.aim) * 80, y: f.y + Math.sin(f.aim) * 80, r: sp.r, life: sp.life, tick: 0, danger: sp.r });
    emit(world, { type: 'swarmOut', who: f.side, x: f.x, y: f.y });
  },
  chainsnare(world, f, sp) {
    const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
    const cx = f.x + ax * sp.ahead, cy = f.y + ay * sp.ahead;
    const a = clampToBounds(world, cx - ay * sp.len / 2, cy + ax * sp.len / 2, 10), b = clampToBounds(world, cx + ay * sp.len / 2, cy - ax * sp.len / 2, 10);
    for (const o of mineArc(world, f, 'snare')) dropArc(world, o);
    addArc(world, { kind: 'snare', owner: f.side, team: f.team, x: a.x, y: a.y, x2: b.x, y2: b.y, life: sp.life, seg: true, danger: 16 });
    emit(world, { type: 'snareLay', who: f.side, x: cx, y: cy });
  },
  sanctuary(world, f, sp) {
    for (const o of mineArc(world, f, 'sanct')) dropArc(world, o);
    addArc(world, { kind: 'sanct', owner: f.side, team: f.team, x: f.x, y: f.y, r: sp.r, life: sp.life });
    emit(world, { type: 'sanctRise', who: f.side, x: f.x, y: f.y, r: sp.r });
  },
  glacier(world, f, sp) {
    const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
    const x1 = f.x + ax * 20, y1 = f.y + ay * 20, x2 = x1 + ax * sp.len, y2 = y1 + ay * sp.len;
    for (const o of mineArc(world, f, 'ice')) dropArc(world, o);
    addArc(world, { kind: 'ice', owner: f.side, team: f.team, x: x1, y: y1, x2, y2, ang: f.aim, r: sp.width / 2, life: sp.life, seg: true });
    emit(world, { type: 'glacier', who: f.side, x: x1, y: y1, x2, y2 });
    for (const o of enemies(world, f)) {
      if (!alive(o)) continue;
      closestOnSegment(o.x, o.y, x1, y1, x2, y2, seg);
      if (hyp(o.x - seg.x, o.y - seg.y) <= sp.width / 2 + rad(o)) spellHit(world, f, o, sp.dmg, ax, ay, sp.shove, 0.1, 'iceburst');
    }
  },
  shadowswap(world, f, sp) {
    for (const o of mineArc(world, f, 'shade')) dropArc(world, o);
    addArc(world, { kind: 'shade', owner: f.side, team: f.team, x: f.x, y: f.y, ang: f.aim, r: sp.r, life: sp.life, spd: sp.speed, danger: sp.r });
    emit(world, { type: 'shadeOut', who: f.side, x: f.x, y: f.y });
  },
  idol(world, f, sp) {
    for (const o of mineArc(world, f, 'idol')) { emit(world, { type: 'idolFall', who: f.side, x: o.x, y: o.y }); dropArc(world, o); }
    const p = clampToBounds(world, f.x + Math.cos(f.aim) * sp.ahead, f.y + Math.sin(f.aim) * sp.ahead, 20);
    addArc(world, { kind: 'idol', owner: f.side, team: f.team, x: p.x, y: p.y, r: 20, life: sp.life, cd: 0, ang: f.aim });
    emit(world, { type: 'idolRise', who: f.side, x: p.x, y: p.y });
  },
  silence(world, f, sp) {
    for (const o of mineArc(world, f, 'deadair')) dropArc(world, o);
    addArc(world, { kind: 'deadair', owner: f.side, team: f.team, x: f.x, y: f.y, r: sp.r, life: sp.life });
    emit(world, { type: 'deadAir', who: f.side, x: f.x, y: f.y, r: sp.r });
  },
  blackhole(world, f, sp) {
    const p = clampToBounds(world, f.x + Math.cos(f.aim) * sp.ahead, f.y + Math.sin(f.aim) * sp.ahead, 20);
    for (const o of mineArc(world, f, 'eater')) dropArc(world, o);
    addArc(world, { kind: 'eater', owner: f.side, team: f.team, x: p.x, y: p.y, r: sp.r, life: sp.life, n: 0, danger: sp.r * 0.6 });
    emit(world, { type: 'holeOpen', who: f.side, x: p.x, y: p.y, r: sp.r });
  },
  timeloop(world, f, sp) {
    for (const o of mineArc(world, f, 'loop')) dropArc(world, o);
    addArc(world, { kind: 'loop', owner: f.side, team: f.team, x: f.x, y: f.y, ang: f.aim, life: sp.rec * 2, rec: [], back: 0, last: -1 });
    emit(world, { type: 'loopStart', who: f.side, x: f.x, y: f.y });
  },
  starburst(world, f, sp) {
    const p = clampToBounds(world, f.x + Math.cos(f.aim) * sp.ahead, f.y + Math.sin(f.aim) * sp.ahead, 30);
    for (const o of mineArc(world, f, 'stars')) dropArc(world, o);
    addArc(world, { kind: 'stars', owner: f.side, team: f.team, x: p.x, y: p.y, r: sp.r, ang: f.aim, life: sp.life, n: 0, back: 0, cd: {}, danger: sp.r });
  },
  bloodtie(world, f, sp) {
    const t = aimedFoe(world, f, sp.half, sp.range);
    if (!t) { emit(world, { type: 'leechMiss', who: f.side, x: f.x + Math.cos(f.aim) * sp.range, y: f.y + Math.sin(f.aim) * sp.range, x2: f.x, y2: f.y }); return; }
    for (const o of mineArc(world, f, 'tie')) dropArc(world, o);
    addArc(world, { kind: 'tie', owner: f.side, team: f.team, tgt: t.side, x: t.x, y: t.y, x2: f.x, y2: f.y, life: sp.life, tick: 0 });
    emit(world, { type: 'tie', who: f.side, x: t.x, y: t.y });
    emit(world, { type: 'spellHit', who: f.side, dmg: 0 });
  },
  bramble(world, f, sp) {
    f.trailT = sp.trail; f.trailX = f.x; f.trailY = f.y;
    emit(world, { type: 'brambleStart', who: f.side, x: f.x, y: f.y });
  },
  oath(world, f, sp) {
    const t = aimedFoe(world, f, 0.7, 420) || nearestFoe(world, f, f.x, f.y, 600);
    if (!t) return;
    f.oathTo = t.side; f.oathT = sp.life; f.oathN = 0;
    for (const o of mineArc(world, f, 'oathmark')) dropArc(world, o);
    addArc(world, { kind: 'oathmark', owner: f.side, team: f.team, tgt: t.side, x: t.x, y: t.y, life: sp.life + 0.1, n: 0 });
    emit(world, { type: 'oathSworn', who: f.side, x: t.x, y: t.y });
  },
  phase(world, f, sp) {
    f.phaseT = sp.dur; f.phaseX = f.x; f.phaseY = f.y; f.phaseHit = [];
    emit(world, { type: 'phaseIn', who: f.side, x: f.x, y: f.y });
  },
  starfall(world, f, sp) {
    const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
    for (let i = 0; i < sp.count; i++) {
      const p = clampToBounds(world, f.x + ax * (sp.start + sp.gap * i), f.y + ay * (sp.start + sp.gap * i), 10);
      addArc(world, { kind: 'fallstar', owner: f.side, team: f.team, x: p.x, y: p.y, r: sp.r, life: sp.lead + i * sp.every, x2: sp.lead, y2: 0, dmg: sp.dmg, danger: sp.r });
    }
    emit(world, { type: 'starfall', who: f.side, x: f.x, y: f.y });
  },
  tempest(world, f, sp) {
    for (const o of mineArc(world, f, 'twister')) dropArc(world, o);
    addArc(world, { kind: 'twister', owner: f.side, team: f.team, x: f.x + Math.cos(f.aim) * 60, y: f.y + Math.sin(f.aim) * 60, ang: f.aim, r: sp.r, life: sp.life, spd: sp.speed, danger: sp.r });
    emit(world, { type: 'twisterOut', who: f.side, x: f.x, y: f.y });
  },
};

// Would casting right now plausibly do something? (For the "only on target" rule.)
export function abyssCastWouldLand(world, f, o, kind, sp) {
  const dx = o.x - f.x, dy = o.y - f.y, d = hyp(dx, dy) || 1;
  const off = Math.abs(angleDiff(Math.atan2(dy, dx), f.aim));
  switch (kind) {
    case 'sunbeam': return d < sp.length && off < 0.35;
    case 'rootburst': return d < sp.speed * sp.life * 0.8;
    case 'bastion': return d < 200;
    case 'comet': return d < 360 && off < 0.6;
    case 'swarm': return d < 320 && off < 0.6;
    case 'chainsnare': return d > 60 && d < sp.ahead + 160 && off < 0.6;
    case 'sanctuary': return f.hp < f.maxHp * 0.85 || d < 160;
    case 'glacier': return d < sp.len && off < 0.3;
    case 'shadowswap': return d < 500;
    case 'idol': return d < sp.sight;
    case 'silence': return d < sp.r;
    case 'blackhole': return world.arcana.some((a) => a.team !== f.team && ABYSS_SHOTS.has(a.kind)) || d < sp.ahead + sp.r;
    case 'timeloop': return d < 200;
    case 'starburst': { const x = f.x + Math.cos(f.aim) * sp.ahead, y = f.y + Math.sin(f.aim) * sp.ahead; return hyp(o.x - x, o.y - y) < sp.r; }
    case 'bloodtie': return d < sp.range && off < sp.half && f.hp / f.maxHp < o.hp / o.maxHp;
    case 'bramble': return d < 260;
    case 'oath': return d < 220 && f.oathT <= 0;
    case 'phase': return d < 300;
    case 'starfall': return d < sp.start + sp.gap * sp.count && off < 0.25;
    case 'tempest': return d < 380 && off < 0.5;
    default: return null;
  }
}

// ---------------------------------------------------------------- arcana

// Each returns whether the thing is done this step.
export const ABYSS_ARC = {
  saw(world, a, src, done) {
    if (src.st !== 'attack' || src.st === 'dead') return true;
    const c = src.weapon.saw, ax = Math.cos(src.aim), ay = Math.sin(src.aim), reach = src.weapon.reach;
    a.ang = src.aim; a.x = src.x + ax * 34; a.y = src.y + ay * 34;
    a.tick -= DT;
    if (a.tick > 0) return done;
    a.tick = c.every;
    if (wallCut(world, src.x, src.y, src.x + ax * reach, src.y + ay * reach) < 1) {
      emit(world, { type: 'sawJam', who: a.owner, x: src.x + ax * reach * 0.8, y: src.y + ay * reach * 0.8 });
      src.kx -= ax * 260; src.ky -= ay * 260; src.sawRev = 0;
      return true;
    }
    let any = false;
    for (const o of enemies(world, src)) {
      if (!alive(o)) continue;
      const dx = o.x - src.x, dy = o.y - src.y, d = hyp(dx, dy) || 1;
      if (d > reach + rad(o) || Math.abs(angleDiff(Math.atan2(dy, dx), src.aim)) > c.cone + rad(o) / d) continue;
      any = true;
      weaponHit(world, src, o, c.base + c.per * a.n, ax, ay, 40, 0.06, 'saw');
      emit(world, { type: 'sawBite', who: a.owner, x: o.x, y: o.y, n: a.n });
    }
    a.n = any ? Math.min(c.max, a.n + 1) : Math.max(0, a.n - 2);
    src.sawRev = a.n;
    return done;
  },
  hook(world, a, src, done) {
    const [nx, ny] = step(world, a, a.spd);
    if (blocked(world, a, nx, ny)) { zip(world, src, a.x, a.y, null); return true; }
    a.x = nx; a.y = ny;
    const t = struck(world, src, a.x, a.y, 10);
    if (t) {
      weaponHit(world, src, t, a.dmg, Math.cos(a.ang), Math.sin(a.ang), 0, 0.2, 'hook');
      zip(world, src, t.x, t.y, t);
      return true;
    }
    if (done) emit(world, { type: 'arrowStop', who: a.owner, x: a.x, y: a.y });
    return done;
  },
  zip(world, a, src, done) {
    if (src.st === 'dead') return true;
    a.x2 = src.x; a.y2 = src.y;
    if (a.tgt >= 0) {
      const t = world.fighters[a.tgt];
      if (!alive(t)) return true;
      a.x = t.x; a.y = t.y;
      if (hyp(t.x - src.x, t.y - src.y) < rad(t) + rad(src) + 22) {
        const c = src.weapon.hook || WEAPONS.gaff.hook, d = hyp(t.x - src.x, t.y - src.y) || 1;
        weaponHit(world, src, t, c.kick, (t.x - src.x) / d, (t.y - src.y) / d, c.kickKb, 0.3, 'kick');
        emit(world, { type: 'gaffKick', who: a.owner, x: t.x, y: t.y });
        return true;
      }
    }
    return done;
  },
  starlob(world, a, src, done) {
    if (!done) return false;
    const c = weaponOf(src, 'starsling').lob;
    emit(world, { type: 'starLand', who: a.owner, x: a.x, y: a.y, r: a.r });
    burst(world, src, a.x, a.y, a.r, (o, nx, ny) => weaponHit(world, src, o, a.dmg, nx, ny, a.kb, a.stun, 'star'));
    for (let k = 0; k < 4; k++) addArc(world, { kind: 'starshard', owner: a.owner, team: a.team, x: a.x, y: a.y, ang: a.ang + k * Math.PI / 2, life: c.shard.life, dmg: c.shard.dmg, spd: c.shard.speed, hit: [], danger: 10 });
    return true;
  },
  starshard(world, a, src, done) { return glide(world, a, src, done, 12, 'shard', 120, 0.12); },
  thorn(world, a, src, done) { return glide(world, a, src, done, 10, 'thornshot', 100, 0.12); },
  voidshard(world, a, src, done) { return glide(world, a, src, done, 11, 'shardspit', 120, 0.12, true); },
  drumwave(world, a, src, done) {
    const c = weaponOf(src, 'wardrum').drum, R = a.x2;
    a.r = 20 + (R - 20) * Math.min(1, a.t / a.life);
    for (const o of enemies(world, src)) {
      if (!alive(o) || a.hit.includes(o.side)) continue;
      const dx = o.x - a.x, dy = o.y - a.y, d = hyp(dx, dy);
      if (Math.abs(d - a.r) > rad(o) + 14 || d > R + rad(o)) continue;
      a.hit.push(o.side);
      weaponHit(world, src, o, c.dmg + c.dmgPer * (a.n - 1), d > 1 ? dx / d : 1, d > 1 ? dy / d : 0, 240 + 60 * a.n, 0.2, 'drum');
    }
    return done;
  },
  trident(world, a, src, done) {
    const c = weaponOf(src, 'trident').rod;
    if (src.st === 'dead') return true;
    if (!a.back) {
      const [nx, ny] = step(world, a, a.spd);
      const t = struck(world, src, nx, ny, 12);
      if (t) weaponHit(world, src, t, a.dmg, Math.cos(a.ang), Math.sin(a.ang), 160, 0.2, 'rod');
      if (t || done || blocked(world, a, nx, ny)) {
        if (!blocked(world, a, nx, ny)) { a.x = nx; a.y = ny; }
        a.back = 1; a.t = 0; a.life = c.life; a.tick = 0.35; a.danger = 60;
        emit(world, { type: 'rodPlant', who: a.owner, x: a.x, y: a.y });
        return false;
      }
      a.x = nx; a.y = ny;
      return false;
    }
    if (a.t > 0.4 && hyp(src.x - a.x, src.y - a.y) < rad(src) + 18) { emit(world, { type: 'catch', who: a.owner, x: src.x, y: src.y }); return true; }
    a.tick -= DT;
    if (a.tick <= 0) {
      const o = nearestFoe(world, src, a.x, a.y, c.zapR);
      if (o && wallCut(world, a.x, a.y, o.x, o.y) >= 1) {
        weaponHit(world, src, o, c.zap, 0, 0, 40, 0.1, 'rodZap');
        emit(world, { type: 'zap', who: a.owner, x: a.x, y: a.y, x2: o.x, y2: o.y, rod: true });
        a.tick = c.every;
      } else a.tick = 0.15;
    }
    return done;
  },
  sting(world, a, src, done) {
    if (!done) return false;
    const c = weaponOf(src, 'scorpion').sting;
    emit(world, { type: 'stingLand', who: a.owner, x: a.x, y: a.y, r: a.r });
    burst(world, src, a.x, a.y, a.r, (o, nx, ny) => {
      if (weaponHit(world, src, o, a.dmg, nx, ny, 60, 0.15, 'sting')) {
        if (o.toxT <= 0) o.toxDmg = 0;
        o.toxT = c.fuse; o.toxBy = a.owner;
        emit(world, { type: 'toxin', who: a.owner, x: o.x, y: o.y });
      }
    });
    return true;
  },
  sunglaive(world, a, src, done) {
    const c = weaponOf(src, 'sunglaive').sun;
    if (src.st === 'dead') return true;
    if (!a.back) {
      const dx = a.cx - a.x, dy = a.cy - a.y, d = hyp(dx, dy);
      const k = Math.min(d, a.spd * DT);
      const nx = a.x + dx / (d || 1) * k, ny = a.y + dy / (d || 1) * k;
      a.ang = Math.atan2(dy, dx);
      if (d <= a.spd * DT || wallCut(world, a.x, a.y, nx, ny) < 1) {
        if (d > a.spd * DT) { a.cx = a.x; a.cy = a.y; a.x2 = a.x; a.y2 = a.y; }
        a.back = 1; a.t = 0; a.life = c.park; a.oa = a.ang;
        emit(world, { type: 'sunPark', who: a.owner, x: a.cx, y: a.cy });
        return false;
      }
      a.x = nx; a.y = ny;
      const t = struck(world, src, a.x, a.y, 16, a.hit);
      if (t) { a.hit.push(t.side); weaponHit(world, src, t, a.dmg, Math.cos(a.ang), Math.sin(a.ang), 80, 0.12, 'sunCut'); }
      return false;
    }
    a.oa += c.spin * DT;
    a.x = a.cx + Math.cos(a.oa) * c.orbit; a.y = a.cy + Math.sin(a.oa) * c.orbit;
    a.ang = a.oa + Math.PI / 2;
    for (const k in a.cd) a.cd[k] -= DT;
    for (const o of enemies(world, src)) {
      if (!alive(o) || (a.cd[o.side] || 0) > 0 || hyp(o.x - a.x, o.y - a.y) > rad(o) + 18) continue;
      a.cd[o.side] = c.every;
      weaponHit(world, src, o, c.cut, Math.cos(a.ang), Math.sin(a.ang), 90, 0.1, 'sunCut');
    }
    if (done) emit(world, { type: 'sunFade', who: a.owner, x: a.cx, y: a.cy });
    return done;
  },
  slab(world, a, src, done) {
    const c = weaponOf(src, 'tombdoor').door, ax = Math.cos(a.ang), ay = Math.sin(a.ang);
    const nx = a.x + ax * a.spd * DT, ny = a.y + ay * a.spd * DT;
    const px = -ay, py = ax;
    const stop = blocked(world, a, nx, ny);
    const carried = [];
    for (const o of enemies(world, src)) {
      if (!alive(o)) continue;
      const rx = o.x - a.x, ry = o.y - a.y, along = rx * ax + ry * ay, lat = rx * px + ry * py;
      if (Math.abs(lat) > a.r + rad(o) * 0.5 || along < -rad(o) || along > rad(o) + 14) continue;
      carried.push(o);
      if (!a.hit.includes(o.side)) { a.hit.push(o.side); weaponHit(world, src, o, c.hit, ax, ay, 0, 0.3, 'door'); }
      // Ride along on the face of the door.
      o.x = nx + ax * (rad(o) + 10) + px * lat; o.y = ny + ay * (rad(o) + 10) + py * lat;
      o.kx = o.ky = 0;
      if (outOfBounds(world, o.x + ax * 16, o.y + ay * 16) || wallCut(world, o.x, o.y, o.x + ax * (rad(o) + 6), o.y + ay * (rad(o) + 6)) < 1) {
        emit(world, { type: 'doorCrash', who: a.owner, x: o.x, y: o.y });
        weaponHit(world, src, o, c.crush, ax, ay, 0, 0.6, 'crush');
        return true;
      }
    }
    if (stop) {
      emit(world, { type: 'doorCrash', who: a.owner, x: a.x, y: a.y });
      for (const o of carried) weaponHit(world, src, o, c.crush, ax, ay, 0, 0.6, 'crush');
      return true;
    }
    a.x = nx; a.y = ny;
    if (done) for (const o of carried) { o.kx = ax * 300; o.ky = ay * 300; }
    return done;
  },
  moonlink(world, a, src, done) {
    const t = world.fighters[a.tgt];
    if (src.st === 'dead' || !alive(t) || src.moonT <= 0 || src.moonTo !== a.tgt) return true;
    a.x = t.x; a.y = t.y; a.x2 = src.x; a.y2 = src.y; a.r = src.moonLen;
    return done;
  },
  leap(world, a, src, done) {
    if (src.st === 'dead') { src.air = false; return true; }
    const k = Math.min(1, a.t / a.life), e = k * k * (3 - 2 * k);
    src.x = a.x0 + (a.x - a.x0) * e; src.y = a.y0 + (a.y - a.y0) * e;
    src.vx = src.vy = src.kx = src.ky = 0;
    if (!done) return false;
    src.air = false;
    const c = weaponOf(src, 'nightmaul').leap;
    emit(world, { type: 'leapLand', who: a.owner, x: a.x, y: a.y, r: a.r });
    burst(world, src, a.x, a.y, a.r, (o, nx, ny, d) => weaponHit(world, src, o, c.dmg * (1 - 0.35 * Math.min(1, d / a.r)), nx, ny, 360, 0.45, 'leap'));
    return true;
  },
  bonearrow(world, a, src, done) {
    const [nx, ny] = step(world, a, a.spd);
    if (blocked(world, a, nx, ny)) { emit(world, { type: 'arrowStop', who: a.owner, x: a.x, y: a.y }); return true; }
    a.x = nx; a.y = ny;
    const t = struck(world, src, a.x, a.y, 9, a.hit);
    if (t) {
      a.hit.push(t.side);
      weaponHit(world, src, t, a.dmg, Math.cos(a.ang), Math.sin(a.ang), a.n ? 260 : 120, a.n ? 0.2 : 0.12, 'bonearrow');
      emit(world, { type: 'arrowHit', who: a.owner, x: a.x, y: a.y, far: !!a.n });
      if (a.pin && !t.cloak.oak && !boss(t)) { t.rootT = Math.max(t.rootT, weaponOf(src, 'bonebow').draw.pin); emit(world, { type: 'pinned', who: a.owner, x: t.x, y: t.y }); }
      if (!a.n) return true;
    }
    return done;
  },
  twinblade(world, a, src, done) {
    const c = weaponOf(src, 'twinmoon').twin;
    const u = a.t / c.time, D = hyp(a.ex - a.sx, a.ey - a.sy) || 1;
    const ux = (a.ex - a.sx) / D, uy = (a.ey - a.sy) / D, sgn = a.n === 1 ? 1 : -1;
    const off = u < 1 ? Math.sin(Math.PI * u) * D * c.bow * sgn : 0;
    const nx = a.sx + ux * D * u - uy * off, ny = a.sy + uy * D * u + ux * off;
    if (wallCut(world, a.x, a.y, nx, ny) < 1 || outOfBounds(world, nx, ny)) return true;
    a.ang = Math.atan2(ny - a.y, nx - a.x); a.x = nx; a.y = ny;
    const t = struck(world, src, a.x, a.y, 16, a.hit);
    if (t) {
      a.hit.push(t.side);
      weaponHit(world, src, t, a.dmg, Math.cos(a.ang), Math.sin(a.ang), 140, 0.14, 'twin');
      if (t.twinT > 0 && t.twinBy === a.owner && t.twinSign !== a.n) {
        t.twinT = 0;
        emit(world, { type: 'eclipse', who: a.owner, x: t.x, y: t.y });
        weaponHit(world, src, t, c.eclipse, 0, 0, 200, 0.4, 'eclipse');
      } else { t.twinT = c.window; t.twinBy = a.owner; t.twinSign = a.n; }
    }
    return done;
  },
  weight(world, a, src, done) {
    const c = weaponOf(src, 'graveanchor').drag;
    if (src.st === 'dead') return false;
    const ox = a.x, oy = a.y;
    if (a.back) {
      a.ht += DT;
      const g = a.hA0 + a.hdir * TAU * Math.min(1, a.ht / a.hdur);
      a.x = src.x + Math.cos(g) * c.heaveR; a.y = src.y + Math.sin(g) * c.heaveR;
      for (const o of enemies(world, src)) {
        if (!alive(o) || a.hit.includes(o.side) || hyp(o.x - a.x, o.y - a.y) > rad(o) + 24) continue;
        a.hit.push(o.side);
        const dx = o.x - src.x, dy = o.y - src.y, d = hyp(dx, dy) || 1;
        weaponHit(world, src, o, a.hdmg, dx / d, dy / d, a.hkb, a.hstun, 'heave');
      }
      if (a.ht >= a.hdur) a.back = 0;
    } else {
      // Dragged on the chain: it follows only when the chain goes taut.
      const dx = a.x - src.x, dy = a.y - src.y, d = hyp(dx, dy);
      if (d > c.len) { a.x = src.x + dx / d * c.len; a.y = src.y + dy / d * c.len; }
      const p = clampToBounds(world, a.x, a.y, 8);
      a.x = p.x; a.y = p.y;
    }
    const sp = hyp(a.x - ox, a.y - oy) / DT;
    a.sp = a.sp * 0.7 + sp * 0.3;
    a.ang = Math.atan2(a.y - oy, a.x - ox);
    for (const k in a.cd) a.cd[k] -= DT;
    if (!a.back && a.sp > c.minSpeed) {
      for (const o of enemies(world, src)) {
        if (!alive(o) || (a.cd[o.side] || 0) > 0 || hyp(o.x - a.x, o.y - a.y) > rad(o) + 16) continue;
        a.cd[o.side] = c.every;
        weaponHit(world, src, o, Math.min(c.cap, c.base + c.per * a.sp), Math.cos(a.ang), Math.sin(a.ang), 120, 0.12, 'anchorDrag');
        emit(world, { type: 'scrape', who: a.owner, x: a.x, y: a.y });
      }
    }
    return false;
  },
  web(world, a, src, done) {
    const c = weaponOf(src, 'widow').web;
    for (const o of enemies(world, src)) {
      if (!alive(o) || hyp(o.x - a.x, o.y - a.y) > a.r + rad(o) * 0.4) continue;
      if (!o.cloak.oak && !boss(o)) o.rootT = Math.max(o.rootT, c.root);
      o.webT = c.stuck;
      emit(world, { type: 'webbed', who: a.owner, x: o.x, y: o.y });
      return true;
    }
    return done;
  },
  briarseed(world, a, src, done) { return done; },
  boulder(world, a, src, done) {
    const c = weaponOf(src, 'morningstar').momentum;
    const spd = a.spd * (1 - 0.4 * a.t / a.life);
    const [nx, ny] = step(world, a, spd);
    if (reflect(world, a, nx, ny)) { a.n += 1; emit(world, { type: 'bounce', who: a.owner, x: a.x, y: a.y, n: a.n }); }
    else { a.x = nx; a.y = ny; }
    for (const k in a.cd) a.cd[k] -= DT;
    for (const o of enemies(world, src)) {
      if (!alive(o) || (a.cd[o.side] || 0) > 0 || hyp(o.x - a.x, o.y - a.y) > rad(o) + 16) continue;
      a.cd[o.side] = c.every;
      weaponHit(world, src, o, c.dmg, Math.cos(a.ang), Math.sin(a.ang), 300, 0.25, 'boulder');
    }
    return done;
  },
  frog(world, a, src, done) {
    if (!done) return false;
    const c = weaponOf(src, 'frogjar').lob, hit = [];
    emit(world, { type: 'frogLand', who: a.owner, x: a.x, y: a.y, r: a.r, n: a.n });
    burst(world, src, a.x, a.y, a.r, (o, nx, ny) => { hit.push(o); weaponHit(world, src, o, a.dmg, nx, ny, a.kb, 0.14, 'frog'); });
    const z = nearestFoe(world, src, a.x, a.y, c.zapR);
    if (z && !hit.includes(z)) { weaponHit(world, src, z, c.zap, 0, 0, 40, 0.08, 'zap'); emit(world, { type: 'zap', who: a.owner, x: a.x, y: a.y, x2: z.x, y2: z.y }); }
    if (a.n >= c.hops || src.st === 'dead') return true;
    // Hop on toward the nearest foe (or onward the way it was going).
    const o = nearestFoe(world, src, a.x, a.y, 320);
    let ang = Math.atan2(a.y - a.y0, a.x - a.x0), dist = c.hop;
    if (o) { ang = Math.atan2(o.y - a.y, o.x - a.x); dist = Math.min(c.hop, hyp(o.x - a.x, o.y - a.y)); }
    const p = clampToBounds(world, a.x + Math.cos(ang) * dist, a.y + Math.sin(ang) * dist, 10);
    a.x0 = a.x; a.y0 = a.y; a.x = p.x; a.y = p.y; a.ang = ang;
    a.n += 1; a.t = 0; a.life = c.hopFlight; a.dmg *= 0.8;
    return false;
  },
  tar(world, a, src, done) {
    const c = weaponOf(src, 'tarpot').lob;
    if (a.back === 2) {
      const t = world.fighters[a.tgt];
      if (alive(t)) { a.x = t.x; a.y = t.y; } else a.back = 1;
    }
    if (!done) return false;
    if (!a.back) {
      const t = struck(world, src, a.x, a.y, a.r);
      if (t) { a.back = 2; a.tgt = t.side; emit(world, { type: 'tarStick', who: a.owner, x: t.x, y: t.y }); }
      else { a.back = 1; emit(world, { type: 'tarLand', who: a.owner, x: a.x, y: a.y }); }
      a.t = 0; a.life = c.fuse;
      return false;
    }
    emit(world, { type: 'tarBurst', who: a.owner, x: a.x, y: a.y, r: c.burst });
    burst(world, src, a.x, a.y, c.burst, (o, nx, ny) => weaponHit(world, src, o, a.dmg + (o.side === a.tgt && a.back === 2 ? c.extra : 0), nx, ny, a.kb, 0.2, 'tar'));
    addArc(world, { kind: 'tarpool', owner: a.owner, team: a.team, x: a.x, y: a.y, r: c.pool, life: c.poolLife, danger: c.pool * 0.7 });
    return true;
  },
  tarpool(world, a, src, done) {
    const c = weaponOf(src, 'tarpot').lob;
    for (const o of enemies(world, src)) if (alive(o) && hyp(o.x - a.x, o.y - a.y) < a.r + rad(o) * 0.4) slow(o, c.slow, 0.2);
    return done;
  },
  antlob(world, a, src, done) {
    if (!done) return false;
    const c = weaponOf(src, 'antnest').lob;
    emit(world, { type: 'nestLand', who: a.owner, x: a.x, y: a.y, r: a.r });
    burst(world, src, a.x, a.y, a.r, (o, nx, ny) => weaponHit(world, src, o, a.dmg, nx, ny, 60, 0.08, 'ant'));
    const nests = mineArc(world, src, 'antnest');
    if (nests.length >= c.nests) dropArc(world, nests[0]);
    addArc(world, { kind: 'antnest', owner: a.owner, team: a.team, x: a.x, y: a.y, r: 22, life: c.nest, tick: 0.15, n: 0 });
    return true;
  },
  antnest(world, a, src, done) {
    const c = weaponOf(src, 'antnest').lob;
    a.tick -= DT;
    if (a.tick <= 0 && a.n < c.ants && src.st !== 'dead') {
      a.tick = c.every; a.n += 1;
      const o = nearestFoe(world, src, a.x, a.y, c.sight);
      const ang = o ? Math.atan2(o.y - a.y, o.x - a.x) : world.rng.next() * TAU;
      addArc(world, { kind: 'ant', owner: a.owner, team: a.team, x: a.x + Math.cos(ang) * 14, y: a.y + Math.sin(ang) * 14, ang, life: c.life, spd: c.speed, danger: 10 });
    }
    return done;
  },
  ant(world, a, src, done) {
    const c = weaponOf(src, 'antnest').lob;
    const o = nearestFoe(world, src, a.x, a.y, c.sight);
    if (o) a.ang = wrapAngle(a.ang + clamp(angleDiff(Math.atan2(o.y - a.y, o.x - a.x), a.ang), -6 * DT, 6 * DT));
    const wig = Math.sin(a.t * 22 + a.id) * 0.5;
    const nx = a.x + Math.cos(a.ang + wig) * a.spd * DT, ny = a.y + Math.sin(a.ang + wig) * a.spd * DT;
    if (blocked(world, a, nx, ny)) a.ang += Math.PI / 2;
    else { a.x = nx; a.y = ny; }
    const t = struck(world, src, a.x, a.y, 6);
    if (t) {
      weaponHit(world, src, t, c.bite, Math.cos(a.ang), Math.sin(a.ang), 30, 0.05, 'ant');
      slow(t, 0.85, 0.5);
      emit(world, { type: 'antBite', who: a.owner, x: a.x, y: a.y });
      return true;
    }
    return done;
  },

  // ---- spells
  sunray(world, a, src, done) {
    const sp = spellOf(src, 'sunbeam');
    if (src.st !== 'cast' || src.st === 'dead') return true;
    a.ang = wrapAngle(a.ang + clamp(angleDiff(src.aim, a.ang), -sp.turn * DT, sp.turn * DT));
    const ax = Math.cos(a.ang), ay = Math.sin(a.ang);
    const x1 = src.x + ax * 22, y1 = src.y + ay * 22;
    const cut = wallCut(world, x1, y1, x1 + ax * sp.length, y1 + ay * sp.length);
    a.x = x1; a.y = y1; a.x2 = x1 + ax * sp.length * cut; a.y2 = y1 + ay * sp.length * cut;
    a.tick -= DT;
    if (a.tick <= 0) {
      a.tick = sp.every;
      for (const o of enemies(world, src)) {
        if (!alive(o)) continue;
        closestOnSegment(o.x, o.y, a.x, a.y, a.x2, a.y2, seg);
        if (hyp(o.x - seg.x, o.y - seg.y) > sp.width / 2 + rad(o)) continue;
        spellHit(world, src, o, sp.dmg, ax, ay, 30, 0, 'sunray');
        slow(o, 0.8, 0.2);
      }
    }
    return done;
  },
  burrow(world, a, src, done) {
    const sp = spellOf(src, 'rootburst');
    const o = nearestFoe(world, src, a.x, a.y, 900);
    if (o) a.ang = wrapAngle(a.ang + clamp(angleDiff(Math.atan2(o.y - a.y, o.x - a.x), a.ang), -sp.turn * DT, sp.turn * DT));
    const nx = a.x + Math.cos(a.ang) * a.spd * DT, ny = a.y + Math.sin(a.ang) * a.spd * DT;
    if (outOfBounds(world, nx, ny)) { emit(world, { type: 'burrowFizzle', who: a.owner, x: a.x, y: a.y }); return true; }
    a.x = nx; a.y = ny;
    if (o && hyp(o.x - a.x, o.y - a.y) < sp.r) {
      emit(world, { type: 'uplift', who: a.owner, x: o.x, y: o.y });
      burst(world, src, a.x, a.y, sp.r + 14, (t, nx2, ny2) => spellHit(world, src, t, sp.dmg, nx2, ny2, 80, sp.stun, 'uplift'));
      return true;
    }
    if (done) emit(world, { type: 'burrowFizzle', who: a.owner, x: a.x, y: a.y });
    return done;
  },
  comet(world, a, src, done) {
    const sp = spellOf(src, 'comet');
    if (src.st === 'dead') return true;
    if (!a.back) {
      a.oa += sp.spin * DT;
      a.x = src.x + Math.cos(a.oa) * sp.orbit; a.y = src.y + Math.sin(a.oa) * sp.orbit;
      a.ang = a.oa + Math.PI / 2;
      for (const k in a.cd) a.cd[k] -= DT;
      for (const o of enemies(world, src)) {
        if (!alive(o) || (a.cd[o.side] || 0) > 0 || hyp(o.x - a.x, o.y - a.y) > rad(o) + 14) continue;
        a.cd[o.side] = 0.4;
        spellHit(world, src, o, sp.dmg, Math.cos(a.ang), Math.sin(a.ang), 140, 0.12, 'comet');
      }
      if (done) {
        a.back = 1; a.ang = src.aim; a.t = 0; a.life = sp.fly;
        a.x = src.x + Math.cos(src.aim) * 30; a.y = src.y + Math.sin(src.aim) * 30;
        emit(world, { type: 'cometFly', who: a.owner, x: a.x, y: a.y });
      }
      return false;
    }
    const [nx, ny] = step(world, a, a.spd);
    if (blocked(world, a, nx, ny)) { emit(world, { type: 'shotPop', who: a.owner, x: a.x, y: a.y, id: -a.id }); return true; }
    a.x = nx; a.y = ny;
    const t = struck(world, src, a.x, a.y, 14);
    if (t) { spellHit(world, src, t, sp.hit, Math.cos(a.ang), Math.sin(a.ang), 300, 0.3, 'comet'); emit(world, { type: 'cometHit', who: a.owner, x: a.x, y: a.y }); return true; }
    return done;
  },
  moths(world, a, src, done) {
    const sp = spellOf(src, 'swarm');
    if (src.st === 'dead') return true;
    const o = aimedFoe(world, src, 0.6, sp.leash + 80);
    const lead = o ? Math.min(sp.leash, hyp(o.x - src.x, o.y - src.y)) : sp.leash;
    const tx = src.x + Math.cos(src.aim) * lead, ty = src.y + Math.sin(src.aim) * lead;
    const dx = tx - a.x, dy = ty - a.y, d = hyp(dx, dy);
    if (d > 2) { const k = Math.min(d, sp.speed * DT); a.x += dx / d * k; a.y += dy / d * k; }
    a.tick -= DT;
    if (a.tick <= 0) {
      a.tick = 0.25;
      for (const t of enemies(world, src)) {
        if (!alive(t) || hyp(t.x - a.x, t.y - a.y) > a.r + rad(t) * 0.5) continue;
        spellHit(world, src, t, sp.dps * 0.25, 0, 0, 0, 0, 'swarm');
        slow(t, 0.85, 0.3);
      }
    }
    return done;
  },
  snare(world, a, src, done) {
    const sp = spellOf(src, 'chainsnare');
    const ux = a.x2 - a.x, uy = a.y2 - a.y, L = hyp(ux, uy) || 1;
    const side = (x, y) => (x - a.x) * uy - (y - a.y) * ux;
    for (const o of enemies(world, src)) {
      if (!alive(o)) continue;
      closestOnSegment(o.x, o.y, a.x, a.y, a.x2, a.y2, seg);
      if (seg.t <= 0.001 || seg.t >= 0.999) continue;
      const crossed = Math.sign(side(o.x, o.y)) !== Math.sign(side(o.px, o.py)) || hyp(o.x - seg.x, o.y - seg.y) < rad(o) * 0.4;
      if (!crossed) continue;
      spellHit(world, src, o, sp.dmg, 0, 0, 0, sp.root, 'snare');
      if (!o.cloak.oak && !boss(o)) { o.rootT = Math.max(o.rootT, sp.root); sendTo(o, a.x + ux / L * 24, a.y + uy / L * 24); }
      emit(world, { type: 'snared', who: a.owner, x: o.x, y: o.y, x2: a.x, y2: a.y });
      return true;
    }
    return done;
  },
  sanct(world, a, src, done) {
    for (const o of world.fighters) {
      if (o.team !== a.team || !alive(o) || o.mon || hyp(o.x - a.x, o.y - a.y) > a.r) continue;
      o.sanctT = 0.1;
    }
    return done;
  },
  ice(world, a, src, done) {
    for (const o of world.fighters) {
      if (!alive(o) || o.air) continue;
      closestOnSegment(o.x, o.y, a.x, a.y, a.x2, a.y2, seg);
      if (hyp(o.x - seg.x, o.y - seg.y) <= a.r) o.iceT = 0.1;
    }
    return done;
  },
  shade(world, a, src, done) {
    const sp = spellOf(src, 'shadowswap');
    if (src.st === 'dead') return true;
    a.ang = wrapAngle(a.ang + clamp(angleDiff(src.aim, a.ang), -2.5 * DT, 2.5 * DT));
    const [nx, ny] = step(world, a, a.spd);
    if (!blocked(world, a, nx, ny)) { a.x = nx; a.y = ny; }
    if (!done) return false;
    const p = clampToBounds(world, a.x, a.y, rad(src) + 2);
    emit(world, { type: 'shadeSwap', who: a.owner, x1: src.x, y1: src.y, x2: p.x, y2: p.y });
    src.x = p.x; src.y = p.y; src.px = p.x; src.py = p.y; src.kx = src.ky = 0; src.tether = null;
    burst(world, src, p.x, p.y, a.r, (o, nx2, ny2) => spellHit(world, src, o, sp.dmg, nx2, ny2, 240, 0.3, 'shade'));
    return true;
  },
  idol(world, a, src, done) {
    const sp = spellOf(src, 'idol');
    if (enemies(world, src).some((o) => alive(o) && hyp(o.x - a.x, o.y - a.y) < rad(o) + 16)) { emit(world, { type: 'idolFall', who: a.owner, x: a.x, y: a.y }); return true; }
    a.cd -= DT;
    if (a.cd <= 0 && src.st !== 'dead') {
      for (const o of enemies(world, src)) {
        if (!alive(o) || hyp(o.x - a.x, o.y - a.y) > sp.sight) continue;
        const acting = (o.st === 'attack' && o.atk.phase === 1 && o.atk.t <= DT * 1.5) || (o.st === 'cast' && o.cast.phase === 1 && o.cast.t <= DT * 1.5);
        if (!acting || wallCut(world, a.x, a.y, o.x, o.y) < 1) continue;
        const ang = Math.atan2(o.y - a.y, o.x - a.x);
        a.ang = ang; a.cd = sp.cd2;
        addArc(world, { kind: 'gaze', owner: a.owner, team: a.team, x: a.x + Math.cos(ang) * 14, y: a.y + Math.sin(ang) * 14, ang, life: 0.6, spd: sp.speed, dmg: sp.dmg, danger: 12 });
        emit(world, { type: 'idolGaze', who: a.owner, x: a.x, y: a.y });
        break;
      }
    }
    if (done) emit(world, { type: 'idolFall', who: a.owner, x: a.x, y: a.y });
    return done;
  },
  gaze(world, a, src, done) {
    const [nx, ny] = step(world, a, a.spd);
    if (blocked(world, a, nx, ny)) return true;
    a.x = nx; a.y = ny;
    const t = struck(world, src, a.x, a.y, 10);
    if (t) { spellHit(world, src, t, a.dmg, Math.cos(a.ang), Math.sin(a.ang), 120, 0.2, 'gaze'); emit(world, { type: 'shotPop', who: a.owner, x: a.x, y: a.y, id: -a.id }); return true; }
    return done;
  },
  deadair(world, a, src, done) {
    for (const o of world.fighters) {
      if (!alive(o) || hyp(o.x - a.x, o.y - a.y) > a.r) continue;
      o.silenceT = Math.max(o.silenceT, 0.15);
      if (o === src) o.airT = 0.1;
    }
    return done;
  },
  eater(world, a, src, done) {
    const sp = spellOf(src, 'blackhole');
    for (const o of enemies(world, src)) {
      if (!alive(o) || o.cloak.oak) continue;
      const d = hyp(o.x - a.x, o.y - a.y);
      if (d < a.r * 2 && d > 4) { const k = Math.min(d, sp.pull * DT * (1 - d / (a.r * 2)) / (o.mass ?? 1)); o.x += (a.x - o.x) / d * k; o.y += (a.y - o.y) / d * k; }
    }
    const eat = (b) => { a.n += 1; a.r += sp.grow; emit(world, { type: 'swallow', who: a.owner, x: b.x, y: b.y }); };
    for (const b of [...world.arcana]) {
      if (b === a || b.team === a.team || b.ang === undefined || hyp(b.x - a.x, b.y - a.y) > a.r) continue;
      if (!(ABYSS_SHOTS.has(b.kind) || ['arrow', 'bolt', 'hush', 'spark', 'harpoon', 'crescent', 'chakram'].includes(b.kind))) continue;
      if (b.kind === 'trident' && b.back) continue;
      if (b.kind === 'chakram' || b.kind === 'trident') { const o = world.fighters[b.owner]; if (o) { o.chakOut = false; o.rodOut = false; } }
      dropArc(world, b); eat(b);
    }
    for (let i = world.shots.length - 1; i >= 0; i--) {
      const s = world.shots[i];
      if (s.team === a.team || hyp(s.x - a.x, s.y - a.y) > a.r) continue;
      world.shots.splice(i, 1); eat(s);
    }
    if (world.bolts) for (let i = world.bolts.length - 1; i >= 0; i--) {
      const s = world.bolts[i];
      if (s.team === a.team || hyp(s.x - a.x, s.y - a.y) > a.r) continue;
      world.bolts.splice(i, 1); eat(s);
    }
    if (!done) return false;
    const n = Math.min(12, sp.shards + a.n);
    emit(world, { type: 'holeClose', who: a.owner, x: a.x, y: a.y, n });
    for (let k = 0; k < n; k++) addArc(world, { kind: 'voidshard', owner: a.owner, team: a.team, x: a.x, y: a.y, ang: (k / n) * TAU + a.t, life: 0.55, spd: 560, dmg: sp.dmg, hit: [], danger: 10 });
    return true;
  },
  loop(world, a, src, done) {
    const sp = spellOf(src, 'timeloop');
    if (src.st === 'dead') return true;
    if (a.t <= sp.rec) {
      const swing = src.st === 'attack' && src.atk.phase === 1 && src.atk.t <= DT * 1.01 && !src.weapon.ranged ? src.atk.i + 1 : 0;
      a.rec.push([Math.round(src.x * 10) / 10, Math.round(src.y * 10) / 10, Math.round(src.aim * 100) / 100, swing]);
      a.x = src.x; a.y = src.y; a.ang = src.aim;
      return false;
    }
    a.back = 1; a.danger = 60;
    const i = Math.min(a.rec.length - 1, Math.floor((a.t - sp.rec) / DT));
    if (i < 0) return true;
    const [x, y, ang, sw] = a.rec[i];
    a.x = x; a.y = y; a.ang = ang;
    if (sw && i !== a.last) {
      const st = src.weapon.combo[sw - 1] || src.weapon.combo[0];
      const fake = { weapon: src.weapon, r: rad(src) };
      let hit = false;
      for (const o of enemies(world, src)) {
        if (!alive(o)) continue;
        const dx = o.x - x, dy = o.y - y, d = hyp(dx, dy) || 1;
        if (!swingReaches(fake, o, st.spin, d, Math.abs(angleDiff(Math.atan2(dy, dx), ang))) || wallCut(world, x, y, o.x, o.y) < 1) continue;
        hit = spellHit(world, src, o, Math.max(4, st.dmg) * sp.mul, dx / d, dy / d, st.kb, st.stun, 'loopcut') || hit;
      }
      emit(world, { type: 'loopSwing', who: a.owner, x, y, aim: ang, combo: sw - 1, hit });
    }
    a.last = i;
    return done || i >= a.rec.length - 1;
  },
  stars(world, a, src, done) {
    const sp = spellOf(src, 'starburst');
    a.n = Math.min(3, Math.floor(a.t / 0.2) + 1);
    const P = starPoints(a);
    if (!a.back && a.t >= sp.seal) {
      a.back = 1;
      emit(world, { type: 'constellation', who: a.owner, x: a.x, y: a.y, r: a.r });
      for (const o of enemies(world, src)) {
        if (!alive(o) || !inTriangle(o.x, o.y, P)) continue;
        spellHit(world, src, o, sp.caught, 0, 0, 0, 0.6, 'constellation');
        if (!o.cloak.oak && !boss(o)) o.rootT = Math.max(o.rootT, 0.6);
      }
    }
    if (a.back) {
      for (const k in a.cd) a.cd[k] -= DT;
      for (const o of enemies(world, src)) {
        if (!alive(o) || (a.cd[o.side] || 0) > 0) continue;
        for (let k = 0; k < 3; k++) {
          const [x1, y1] = P[k], [x2, y2] = P[(k + 1) % 3];
          closestOnSegment(o.x, o.y, x1, y1, x2, y2, seg);
          if (hyp(o.x - seg.x, o.y - seg.y) > rad(o) * 0.6 + 6) continue;
          a.cd[o.side] = 0.4;
          const d = hyp(o.x - seg.x, o.y - seg.y) || 1;
          spellHit(world, src, o, sp.dmg, (o.x - seg.x) / d, (o.y - seg.y) / d, 160, 0.2, 'constellation');
          emit(world, { type: 'starCut', who: a.owner, x: seg.x, y: seg.y });
          break;
        }
      }
    }
    return done;
  },
  tie(world, a, src, done) {
    const sp = spellOf(src, 'bloodtie');
    const t = world.fighters[a.tgt];
    if (src.st === 'dead' || !alive(t) || hyp(t.x - src.x, t.y - src.y) > sp.snap) { emit(world, { type: 'leechSnap', who: a.owner, x: (a.x + src.x) / 2, y: (a.y + src.y) / 2 }); return true; }
    a.x = t.x; a.y = t.y; a.x2 = src.x; a.y2 = src.y;
    a.tick += DT;
    if (a.tick >= 0.25) {
      a.tick -= 0.25;
      const cp = src.hp / src.maxHp, tp = t.hp / t.maxHp;
      if (cp < tp - 0.01) {
        const amt = Math.min(sp.rate * 0.25, (tp - cp) * Math.min(src.maxHp, t.maxHp) * 0.5);
        const before = t.hp;
        applyDamage(world, t, src, amt, 0, 0, 0, 0, 'tie');
        const took = Math.max(0, before - t.hp);
        src.hp = Math.min(src.maxHp, src.hp + took);
        if (took > 0) { emit(world, { type: 'spellHit', who: a.owner, dmg: took }); emit(world, { type: 'drink', who: a.owner, x: t.x, y: t.y, x2: src.x, y2: src.y }); }
      }
    }
    return done;
  },
  hedge(world, a, src, done) {
    const sp = spellOf(src, 'bramble');
    for (const k in a.cd) a.cd[k] -= DT;
    for (const o of enemies(world, src)) {
      if (!alive(o) || (a.cd[o.side] || 0) > 0 || hyp(o.x - a.x, o.y - a.y) > a.r + rad(o) * 0.6) continue;
      a.cd[o.side] = 0.5;
      spellHit(world, src, o, sp.dmg, 0, 0, 0, 0, 'thicket');
      slow(o, sp.slow, 0.6);
    }
    return done;
  },
  oathmark(world, a, src, done) {
    const t = world.fighters[a.tgt];
    if (src.oathT <= 0 || src.oathTo !== a.tgt || !t) return true;
    a.x = t.x; a.y = t.y; a.n = src.oathN;
    return done;
  },
  rift(world, a, src, done) {
    if (!done) return false;
    const sp = spellOf(src, 'phase');
    emit(world, { type: 'riftSnap', who: a.owner, x: a.x, y: a.y, x2: a.x2, y2: a.y2 });
    for (const o of enemies(world, src)) {
      if (!alive(o) || src.phaseHit.includes(o.side)) continue;
      closestOnSegment(o.x, o.y, a.x, a.y, a.x2, a.y2, seg);
      const d = hyp(o.x - seg.x, o.y - seg.y);
      if (d > a.r + rad(o)) continue;
      src.phaseHit.push(o.side);
      spellHit(world, src, o, sp.dmg, (o.x - seg.x) / (d || 1), (o.y - seg.y) / (d || 1), 200, 0.3, 'rift');
    }
    return true;
  },
  fallstar(world, a, src, done) {
    if (!done) return false;
    emit(world, { type: 'starImpact', who: a.owner, x: a.x, y: a.y, r: a.r });
    burst(world, src, a.x, a.y, a.r, (o, nx, ny) => spellHit(world, src, o, a.dmg, nx, ny, 200, 0.2, 'fallstar'));
    return true;
  },
  twister(world, a, src, done) {
    const sp = spellOf(src, 'tempest');
    const [nx, ny] = step(world, a, a.spd);
    if (reflect(world, a, nx, ny)) { /* turned */ } else { a.x = nx; a.y = ny; }
    for (const o of enemies(world, src)) {
      if (!alive(o) || boss(o)) continue;
      if (o.spinBy === a.id) {
        o.spinA += 9 * DT; o.spinT -= DT;
        o.x = a.x + Math.cos(o.spinA) * 40; o.y = a.y + Math.sin(o.spinA) * 40;
        o.vx = o.vy = o.kx = o.ky = 0;
        if (o.st !== 'dead') { o.st = 'hurt'; o.stun = Math.max(o.stun, 0.08); }
        if (o.spinT <= 0 || done) fling(world, src, o, sp);
      } else if (o.spinCd <= 0 && o.spinBy < 0 && hyp(o.x - a.x, o.y - a.y) < a.r) {
        o.spinBy = a.id; o.spinT = sp.spin; o.spinA = Math.atan2(o.y - a.y, o.x - a.x);
        emit(world, { type: 'caught', who: a.owner, x: o.x, y: o.y });
      }
    }
    return done;
  },

  // ---- cloaks
  ribbon(world, a, src, done) {
    const c = src.cloak.aurora;
    if (!c) return true;
    for (const o of world.fighters) {
      if (!alive(o) || hyp(o.x - a.x, o.y - a.y) > a.r + rad(o) * 0.5) continue;
      if (o.team === a.team) o.laneT = 0.1;
      else slow(o, c.slow, 0.15);
    }
    return done;
  },
  tomb(world, a, src, done) {
    const c = src.cloak.crypt;
    if (!c || src.st === 'dead') return true;
    let on = false;
    for (const o of enemies(world, src)) if (alive(o) && hyp(o.x - a.x, o.y - a.y) < c.r + rad(o)) on = true;
    if (on) {
      a.n = (a.n || 0) + DT;
      if (a.n >= c.need) { emit(world, { type: 'tombBreak', who: a.owner, x: a.x, y: a.y }); return true; }
    }
    return done;
  },
  caltrop(world, a, src, done) {
    const c = src.cloak.shard;
    if (!c) return true;
    for (const o of enemies(world, src)) {
      if (!alive(o) || o.air || hyp(o.x - a.x, o.y - a.y) > c.r + rad(o) * 0.6) continue;
      applyDamage(world, o, src, c.dmg, 0, 0, 0, 0.05, 'caltrop');
      slow(o, c.slow, 0.8);
      emit(world, { type: 'caltrop', who: a.owner, x: a.x, y: a.y });
      return true;
    }
    return done;
  },
  coin(world, a, src, done) {
    const c = src.cloak.gilded;
    if (!c) return true;
    if (src.st !== 'dead' && a.t > 0.25 && hyp(src.x - a.x, src.y - a.y) < rad(src) + 14) {
      src.coins = Math.min(c.max, src.coins + 1);
      emit(world, { type: 'coin', who: a.owner, x: a.x, y: a.y, n: src.coins });
      return true;
    }
    return done;
  },
};

function glide(world, a, src, done, r, kind, kb, stun, spell = false) {
  const [nx, ny] = step(world, a, a.spd);
  if (blocked(world, a, nx, ny)) return true;
  a.x = nx; a.y = ny;
  const t = struck(world, src, a.x, a.y, r, a.hit);
  if (t) {
    a.hit.push(t.side);
    if (spell) spellHit(world, src, t, a.dmg, Math.cos(a.ang), Math.sin(a.ang), kb, stun, kind);
    else weaponHit(world, src, t, a.dmg, Math.cos(a.ang), Math.sin(a.ang), kb, stun, kind);
  }
  return done;
}
function zip(world, src, x, y, t) {
  if (src.st === 'dead') return;
  const d = hyp(x - src.x, y - src.y) || 1;
  const stop = t ? rad(src) + rad(t) + 4 : rad(src) + 6;
  if (d < stop + 4) return;
  const tx = x - (x - src.x) / d * stop, ty = y - (y - src.y) / d * stop;
  src.vx = src.vy = 0;
  const k = KNOCK_DECAY;
  src.kx = (tx - src.x) * k; src.ky = (ty - src.y) * k;
  src.tether = null;
  addArc(world, { kind: 'zip', owner: src.side, team: src.team, tgt: t ? t.side : -1, x, y, x2: src.x, y2: src.y, life: 0.5 });
  emit(world, { type: 'zipline', who: src.side, x, y });
}
function fling(world, src, o, sp) {
  const tx = -Math.sin(o.spinA), ty = Math.cos(o.spinA);
  o.spinBy = -1; o.spinT = 0; o.spinCd = 1.2;
  emit(world, { type: 'fling', who: src.side, x: o.x, y: o.y });
  spellHit(world, src, o, sp.dmg, tx, ty, sp.fling, 0.3, 'twister');
  o.crashT = Math.max(o.crashT, 0.5); o.crashBy = src.side; o.slam = 0;
}

// Cleanup when an arcana thing goes away for any reason.
export function abyssArcDone(world, a) {
  const src = world.fighters[a.owner];
  if (!src) return;
  if (a.kind === 'trident') src.rodOut = false;
  if (a.kind === 'leap') src.air = false;
  if (a.kind === 'twister') for (const o of world.fighters) if (o.spinBy === a.id) fling(world, src, o, spellOf(src, 'tempest'));
}

// Wall hook: the bastion's walls topple outward when their time is up.
export function abyssWallFall(world, w) {
  if (!w.fort) return;
  const src = world.fighters[w.owner];
  if (!src) return;
  const sp = spellOf(src, 'bastion');
  emit(world, { type: 'topple', who: w.owner, x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, nx: w.nx, ny: w.ny, fall: sp.fall });
  const cx = (w.x1 + w.x2) / 2, cy = (w.y1 + w.y2) / 2, ux = (w.x2 - w.x1) / w.len, uy = (w.y2 - w.y1) / w.len;
  for (const o of enemies(world, src)) {
    if (!alive(o)) continue;
    const rx = o.x - cx, ry = o.y - cy, along = rx * w.nx + ry * w.ny, lat = rx * ux + ry * uy;
    if (along < -rad(o) || along > sp.fall + rad(o) || Math.abs(lat) > w.len / 2 + rad(o)) continue;
    spellHit(world, src, o, sp.dmg, w.nx, w.ny, 300, 0.4, 'topple');
  }
}

// ---------------------------------------------------------------- damage

// A blow is about to land on t (after every multiplier). Returns what is left
// of it: parries, sanctuaries, shields, bark and miracles live here.
export function abyssIntercept(world, t, src, dmg, kind) {
  const tick = TICK_KINDS.has(kind) || kind === 'burn';
  const foe = src && src !== t && src.team !== t.team;
  if (t.parryT > 0 && foe && !tick && t.weapon.parry) {
    dmg *= t.weapon.parry.keep;
    t.parryT = 0; t.riposteTo = src.side; t.riposteT = 0.06;
    emit(world, { type: 'parry', who: t.side, x: (t.x + src.x) / 2, y: (t.y + src.y) / 2 });
  }
  const c = t.cloak;
  if (c.saint && t.saintCd <= 0 && !tick && dmg >= c.saint.min) {
    t.saintCd = c.saint.cd;
    t.hp = Math.min(t.maxHp, t.hp + dmg);
    emit(world, { type: 'miracle', who: t.side, x: t.x, y: t.y, amount: dmg });
    return 0;
  }
  if (t.sanctT > 0 && kind !== 'sanct' && kind !== 'burn') {
    const sp = SPELLS.sanctuary;
    t.debt += dmg * sp.keep;
    emit(world, { type: 'sanctHold', who: t.side, x: t.x, y: t.y });
    return 0;
  }
  if (c.rimeglass && t.iceHp > 0 && kind !== 'burn') {
    const soak = Math.min(t.iceHp, dmg);
    t.iceHp -= soak; dmg -= soak;
    if (t.iceHp <= 0) {
      t.iceBroken = 1;
      emit(world, { type: 'iceShatter', who: t.side, x: t.x, y: t.y, r: c.rimeglass.r });
      for (const o of world.fighters) {
        if (o.team === t.team || !alive(o) || hyp(o.x - t.x, o.y - t.y) > c.rimeglass.r + rad(o)) continue;
        if (!o.cloak.oak && !boss(o)) o.rootT = Math.max(o.rootT, c.rimeglass.root);
        slow(o, 0.5, 2);
        o.pendingNova = (o.pendingNova || 0) + c.rimeglass.dmg; o.novaBy = t.side;
      }
    }
    if (dmg <= 0) return 0;
  }
  if (c.ironbark && t.bark > 0 && !tick) {
    t.bark -= 1; dmg *= c.ironbark.mul;
    emit(world, { type: 'barkChip', who: t.side, x: t.x, y: t.y, n: t.bark });
  }
  if (t.shield > 0 && kind !== 'burn') {
    const soak = Math.min(t.shield, dmg);
    t.shield -= soak; dmg -= soak;
    if (dmg <= 0) return 0;
  }
  if (c.lich && t.spirit > 0 && kind !== 'burn') {
    const soak = Math.min(dmg * c.lich.share, t.spirit / c.lich.rate);
    t.spirit -= soak * c.lich.rate; dmg -= soak;
    if (soak > 3) emit(world, { type: 'manaShield', who: t.side, x: t.x, y: t.y });
  }
  return dmg;
}

// How hard a hit from src lands, from src's side.
export function abyssOutMul(world, src, t, kind) {
  let m = 1;
  const c = src.cloak, weapon = WEAPON_KINDS.has(kind);
  if (src.echoing) m *= src.echoing;
  if (c.wraith && src.fadeK >= 1 && weapon && !TICK_KINDS.has(kind)) m *= c.wraith.mul;
  if (c.gilded && src.coins) m *= 1 + c.gilded.dmg * src.coins;
  if (c.beacon && t.flareT > 0) m *= c.beacon.mul;
  if (c.nocturne && src.darkT > 0) m *= c.nocturne.mul;
  if (world.moonUp) m *= world.moonUp.mul;
  if (src.airT > 0 && t.silenceT > 0 && weapon) m *= SPELLS.silence.mul;
  return m;
}
// How hard a hit lands on t, from t's side.
export function abyssInMul(world, t, src, kind) {
  const c = t.cloak.tortoise;
  if (!c || !src || src === t || TICK_KINDS.has(kind)) return 1;
  const off = Math.abs(angleDiff(Math.atan2(src.y - t.y, src.x - t.x), t.aim));
  return off > c.arc ? c.back : c.front;
}
export function abyssKbMul(t, src) {
  const c = t.cloak.tortoise;
  if (!c || !src || src === t) return 1;
  return Math.abs(angleDiff(Math.atan2(src.y - t.y, src.x - t.x), t.aim)) > c.arc ? c.kb : 1;
}

// After t has taken dmg from src (src may be null).
export function abyssAfterDamage(world, t, src, dmg, kind) {
  const tick = TICK_KINDS.has(kind) || kind === 'burn';
  if (t.toxT > 0 && kind !== 'toxin') t.toxDmg += dmg;
  const c = t.cloak;
  if (!tick) { t.fadeT = 0; t.fadeK = 0; }
  if (c.shard && !tick && dmg >= 5 && src && src !== t) {
    const shards = mineArc(world, t, 'caltrop');
    if (shards.length >= c.shard.max) dropArc(world, shards[0]);
    const g = world.rng.next() * TAU;
    addArc(world, { kind: 'caltrop', owner: t.side, team: t.team, x: t.x + Math.cos(g) * 14, y: t.y + Math.sin(g) * 14, r: c.shard.r, life: c.shard.life, ang: g, danger: c.shard.r });
  }
  if (c.beacon && src && src !== t && src.team !== t.team && !tick) { src.flareT = c.beacon.dur; }
  if (c.tempestc && t.staticN > 0 && src && src.team !== t.team && kind !== 'static' && !tick && hyp(src.x - t.x, src.y - t.y) < c.tempestc.near) discharge(world, t, src);
  if (c.gilded && t.coins > 0 && dmg >= c.gilded.heavy && !tick) {
    const n = Math.floor(t.coins / 2);
    t.coins -= n;
    for (let i = 0; i < n; i++) spill(world, t, t.x, t.y, 50);
  }
  if (c.crypt && !t.cryptUsed && t.hp < t.maxHp * c.crypt.at) {
    t.cryptUsed = 1;
    addArc(world, { kind: 'tomb', owner: t.side, team: t.team, x: t.x, y: t.y, r: c.crypt.r, life: c.crypt.life, n: 0 });
    emit(world, { type: 'tombRise', who: t.side, x: t.x, y: t.y });
  }
  if (c.eclipse && !t.eclipseUsed && t.hp < c.eclipse.at && t.spirit > 1) {
    t.eclipseUsed = 1;
    const heal = t.spirit * c.eclipse.rate;
    t.hp = Math.min(t.maxHp, t.hp + heal); t.spirit = 0;
    emit(world, { type: 'eclipseSwap', who: t.side, x: t.x, y: t.y, amount: heal });
  }
  if (!src || src === t || src.team === t.team) return;
  // From the striker's side.
  const s = src.cloak, weapon = WEAPON_KINDS.has(kind) && !tick;
  if (weapon) { src.fadeT = 0; src.fadeK = 0; }
  if (world.moonUp && kind !== 'link' && kind !== 'tie') src.hp = Math.min(src.maxHp, src.hp + dmg * (s.bloodmoon ? world.moonUp.own : world.moonUp.drink));
  if (s.beacon && t.flareT > 0 && weapon) src.spirit = Math.min(SPIRIT_MAX, src.spirit + s.beacon.spirit);
  if (s.gilded && weapon) {
    const coins = world.arcana.filter((a) => a.owner === src.side && a.kind === 'coin');
    if (coins.length < s.gilded.cap) spill(world, src, t.x, t.y, 40);
  }
  if (s.seraph && weapon && src.spirit >= SPIRIT_MAX - 0.5) src.shield = Math.min(s.seraph.max, src.shield + dmg * s.seraph.hit);
  if (src.airT > 0 && t.silenceT > 0 && weapon) {
    const sp = SPELLS.silence, st = Math.min(t.spirit, sp.steal);
    t.spirit -= st; src.spirit = Math.min(SPIRIT_MAX, src.spirit + st);
    if (st > 0.5) emit(world, { type: 'steal', who: src.side, from: t.side, x: t.x, y: t.y, x2: src.x, y2: src.y });
  }
  if (src.oathT > 0 && src.oathTo === t.side && weapon) {
    src.oathN += 1;
    const sp = spellOf(src, 'oath');
    emit(world, { type: 'oathTick', who: src.side, x: t.x, y: t.y, n: src.oathN });
    if (src.oathN >= sp.need) {
      src.oathT = 0; src.oathTo = -1;
      emit(world, { type: 'oathKept', who: src.side, x: t.x, y: t.y });
      src.hp = Math.min(src.maxHp, src.hp + sp.heal);
      spellHit(world, src, t, sp.dmg, 0, 0, 200, 0.3, 'oath');
    }
  }
  if (s.warlord && weapon && src.cryCd <= 0) {
    src.cryN = src.cryT > 0 ? src.cryN + 1 : 1;
    src.cryT = s.warlord.window;
    if (src.cryN >= s.warlord.need) {
      src.cryN = 0; src.cryCd = s.warlord.cd;
      emit(world, { type: 'warCry', who: src.side, x: src.x, y: src.y, r: s.warlord.r });
      for (const o of world.fighters) {
        if (o.team === src.team || !alive(o) || boss(o) || hyp(o.x - src.x, o.y - src.y) > s.warlord.r + rad(o)) continue;
        o.fearT = s.warlord.fear; o.fearX = src.x; o.fearY = src.y;
      }
    }
  }
}
function spill(world, f, x, y, r) {
  const g = world.rng.next() * TAU, d = 16 + world.rng.next() * r;
  const p = clampToBounds(world, x + Math.cos(g) * d, y + Math.sin(g) * d, 12);
  addArc(world, { kind: 'coin', owner: f.side, team: f.team, x: p.x, y: p.y, r: 8, life: f.cloak.gilded.life });
}
function discharge(world, t, o) {
  const c = t.cloak.tempestc, n = t.staticN;
  t.staticN = 0; t.staticD = 0;
  const dx = o.x - t.x, dy = o.y - t.y, d = hyp(dx, dy) || 1;
  emit(world, { type: 'zap', who: t.side, x: t.x, y: t.y, x2: o.x, y2: o.y, n });
  applyDamage(world, o, t, c.dmg * n, dx / d, dy / d, c.kb * (0.6 + 0.2 * n), 0.25, 'static');
}

// A fighter dropped to 0. Returns true if something holds it up.
export function abyssKnockout(world, t) {
  if (t.cloak.crypt && world.arcana.some((a) => a.kind === 'tomb' && a.owner === t.side)) {
    t.hp = 1;
    emit(world, { type: 'tombHold', who: t.side, x: t.x, y: t.y });
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- per step

// Before physics: cloak auras, held weapons, and the speed every rule adds up to.
export function abyssTick(world) {
  const fs = world.fighters;
  // The blood moon rises for everyone when anyone wears it.
  const moon = fs.find((f) => f.cloak.bloodmoon && f.st !== 'dead')?.cloak.bloodmoon;
  const up = moon && world.time >= moon.first && (world.time - moon.first) % moon.every < moon.dur;
  if (up && !world.moonUp) emit(world, { type: 'moonRise' });
  if (!up && world.moonUp) emit(world, { type: 'moonSet' });
  world.moonUp = up ? moon : null;
  for (const f of fs) {
    if (f.st === 'dead') { f.abySpeed = 1; continue; }
    const c = f.cloak;
    if (!f.abyInit) {
      f.abyInit = 1;
      if (c.rimeglass) f.iceHp = c.rimeglass.hp;
      if (c.ironbark) f.bark = 2;
      f.auroraX = f.staticX = f.x; f.auroraY = f.staticY = f.y;
    }
    // Held weapons with a life of their own.
    if (f.weapon.special === 'drag') weight(world, f);
    if (f.weapon.special === 'hex') hexLight(world, f);
    let speed = 1;
    if (c.aurora) {
      f.auroraD += hyp(f.x - f.auroraX, f.y - f.auroraY); f.auroraX = f.x; f.auroraY = f.y;
      if (f.auroraD >= c.aurora.gap) {
        f.auroraD = 0;
        addArc(world, { kind: 'ribbon', owner: f.side, team: f.team, x: f.x, y: f.y, r: c.aurora.r, life: c.aurora.life, ang: Math.atan2(f.moveY, f.moveX) });
      }
    }
    if (c.tempestc) {
      f.staticD += hyp(f.x - f.staticX, f.y - f.staticY); f.staticX = f.x; f.staticY = f.y;
      if (f.staticD >= c.tempestc.per && f.staticN < c.tempestc.max) { f.staticD = 0; f.staticN += 1; emit(world, { type: 'staticUp', who: f.side, x: f.x, y: f.y, n: f.staticN }); }
      if (f.staticN > 0) for (const o of fs) if (o.team !== f.team && alive(o) && hyp(o.x - f.x, o.y - f.y) < rad(o) + rad(f) + 5) { discharge(world, f, o); break; }
    }
    if (c.sphinx) {
      for (const o of fs) {
        if (o.team === f.team || !alive(o) || hyp(o.x - f.x, o.y - f.y) > c.sphinx.r) continue;
        const winding = (o.st === 'attack' && o.atk.phase === 0 && o.atk.t <= DT * 1.01) || (o.st === 'cast' && o.cast.phase === 0 && o.cast.t <= DT * 1.01);
        if (!winding) continue;
        const d = hyp(f.x - o.x, f.y - o.y) || 1;
        if (((f.x - o.x) * Math.cos(o.aim) + (f.y - o.y) * Math.sin(o.aim)) / d < 0.6) continue;
        f.foreT = c.sphinx.dur;
        emit(world, { type: 'foresee', who: f.side, x: f.x, y: f.y });
      }
      if (f.foreT > 0) speed *= c.sphinx.speed;
    }
    if (c.seraph) {
      if (f.spirit >= SPIRIT_MAX - 0.01) f.shield = Math.min(c.seraph.max, f.shield + SPIRIT_REGEN * (c.spiritRegen ?? 1) * c.seraph.regen * DT);
      else if (f.shield > 0) f.shield = Math.max(0, f.shield - c.seraph.fade * DT);
    }
    if (c.magnet) {
      const m = c.magnet, push = Math.floor((world.time + f.side * 1.3) / m.every) % 2 === 0;
      f.polarity = push ? 1 : -1;
      for (const o of fs) {
        if (o.team === f.team || !alive(o) || o.cloak.oak) continue;
        const dx = o.x - f.x, dy = o.y - f.y, d = hyp(dx, dy);
        if (d > m.r || d < 1 || (!push && d < rad(f) + rad(o) + 6)) continue;
        const k = (push ? m.push : -m.pull) * DT * (0.4 + 0.6 * (1 - d / m.r)) / (o.mass ?? 1);
        o.x += dx / d * k; o.y += dy / d * k;
      }
      if (push) for (const a of world.arcana) {
        if (a.team === f.team || a.ang === undefined || !(ABYSS_SHOTS.has(a.kind) || ['arrow', 'bolt', 'hush', 'spark', 'harpoon'].includes(a.kind))) continue;
        const dx = a.x - f.x, dy = a.y - f.y, d = hyp(dx, dy);
        if (d > m.bend) continue;
        a.ang = wrapAngle(a.ang + clamp(angleDiff(Math.atan2(dy, dx), a.ang), -2.6 * DT, 2.6 * DT));
      }
    }
    if (c.wraith) {
      const busy = f.st === 'attack' || f.st === 'cast' || f.st === 'hurt';
      f.fadeT = busy ? 0 : f.fadeT + DT;
      const was = f.fadeK;
      f.fadeK = clamp((f.fadeT - c.wraith.after) / 0.4, 0, 1);
      if (f.fadeK > 0 && was === 0) { f.fadeX = f.x; f.fadeY = f.y; emit(world, { type: 'fade', who: f.side, x: f.x, y: f.y }); }
    }
    if (c.gilded && f.coins) speed *= 1 + c.gilded.speed * f.coins;
    if (c.ironbark && f.bark < c.ironbark.max) {
      f.barkT += DT;
      if (f.barkT >= c.ironbark.every) { f.barkT = 0; f.bark += 1; emit(world, { type: 'barkGrow', who: f.side, x: f.x, y: f.y, n: f.bark }); }
    }
    if (c.rimeglass && f.iceBroken && f.calmT >= c.rimeglass.regrow) { f.iceBroken = 0; f.iceHp = c.rimeglass.hp; emit(world, { type: 'iceRegrow', who: f.side, x: f.x, y: f.y }); }
    if (c.saint && f.saintCd > 0) { f.saintCd -= DT; if (f.saintCd <= 0) emit(world, { type: 'miracleReady', who: f.side, x: f.x, y: f.y }); }
    if (c.nocturne) {
      f.darkT = !world.room && fieldNorm(world, f.x, f.y) > world.borderR ? 0.1 : 0;
      if (f.darkT > 0) speed *= c.nocturne.speed;
    }
    if (f.laneT > 0) speed *= world.fighters.find((o) => o.team === f.team && o.cloak.aurora)?.cloak.aurora.haste ?? 1.15;
    if (f.airT > 0) speed *= SPELLS.silence.speed;
    if (f.phaseT > 0) speed *= SPELLS.phase.speed;
    f.abySpeed = speed;
    // Echo veil: the delayed second cast.
    const q = f.echoQ;
    if (q) {
      q.t -= DT;
      if (q.t <= 0) {
        f.echoQ = null;
        if (f.st !== 'dead') {
          const keep = [f.x, f.y, f.aim, f.px, f.py];
          f.x = q.x; f.y = q.y; f.aim = q.aim; f.echoing = c.echoveil.mul;
          emit(world, { type: 'spellEcho', who: f.side, x: q.x, y: q.y });
          releaseSpell(world, f);
          f.echoing = false;
          [f.x, f.y, f.aim, f.px, f.py] = keep;
        }
      }
    }
  }
}

// After a spell is released: the echo veil schedules its echo.
const NO_ECHO = new Set(['dash', 'blink', 'swap', 'rewind', 'pact', 'mend', 'oath', 'phase', 'shadowswap', 'timeloop', 'sunbeam', 'sanctuary', 'bramble', 'bloodtie']);
export function abyssAfterCast(world, f, kind) {
  if (!f.cloak.echoveil || f.echoing || NO_ECHO.has(kind)) return;
  f.echoQ = { t: f.cloak.echoveil.delay, x: f.x, y: f.y, aim: f.aim };
}

function hexLight(world, f) {
  const c = f.weapon.hex;
  if (f.hexFlare > 0) f.hexFlare -= DT;
  const len = f.hexFlare > 0 ? c.far : c.len;
  for (const o of enemies(world, f)) {
    if (!alive(o)) continue;
    const dx = o.x - f.x, dy = o.y - f.y, d = hyp(dx, dy) || 1;
    if (d > len + rad(o) || Math.abs(angleDiff(Math.atan2(dy, dx), f.aim)) > c.half + rad(o) / d || wallCut(world, f.x, f.y, o.x, o.y) < 1) continue;
    o.hexExp += DT; o.hexSeen = world.time; o.hexBy = f.side;
    if (o.hexExp >= c.per) {
      o.hexExp -= c.per;
      if (o.hexCd <= 0) { o.hexN = Math.min(3, o.hexN + 1); emit(world, { type: 'hexMark', who: f.side, x: o.x, y: o.y, n: o.hexN }); }
    }
    if (o.hexN >= 3 && o.hexCd <= 0) {
      o.hexN = 0; o.hexExp = 0; o.hexCd = c.cd;
      o.silenceT = Math.max(o.silenceT, c.silence);
      slow(o, 0.6, c.silence);
      emit(world, { type: 'hexClose', who: f.side, x: o.x, y: o.y });
      weaponHit(world, f, o, c.dmg, 0, 0, 80, 0.2, 'hex');
    }
  }
}

// After physics: conditions that tick on fighters.
export function abyssStatuses(world) {
  for (const f of world.fighters) {
    if (f.sawRev > 0 && f.st !== 'attack') f.sawRev = Math.max(0, f.sawRev - 3 * DT);
    if (f.twinT > 0) f.twinT -= DT;
    if (f.webT > 0) f.webT -= DT;
    if (f.parryT > 0 && (f.st !== 'attack' || f.atk.phase !== 1)) f.parryT = 0;
    if (f.laneT > 0) f.laneT -= DT;
    if (f.foreT > 0) f.foreT -= DT;
    if (f.flareT > 0) f.flareT -= DT;
    if (f.iceT > 0) f.iceT -= DT;
    if (f.airT > 0) f.airT -= DT;
    if (f.fearT > 0) f.fearT -= DT;
    if (f.spinCd > 0) f.spinCd -= DT;
    if (f.hexCd > 0) f.hexCd -= DT;
    if (f.cryT > 0) { f.cryT -= DT; if (f.cryT <= 0) f.cryN = 0; }
    if (f.cryCd > 0) f.cryCd -= DT;
    if (f.spinBy >= 0 && !world.arcana.some((a) => a.id === f.spinBy)) { f.spinBy = -1; f.spinT = 0; }
    if (f.st === 'dead') { f.emberN = 0; f.toxT = 0; f.moonT = 0; f.phaseT = 0; f.trailT = 0; f.debt = 0; continue; }
    if (f.pendingNova) {
      const by = world.fighters[f.novaBy];
      applyDamage(world, f, by, f.pendingNova, 0, 0, 0, 0.2, 'nova');
      f.pendingNova = 0;
    }
    // Live coals smolder and leap to the foe's friends close by.
    if (f.emberN > 0) {
      f.emberT -= DT; f.emberTick += DT; f.emberHop += DT;
      const src = world.fighters[f.emberBy], c = weaponOf(src, 'thurible').ember;
      if (f.emberTick >= 0.5) { f.emberTick -= 0.5; if (src) weaponHit(world, src, f, c.dps * f.emberN * 0.5, 0, 0, 0, 0, 'ember'); }
      if (f.emberHop >= 1) {
        f.emberHop = 0;
        for (const o of world.fighters) {
          if (o === f || o.team !== f.team || !alive(o) || o.emberN >= f.emberN || hyp(o.x - f.x, o.y - f.y) > c.spread) continue;
          o.emberN += 1; o.emberT = c.dur; o.emberBy = f.emberBy;
          emit(world, { type: 'emberLeap', who: f.emberBy, x: f.x, y: f.y, x2: o.x, y2: o.y });
          break;
        }
      }
      if (f.emberT <= 0) { f.emberN = 0; f.emberTick = 0; }
    }
    // The sting's fuse.
    if (f.toxT > 0) {
      f.toxT -= DT;
      if (f.toxT <= 0) {
        const src = world.fighters[f.toxBy], c = weaponOf(src, 'scorpion').sting;
        const dmg = Math.min(c.cap, c.base + c.share * f.toxDmg);
        f.toxDmg = 0;
        emit(world, { type: 'toxBurst', who: f.toxBy, x: f.x, y: f.y, dmg });
        if (src) weaponHit(world, src, f, dmg, 0, 0, 120, 0.25, 'toxin');
      }
    }
    // Hexes fade once out of the light.
    if (f.hexN > 0 && world.time - f.hexSeen > 2) { f.hexN -= 1; f.hexSeen = world.time; }
    // The estoc's answer.
    if (f.riposteT > 0) {
      f.riposteT -= DT;
      const o = world.fighters[f.riposteTo], c = f.weapon.parry;
      if (f.riposteT <= 0 && c && alive(o)) {
        const dx = o.x - f.x, dy = o.y - f.y, d = hyp(dx, dy) || 1;
        if (d < c.reach) {
          f.x += dx / d * Math.max(0, d - rad(f) - rad(o) - 6); f.y += dy / d * Math.max(0, d - rad(f) - rad(o) - 6);
          f.aim = Math.atan2(dy, dx);
          emit(world, { type: 'riposte', who: f.side, x: o.x, y: o.y });
          weaponHit(world, f, o, c.riposte, dx / d, dy / d, 300, c.stun, 'riposte');
        }
      }
    }
    // The moon chain hauls both ends together.
    if (f.moonT > 0) {
      f.moonT -= DT;
      const o = world.fighters[f.moonTo];
      if (f.moonT <= 0 || !alive(o)) { f.moonT = 0; f.moonTo = -1; }
      else {
        const dx = o.x - f.x, dy = o.y - f.y, d = hyp(dx, dy);
        if (d > f.moonLen) {
          const ex = d - f.moonLen, nx = dx / d, ny = dy / d;
          const mf = o.cloak.oak ? 1 : 0.5, mo = 1 - mf;
          f.x += nx * ex * mf; f.y += ny * ex * mf; o.x -= nx * ex * mo; o.y -= ny * ex * mo;
          const vo = o.vx * nx + o.vy * ny; if (vo > 0) { o.vx -= vo * nx; o.vy -= vo * ny; }
          const vf = f.vx * nx + f.vy * ny; if (vf < 0) { f.vx -= vf * nx; f.vy -= vf * ny; }
        }
      }
    }
    // Hurt held back by a sanctuary comes due, slowly, after leaving it.
    if (f.debt > 0 && f.sanctT <= 0) {
      f.debtTick += DT;
      if (f.debtTick >= 0.25) {
        f.debtTick -= 0.25;
        const amt = Math.min(f.debt, Math.max(1.5, f.debt / (SPELLS.sanctuary.over * 4)));
        f.debt -= amt;
        applyDamage(world, f, null, amt, 0, 0, 0, 0, 'sanct');
      }
    }
    if (f.sanctT > 0) f.sanctT -= DT;
    // A bramble trail drops a bush every few steps.
    if (f.trailT > 0) {
      f.trailT -= DT;
      const sp = spellOf(f, 'bramble');
      if (hyp(f.x - f.trailX, f.y - f.trailY) >= sp.gap) {
        f.trailX = f.x; f.trailY = f.y;
        const bushes = mineArc(world, f, 'hedge');
        if (bushes.length >= 40) dropArc(world, bushes[0]);
        addArc(world, { kind: 'hedge', owner: f.side, team: f.team, x: f.x, y: f.y, r: sp.r, life: sp.life, cd: {}, danger: sp.r });
      }
    }
    // An oath left unkept.
    if (f.oathT > 0) {
      f.oathT -= DT;
      if (f.oathT <= 0 && f.oathTo >= 0) {
        const sp = spellOf(f, 'oath'), price = Math.min(sp.price, f.hp - 1);
        f.oathTo = -1; f.hp -= price; f.flash = 0.13;
        f.silenceT = Math.max(f.silenceT, sp.silence);
        emit(world, { type: 'oathBroken', who: f.side, x: f.x, y: f.y, price });
      }
    }
    // Phase: the path it walks is laid down as rifts that snap shut together.
    if (f.phaseT > 0) {
      f.phaseT -= DT;
      const sp = spellOf(f, 'phase');
      if (hyp(f.x - f.phaseX, f.y - f.phaseY) >= sp.gap || (f.phaseT <= 0 && hyp(f.x - f.phaseX, f.y - f.phaseY) > 4)) {
        addArc(world, { kind: 'rift', owner: f.side, team: f.team, x: f.phaseX, y: f.phaseY, x2: f.x, y2: f.y, r: 14, life: Math.max(0.02, f.phaseT) + 0.12, seg: true, danger: 14 });
        f.phaseX = f.x; f.phaseY = f.y;
      }
      if (f.phaseT <= 0) emit(world, { type: 'phaseOut', who: f.side, x: f.x, y: f.y });
    }
  }
}

// A mind's sense of a faded wraith: where it was, standing still.
export function seenFoe(o) {
  if (!o || !(o.fadeK >= 1)) return o;
  return { ...o, x: o.fadeX, y: o.fadeY, vx: 0, vy: 0, kx: 0, ky: 0, st: 'free' };
}

// Terror overrides a mind's steering; it cannot swing or cast while afraid.
export function abyssAct(f, act) {
  if (!(f.fearT > 0)) return act;
  const dx = f.x - f.fearX, dy = f.y - f.fearY, d = hyp(dx, dy) || 1;
  return { mx: dx / d, my: dy / d, aimAt: act.aimAt, turn: act.turn };
}

// ---------------------------------------------------------------- network

export const ABYSS_STATUS = ['emberN', 'toxT', 'hexN', 'webT', 'parryT', 'fadeK', 'coins', 'bark', 'iceHp', 'shield', 'flareT', 'fearT', 'phaseT',
  'staticN', 'saintCd', 'laneT', 'foreT', 'iceT', 'sawRev', 'drumN', 'momN', 'moonT', 'oathT', 'airT', 'spinT', 'debt', 'polarity'];
export function packAbyss(f) {
  return ABYSS_STATUS.map((k) => (typeof f[k] === 'boolean' ? +f[k] : Math.round((f[k] || 0) * 100) / 100)).concat([f.rodOut ? 1 : 0]);
}
export function unpackAbyss(f, s) {
  if (!Array.isArray(s)) return;
  ABYSS_STATUS.forEach((k, i) => { f[k] = s[i] || 0; });
  f.rodOut = !!s[ABYSS_STATUS.length];
}
