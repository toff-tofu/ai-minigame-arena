// The fight simulation. Fixed 60 Hz steps, no rendering, no DOM. The same code
// runs in the page (to show a bout), in workers (to train at many times real
// time) and on the server (to referee online fights).

import {
  DT, ARENA_R, EDGE_R, BODY_R, MAX_HP, MOVE_SPEED, ACCEL, KNOCK_DECAY, TURN_RATE,
  SPIRIT_MAX, SPIRIT_START, SPIRIT_REGEN, SPIRIT_PER_DMG, WEAPONS, SPELLS, CLOAKS, spellKind, weaponArt } from './constants.js';
import { makeRng } from './rng.js';
import { inTurn } from './turns.js';
import {
  freshStatus, weaponRelease, swingDamage, afterSwingHit, afterWhiff, weaponHit, releaseArcanaSpell, updateArcana, tickStatuses, TICK_KINDS, slow,
} from './arcana.js';
import { incomingMul, outgoingMul, afterDamage, onKnockout, cloakTick, spellCostOf, castReady } from './cloaks.js';
import { delveDamageMul, delveOnHit, delveOnKnockout, delveRegen } from './delve-effects.js';
import { fieldNorm, fieldPillarsCut, updateField, fieldFor } from './field.js';
import { abyssIntercept, abyssKbMul, abyssAfterCast, abyssAct } from './abyss.js';

const TAU = Math.PI * 2;
// Swinging slows a vessel down: a little more during the swing itself, and
// for a short moment after the combo ends it is still finding its feet.
const SWING_SLOW = 0.85;
const SWING_DRAG = 0.8;
const SWING_DRAG_T = 0.16;

export function wrapAngle(a) {
  a %= TAU;
  if (a > Math.PI) a -= TAU;
  else if (a < -Math.PI) a += TAU;
  return a;
}
export const angleDiff = (a, b) => wrapAngle(a - b);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// Body radius: vessels share BODY_R; monsters and bosses carry their own.
export const rad = (f) => f.r || BODY_R;

// Dungeon rooms are rectangles (world.room = { hw, hh }); the ring is a circle.
// Ring arenas come in shapes (see field.js): fieldNorm is the distance from the
// middle measured in that shape, so EDGE_R and the closing ring keep meaning
// the same thing in a circle, an oval, a hexagon or a rounded square.
export function outOfBounds(world, x, y, pad = 0) {
  const R = world.room;
  if (R) return x < -R.hw - pad || x > R.hw + pad || y < -R.hh - pad || y > R.hh + pad;
  return fieldNorm(world, x, y) > EDGE_R + pad;
}
export function clampToBounds(world, x, y, margin = 0) {
  if (world.terrain) return world.terrain.place({ x, y }, margin);
  const R = world.room;
  if (R) return { x: clamp(x, -R.hw + margin, R.hw - margin), y: clamp(y, -R.hh + margin, R.hh - margin) };
  const d = fieldNorm(world, x, y), lim = EDGE_R - margin;
  return d > lim ? { x: x / d * lim, y: y / d * lim } : { x, y };
}

// Closest point on segment ab to point p, written into out.
export function closestOnSegment(px, py, ax, ay, bx, by, out) {
  const abx = bx - ax, aby = by - ay;
  const len2 = abx * abx + aby * aby || 1;
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / len2, 0, 1);
  out.x = ax + abx * t;
  out.y = ay + aby * t;
  out.t = t;
  return out;
}

// Parameter t along p->q where it crosses segment ab, or -1.
function segmentHit(px, py, qx, qy, ax, ay, bx, by) {
  const rx = qx - px, ry = qy - py, sx = bx - ax, sy = by - ay;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return -1;
  const t = ((ax - px) * sy - (ay - py) * sx) / den;
  const u = ((ax - px) * ry - (ay - py) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : -1;
}

// Earliest wall crossing along p->q, as a fraction of the path (1 if clear).
export function wallCut(world, px, py, qx, qy) {
  let best = world.pillars?.length ? fieldPillarsCut(world, px, py, qx, qy) : 1;
  if (world.terrain) best = Math.min(best, world.terrain.cut(px, py, qx, qy));
  for (const w of world.walls) {
    // Treat the wall as its centre line plus two offset lines for thickness.
    const nx = -(w.y2 - w.y1) / w.len * (w.thick / 2), ny = (w.x2 - w.x1) / w.len * (w.thick / 2);
    for (const s of [0, 1, -1]) {
      const t = segmentHit(px, py, qx, qy, w.x1 + nx * s, w.y1 + ny * s, w.x2 + nx * s, w.y2 + ny * s);
      if (t >= 0 && t < best) best = t;
    }
  }
  return best;
}

// Fighters on different teams are enemies. One-on-one bouts put each fighter
// on its own team (its side), so fighters[1 - side] is simply the foe.
export function enemies(world, f) {
  return (world.nearby?.(f.x, f.y, 1300) || world.fighters).filter((o) => o.team !== f.team);
}
// The nearest enemy still standing (or the nearest at all once every enemy is down).
export function foeOf(world, f) {
  const focus = f.questTarget && world.fighters[f.questTarget];
  if (focus && focus.st !== 'dead' && !focus.hidden) return focus;
  const fs = world.nearby?.(f.x, f.y, 1040) || world.fighters;
  if (!world.nearby && fs.length === 2) return fs[1 - f.side];
  let best = null, bd = Infinity, alive = false;
  for (const o of fs) {
    if (o.team === f.team) continue;
    const live = o.st !== 'dead' && !o.hidden;
    const d = Math.hypot(o.x - f.x, o.y - f.y);
    if ((live && !alive) || (live === alive && d < bd)) { best = o; bd = d; alive = live; }
  }
  return best || (world.nearby ? f : fs[1 - f.side] || fs[0]);
}

export function makeFighter(side, spec, x, y, aim) {
  const loadout = { weapon: 'sword', spell: 'blast', cloak: 'none', ...(spec.loadout || {}) };
  const cloak = CLOAKS[loadout.cloak] || CLOAKS.none;
  return {
    side,
    team: spec.team ?? side,
    name: spec.name || (side === 0 ? 'Vessel' : 'Foe'),
    look: spec.look || null,
    loadout,
    cloak,
    weapon: WEAPONS[loadout.weapon] || WEAPONS.sword,
    spell: SPELLS[loadout.spell] || SPELLS.blast,
    hp: spec.hp ?? MAX_HP,
    maxHp: spec.hp ?? MAX_HP,
    x, y, px: x, py: y,
    vx: 0, vy: 0, // controlled velocity
    kx: 0, ky: 0, // knockback and lunges, decays on its own
    aim, // facing angle in radians, 0 = +x, y grows downward
    st: 'free', // free | attack | cast | dash | hurt | dead
    stT: 0,
    atk: { i: 0, phase: 0, t: 0, hitDone: false, buffered: false },
    cast: { phase: 0, t: 0 },
    rollDir: { x: 1, y: 0 },
    dashHit: false,
    rollCd: 0, spellCd: 0, iframes: 0, stun: 0, flash: 0, burnT: 0, calmT: 0,
    spirit: SPIRIT_START,
    cmd: -1, // active strategy card, -1 = none
    mark: null, // { x, y } planted for cards that need a place
    moveX: 0, moveY: 0, // last intended movement, world frame, for animation
    ...freshStatus(), // slowed, rooted, silenced, bleeding, chained... (arcana.js)
  };
}

export function createWorld({ fighters, seed = 1, ring = null, hitstop = true, arena = null }) {
  const field = fieldFor(arena);
  const rng = makeRng(seed);
  const f = fighters.map((spec, i) => makeFighter(i, spec, spec.x ?? (i ? 160 : -160), spec.y ?? 0, spec.aim ?? (i ? Math.PI : 0)));
  return {
    rng,
    tick: 0,
    time: 0,
    turnSeed: seed >>> 0, // decides who acts first in each step (turns.js)
    fighters: f,
    hazards: [], // pending blooms
    walls: [],
    shots: [], // seeker wisps in flight
    nextShot: 1,
    arcana: [], // arrows, ring blades, witchfire, totems, wells, cages... (arcana.js)
    nextArc: 1,
    events: [],
    ring, // { from, to, start, end } in world seconds, or null for a fixed ring
    borderR: ring ? ring.from : ARENA_R,
    burnDps: 12,
    stop: 0, // hitstop requested this step (seconds); the caller may honor or ignore it
    useHitstop: hitstop,
    over: false,
    winner: -1,
    // Ring arena layout: shape, standing pillars and traps (field.js).
    arena: field ? arena : null,
    shape: field?.shape || null,
    pillars: field?.pillars ? field.pillars.map((p) => ({ ...p })) : [],
    fieldTraps: field?.traps ? field.traps.map((t) => ({ ...t })) : [],
    dangers: field?.traps?.length ? [] : undefined,
  };
}

function emit(world, e) {
  world.events.push(e);
}

const hitstopFor = (dmg) => (dmg >= 20 ? 0.13 : dmg >= 12 ? 0.09 : 0.055);

export const spellCost = (f) => spellCostOf(f).spirit;

export function applyDamage(world, t, src, dmg, dx, dy, kb, stun, kind) {
  if (t.st === 'dead' || dmg <= 0 || world.safeVessel?.(t)) return;
  dmg *= kind === 'burn' ? (t.cloak.burnMul ?? 1) : (t.cloak.dmgMul ?? 1);
  if (src && src !== t && kind !== 'burn') dmg *= outgoingMul(world, src, t, kind);
  dmg *= incomingMul(world, t, src, kind);
  if (t.delve || src?.delve) dmg *= delveDamageMul(world, t, src, kind);
  if (t.mon && world.ext) dmg = world.ext.adjust(world, t, src, dmg, dx, dy, kind);
  if (dmg <= 0) return;
  // The mirror cloak turns a whole blow back on whoever struck.
  if (t.cloak.mirror && src && src !== t && t.mirrorCd <= 0 && !TICK_KINDS.has(kind) && kind !== 'mirror') {
    t.mirrorCd = t.cloak.mirror.cd;
    emit(world, { type: 'mirror', who: t.side, x: t.x, y: t.y, x2: src.x, y2: src.y });
    applyDamage(world, src, t, dmg, -dx, -dy, kb * 0.5, stun * 0.5, 'mirror');
    return;
  }
  // Parries, sanctuaries, shields, bark and miracles (abyss.js).
  dmg = abyssIntercept(world, t, src, dmg, kind);
  if (dmg <= 0) return;
  const hpBefore = t.hp;
  t.hp -= dmg;
  if (t.delve || src?.delve) {
    delveOnHit(t, src, Math.min(hpBefore, dmg));
    if (src?.delve?.hitSlow && src.team !== t.team) slow(t, src.delve.hitSlow, 1.5);
    if (src && src.team !== t.team) {
      kb *= src.delve?.push ?? 1;
      stun *= src.delve?.stagger ?? 1;
    }
    if (src !== t) kb *= t.delve?.brace ?? 1;
  }
  if (kind !== 'burn') t.calmT = 0;
  if (t.flourish && kind !== 'burn') { t.flourish = 0; t.flourishT = 0; }
  t.flash = 0.13;
  const kbm = (t.cloak.kbMul ?? 1) * abyssKbMul(t, src);
  t.kx += dx * kb * kbm;
  t.ky += dy * kb * kbm;
  const stunMul = (t.cloak.stunMul ?? 1) * (t.delve?.stun ?? 1);
  if (stun > 0 && stunMul > 0) {
    t.stun = stun * stunMul;
    if (t.st !== 'dead') { t.st = 'hurt'; t.stT = 0; t.atk.buffered = false; }
  }
  const tick = TICK_KINDS.has(kind);
  emit(world, { type: 'hit', by: src ? src.side : -1, to: t.side, dmg, kind, x: t.x, y: t.y, dx, dy, heavy: !tick && dmg >= 14, tick });
  if (!tick && world.useHitstop) world.stop = Math.max(world.stop, hitstopFor(dmg));
  afterDamage(world, t, src, dmg, kind);
  if (t.hp <= 0 && onKnockout(world, t)) return;
  if (t.hp <= 0) {
    if (src?.delve) delveOnKnockout(src, t);
    t.hp = 0;
    t.st = 'dead';
    t.stT = 0;
    t.vx = t.vy = 0;
    emit(world, { type: 'ko', who: t.side, by: src ? src.side : -1, x: t.x, y: t.y });
    // The bout ends when at most one team is still standing (in a free-for-all
    // every fighter is its own team, so the last one up wins).
    const left = world.fighters.filter((o) => o.st !== 'dead');
    if (!world.over && !world.manualEnd && new Set(left.map((o) => o.team)).size <= 1) {
      world.over = true;
      world.winner = left.length ? left[0].team : -1;
    }
  }
}

// There is no dodging: nothing is ever untouchable. Only hidden monsters
// (underground, vanished, still summoning) cannot be hit.
export function tryHit(world, attacker, target, dmg, dx, dy, kb, stun, kind) {
  if (target.st === 'dead' || target.hidden) return false;
  applyDamage(world, target, attacker, dmg, dx, dy, kb, stun, kind);
  if (kind === 'melee' && target.cloak.thorns && attacker.st !== 'dead') {
    applyDamage(world, attacker, target, target.cloak.thorns, -dx, -dy, 40, 0, 'thorn');
  }
  return true;
}

function canAct(f) {
  return f.st === 'free' || (f.st === 'attack' && f.atk.phase === 2);
}

function startAttack(world, f) {
  f.st = 'attack';
  f.stT = 0;
  f.atk.i = 0;
  f.atk.phase = 0;
  f.atk.t = 0;
  f.atk.hitDone = false;
  f.atk.buffered = false;
}

function startCast(world, f) {
  const cost = spellCostOf(f);
  f.spirit -= cost.spirit;
  if (cost.hp) { f.hp = Math.max(1, f.hp - cost.hp); f.flash = 0.1; emit(world, { type: 'bloodCast', who: f.side, x: f.x, y: f.y, amount: cost.hp }); }
  f.st = 'cast';
  f.stT = 0;
  f.cast.phase = 0;
  f.cast.t = 0;
  emit(world, { type: 'cast', who: f.side, spell: spellKind(f.loadout.spell), x: f.x, y: f.y });
}

function spellReady(f) {
  return castReady(f) && f.spellCd <= 0 && !(f.silenceT > 0);
}

export function releaseSpell(world, f) {
  releaseSpellCore(world, f);
  abyssAfterCast(world, f, spellKind(f.loadout.spell));
}
function releaseSpellCore(world, f) {
  const sp = f.spell, kind = spellKind(f.loadout.spell);
  const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
  const foe = foeOf(world, f);
  const foes = enemies(world, f);
  if (releaseArcanaSpell(world, f, kind)) return;
  if (kind === 'blast') {
    const x1 = f.x + ax * 22, y1 = f.y + ay * 22;
    let x2 = x1 + ax * sp.length, y2 = y1 + ay * sp.length;
    const cut = wallCut(world, x1, y1, x2, y2);
    x2 = x1 + (x2 - x1) * cut;
    y2 = y1 + (y2 - y1) * cut;
    emit(world, { type: 'blast', who: f.side, x1, y1, x2, y2, blocked: cut < 1 });
    for (const t of foes) {
      const c = closestOnSegment(t.x, t.y, x1, y1, x2, y2, {});
      if (Math.hypot(t.x - c.x, t.y - c.y) <= sp.width / 2 + rad(t)) {
        if (tryHit(world, f, t, sp.dmg, ax, ay, sp.kb, 0.3, 'blast')) emit(world, { type: 'spellHit', who: f.side, dmg: sp.dmg });
      }
    }
    f.kx -= ax * 140;
    f.ky -= ay * 140;
  } else if (kind === 'bloom') {
    const { x, y } = clampToBounds(world, f.x + ax * sp.range, f.y + ay * sp.range);
    world.hazards.push({ type: 'bloom', owner: f.side, team: f.team, x, y, r: sp.radius, t: 0, delay: sp.delay });
    emit(world, { type: 'bloomMark', who: f.side, x, y, r: sp.radius });
  } else if (kind === 'wall') {
    const cx = f.x + ax * sp.range, cy = f.y + ay * sp.range;
    const px = -ay * sp.length / 2, py = ax * sp.length / 2;
    const wall = { owner: f.side, team: f.team, x1: cx - px, y1: cy - py, x2: cx + px, y2: cy + py, len: sp.length, thick: sp.thick, t: 0, life: sp.life, id: world.tick * 2 + f.side };
    const mine = world.walls.filter((w) => w.owner === f.side && !w.door && !w.fort);
    if (mine.length >= sp.max) {
      const old = mine[0];
      world.walls.splice(world.walls.indexOf(old), 1);
      emit(world, { type: 'wallFall', x: (old.x1 + old.x2) / 2, y: (old.y1 + old.y2) / 2, id: old.id });
    }
    world.walls.push(wall);
    emit(world, { type: 'wallRise', who: f.side, x: cx, y: cy, id: wall.id });
    // A wall that rises under a foe throws them out.
    for (const t of foes) {
      const c = closestOnSegment(t.x, t.y, wall.x1, wall.y1, wall.x2, wall.y2, {});
      const dd = Math.hypot(t.x - c.x, t.y - c.y);
      if (dd < sp.thick / 2 + rad(t)) {
        let nx = t.x - c.x, ny = t.y - c.y;
        if (dd < 1e-3) { nx = ax; ny = ay; } else { nx /= dd; ny /= dd; }
        if (tryHit(world, f, t, sp.dmg, nx, ny, sp.kb, 0.25, 'wall')) emit(world, { type: 'spellHit', who: f.side, dmg: sp.dmg });
      }
    }
  } else if (kind === 'seeker') {
    for (let i = 0; i < sp.count; i++) {
      const a = f.aim + (i - (sp.count - 1) / 2) * sp.spread;
      world.shots.push({ owner: f.side, team: f.team, x: f.x + Math.cos(a) * 26, y: f.y + Math.sin(a) * 26, ang: a, t: 0, id: world.nextShot++ });
    }
    emit(world, { type: 'seeker', who: f.side, x: f.x, y: f.y });
  } else if (kind === 'grasp') {
    const x1 = f.x + ax * 20, y1 = f.y + ay * 20;
    let x2 = x1 + ax * sp.length, y2 = y1 + ay * sp.length;
    const cut = wallCut(world, x1, y1, x2, y2);
    x2 = x1 + (x2 - x1) * cut;
    y2 = y1 + (y2 - y1) * cut;
    const c = closestOnSegment(foe.x, foe.y, x1, y1, x2, y2, {});
    let caught = false;
    if (foe.st !== 'dead' && !foe.hidden && Math.hypot(foe.x - c.x, foe.y - c.y) <= sp.width / 2 + rad(foe)) {
      if (tryHit(world, f, foe, sp.dmg, -ax, -ay, 0, sp.stun, 'grasp')) {
        caught = true;
        emit(world, { type: 'spellHit', who: f.side, dmg: sp.dmg });
        // Drag the foe to a spot just in front of the caster. Knockback decays
        // exponentially, so a push of D * decay travels about D in total.
        const tx = f.x + ax * (BODY_R + rad(foe) + 10), ty = f.y + ay * (BODY_R + rad(foe) + 10);
        const k = KNOCK_DECAY * Math.sqrt(foe.cloak.kbMul ?? 1);
        foe.kx = (tx - foe.x) * k;
        foe.ky = (ty - foe.y) * k;
        x2 = foe.x; y2 = foe.y;
      }
    }
    emit(world, { type: 'grasp', who: f.side, x1, y1, x2, y2, caught });
  } else if (kind === 'mend') {
    const before = f.hp;
    f.hp = Math.min(f.maxHp, f.hp + sp.heal);
    emit(world, { type: 'mend', who: f.side, x: f.x, y: f.y, amount: f.hp - before, r: sp.r });
    // The light spills over onto every ally close by.
    for (const o of world.fighters) {
      if (o === f || o.team !== f.team || o.st === 'dead' || o.mon || Math.hypot(o.x - f.x, o.y - f.y) > sp.r + rad(o)) continue;
      const was = o.hp;
      o.hp = Math.min(o.maxHp, o.hp + sp.allyHeal);
      emit(world, { type: 'mend', who: o.side, by: f.side, x: o.x, y: o.y, amount: o.hp - was, ally: true });
    }
  } else if (kind === 'dash') {
    f.st = 'dash';
    f.stT = 0;
    f.dashHit = false;
    f.rollDir.x = ax;
    f.rollDir.y = ay;
    emit(world, { type: 'dash', who: f.side, x: f.x, y: f.y, dx: ax, dy: ay });
  }
}

// act: { turn | aimAt, mf, mr | mx, my, attack, cast } (there is no roll)
// Minds steer with turn (rotate aim) and mf/mr (forward/right of their aim).
// Scripted partners and people may pass aimAt (absolute angle) and mx/my (world).
function control(world, f, act) {
  const dt = DT;
  f.stT += dt;
  if (f.rollCd > 0) f.rollCd -= dt;
  if (f.spellCd > 0) f.spellCd -= dt;
  if (f.iframes > 0) f.iframes -= dt;
  if (f.flash > 0) f.flash -= dt;
  if (f.st === 'dead') { f.vx = f.vy = 0; return; }
  act = abyssAct(f, act);
  f.spirit = Math.min(SPIRIT_MAX, f.spirit + SPIRIT_REGEN * (f.cloak.spiritRegen ?? 1) * (f.spiritBuff ?? 1) * (f.delve?.spiritRegen ?? 1) * dt);
  f.calmT += dt;
  if (f.swingDrag > 0) f.swingDrag -= dt;
  if (f.cloak.regen && f.calmT > f.cloak.regenAfter && f.hp < f.maxHp) f.hp = Math.min(f.maxHp, f.hp + f.cloak.regen * dt);

  // Turning speed depends on what the body is busy with.
  let turnMul = 1;
  if (f.st === 'attack') turnMul = f.atk.phase < 2 ? 0.25 : 0.6;
  else if (f.st === 'cast') turnMul = f.cast.phase === 0 ? 0.35 : 0.5;
  else if (f.st === 'hurt' || f.st === 'dash') turnMul = 0;
  const maxTurn = TURN_RATE * turnMul * dt;
  if (act.aimAt !== undefined) f.aim = wrapAngle(f.aim + clamp(angleDiff(act.aimAt, f.aim), -maxTurn, maxTurn));
  else f.aim = wrapAngle(f.aim + clamp(act.turn || 0, -1, 1) * maxTurn);

  // Intended movement in world space.
  let mx, my;
  if (act.mx !== undefined) { mx = act.mx; my = act.my; }
  else {
    const c = Math.cos(f.aim), s = Math.sin(f.aim);
    const a = clamp(act.mf || 0, -1, 1), b = clamp(act.mr || 0, -1, 1);
    mx = c * a - s * b;
    my = s * a + c * b;
  }
  const mm = Math.hypot(mx, my);
  if (mm > 1) { mx /= mm; my /= mm; }
  f.moveX = mx;
  f.moveY = my;

  // Swinging weighs a vessel down for a moment after the blow, too.
  const drag = f.swingDrag > 0 ? SWING_DRAG : 1;
  const speed = MOVE_SPEED * f.weapon.moveMul * (f.cloak.speedMul ?? 1) * (f.furySpeed ?? 1) * (f.abySpeed ?? 1) * (f.delve?.speed ?? 1) * drag;
  let vdx = 0, vdy = 0, steer = true;

  switch (f.st) {
    case 'hurt':
      f.stun -= dt;
      if (f.stun <= 0) { f.st = 'free'; f.stT = 0; }
      break;
    case 'free':
      vdx = mx * speed;
      vdy = my * speed;
      if (act.cast && spellReady(f)) startCast(world, f);
      else if (act.attack && !f.chakOut) startAttack(world, f);
      break;
    case 'attack': {
      const a = f.atk, step = f.weapon.combo[a.i];
      vdx = mx * speed * f.weapon.slowDuring * SWING_SLOW;
      vdy = my * speed * f.weapon.slowDuring * SWING_SLOW;
      f.swingDrag = SWING_DRAG_T;
      a.t += dt;
      // A drawn weapon (the bone longbow) holds its windup while the attack is held.
      if (a.phase === 0 && a.t >= step.windup && !(step.hold && act.attack && a.t < step.windup + step.hold)) {
        a.draw = step.hold ? clamp((a.t - step.windup) / step.hold, 0, 1) : 0;
        a.phase = 1;
        a.t = 0;
        f.kx += Math.cos(f.aim) * step.lunge;
        f.ky += Math.sin(f.aim) * step.lunge;
        emit(world, { type: 'swing', who: f.side, weapon: weaponArt(f.loadout.weapon), combo: a.i, last: a.i === f.weapon.combo.length - 1, spin: !!step.spin, x: f.x, y: f.y, aim: f.aim, ranged: !!f.weapon.ranged });
        if (f.weapon.special) weaponRelease(world, f, step);
      }
      if (a.phase === 1) {
        if (!a.hitDone) meleeCheck(world, f, step);
        if (a.t >= step.active) {
          if (!a.hitDone) { emit(world, { type: 'whiff', who: f.side }); afterWhiff(world, f); }
          a.phase = 2;
          a.t = 0;
        }
      } else if (a.phase === 2) {
        if (act.attack && a.i + 1 < f.weapon.combo.length) a.buffered = true;
        if (a.t >= step.recover) {
          if (a.buffered) {
            a.i += 1; a.phase = 0; a.t = 0; a.hitDone = false; a.buffered = false;
          } else {
            f.st = 'free';
            f.stT = 0;
          }
        }
      }
      break;
    }
    case 'cast': {
      const c = f.cast, sp = f.spell;
      vdx = mx * speed * 0.3;
      vdy = my * speed * 0.3;
      c.t += dt;
      if (c.phase === 0 && c.t >= sp.windup * (f.cloak.castMul ?? 1)) {
        c.phase = 1;
        c.t = 0;
        releaseSpell(world, f);
        if (f.st === 'dash') { steer = false; break; }
      } else if (c.phase === 1 && c.t >= sp.recover) {
        f.st = 'free';
        f.stT = 0;
        f.spellCd = sp.cd * (f.cloak.spellCd ?? 1);
      }
      break;
    }
    case 'dash': {
      steer = false;
      const sp = f.spell;
      f.vx = f.rollDir.x * sp.speed;
      f.vy = f.rollDir.y * sp.speed;
      const foe = enemies(world, f).find((o) => o.st !== 'dead' && !o.hidden && Math.hypot(o.x - f.x, o.y - f.y) < BODY_R * 1.3 + rad(o));
      if (!f.dashHit && foe) {
        f.dashHit = true;
        let nx = foe.x - f.x, ny = foe.y - f.y;
        const d = Math.hypot(nx, ny) || 1;
        nx = nx / d * 0.6 + f.rollDir.x * 0.4;
        ny = ny / d * 0.6 + f.rollDir.y * 0.4;
        if (tryHit(world, f, foe, sp.dmg, nx, ny, sp.kb, 0.25, 'dash')) emit(world, { type: 'spellHit', who: f.side, dmg: sp.dmg });
      }
      if (f.stT >= sp.dur) {
        f.st = 'free';
        f.stT = 0;
        f.spellCd = sp.cd * (f.cloak.spellCd ?? 1);
        f.vx *= 0.25;
        f.vy *= 0.25;
      }
      break;
    }
  }

  if (steer) {
    const dvx = vdx - f.vx, dvy = vdy - f.vy;
    // Glare ice (the glacier spell): almost no grip.
    const dm = Math.hypot(dvx, dvy), lim = ACCEL * (f.iceT > 0 ? SPELLS.glacier.grip : 1) * dt;
    if (dm > lim) { f.vx += dvx / dm * lim; f.vy += dvy / dm * lim; }
    else { f.vx = vdx; f.vy = vdy; }
  }
}

function meleeCheck(world, f, step) {
  if (step.quake && f.atk.t <= DT * 1.01) {
    emit(world, { type: 'quake', who: f.side, x: f.x + Math.cos(f.aim) * f.weapon.reach * 0.7, y: f.y + Math.sin(f.aim) * f.weapon.reach * 0.7, r: step.quake });
  }
  // The cleaver bites through everything in its arc at once.
  if (f.weapon.special === 'cleave') return cleaveCheck(world, f, step);
  // A swing lands on the first enemy it finds.
  for (const t of enemies(world, f)) {
    if (f.atk.hitDone) return;
    if (t.st !== 'dead' && !t.hidden) meleeOne(world, f, step, t);
  }
}

function cleaveCheck(world, f, step) {
  const caught = [];
  for (const t of enemies(world, f)) {
    if (t.st === 'dead' || t.hidden) continue;
    const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy);
    const off = Math.abs(angleDiff(Math.atan2(dy, dx), f.aim));
    if (!swingReaches(f, t, step.spin, d, off) || wallCut(world, f.x, f.y, t.x, t.y) < 1) continue;
    caught.push([t, dx / (d || 1), dy / (d || 1)]);
  }
  if (!caught.length) return;
  f.atk.hitDone = true;
  const mul = 1 + f.weapon.cleave.per * (caught.length - 1);
  if (caught.length > 1) emit(world, { type: 'cleave', who: f.side, x: f.x, y: f.y, n: caught.length });
  for (const [t, nx, ny] of caught) weaponHit(world, f, t, step.dmg * mul, nx, ny, step.kb, step.stun, 'melee');
}

// Bodies pushed together sit exactly rad(a) + rad(b) apart, and at that range
// the angle to the foe swings wildly with every sideways shuffle. A swing made
// while hugging the foe catches anything in the front half (plus a little),
// whatever the weapon's own arc.
const HUG_GAP = 14;
const HUG_ARC = Math.PI / 2 + 0.35;
export function swingReaches(f, t, spin, d, off, slack = 0) {
  if (d > f.weapon.reach + rad(t) + slack) return false;
  if (spin || off <= f.weapon.arc / 2 + slack / 24) return true;
  return d < rad(f) + rad(t) + HUG_GAP + slack && off <= HUG_ARC;
}

function meleeOne(world, f, step, t) {
  const w = f.weapon;
  const dx = t.x - f.x, dy = t.y - f.y;
  const d = Math.hypot(dx, dy);
  const off = Math.abs(angleDiff(Math.atan2(dy, dx), f.aim));
  let inArc = swingReaches(f, t, step.spin, d, off);
  let dmg = step.dmg, stun = step.stun, tip = false;
  if (!inArc && step.quake) {
    // The hammer finisher's shockwave catches anyone near the impact point.
    const ix = f.x + Math.cos(f.aim) * w.reach * 0.7, iy = f.y + Math.sin(f.aim) * w.reach * 0.7;
    if (Math.hypot(t.x - ix, t.y - iy) <= step.quake + rad(t)) { inArc = true; dmg = Math.round(step.dmg * 0.55); }
  }
  if (!inArc) return;
  if (wallCut(world, f.x, f.y, t.x, t.y) < 1) {
    f.atk.hitDone = true;
    emit(world, { type: 'clang', who: f.side, x: (f.x + t.x) / 2, y: (f.y + t.y) / 2 });
    return;
  }
  f.atk.hitDone = true;
  const nd = d || 1;
  if (w.special) ({ dmg, stun, tip } = swingDamage(world, f, step, t, d, dmg));
  if (weaponHit(world, f, t, dmg, dx / nd, dy / nd, step.kb, stun, 'melee') && w.special) afterSwingHit(world, f, step, t, dmg, tip);
}

function physics(world) {
  const dt = DT;
  const fs = world.fighters;
  const decay = Math.exp(-KNOCK_DECAY * dt);
  const c = { x: 0, y: 0, t: 0 };
  for (const f of fs) {
    f.px = f.x;
    f.py = f.y;
    // Dungeon mud and traps (slowMul), frost and tethers (arcana.js): walking only, never knockback.
    let sm = (f.slowMul ?? 1) * (f.slowT > 0 ? f.slowK : 1) * (f.venomN > 0 ? 1 - (f.venomSlow || 0) * f.venomN : 1) * (f.fieldSlow ?? 1);
    if (f.delve?.slowResist) sm += (1 - sm) * f.delve.slowResist;
    if (f.rootT > 0) sm = 0;
    const mx = (f.vx * sm + f.kx) * dt, my = (f.vy * sm + f.ky) * dt;
    if (world.terrain) {
      const next = world.terrain.move(f, mx, my, rad(f));
      if (Math.abs(next.x - f.x - mx) > 0.1) { f.vx = 0; f.kx = 0; }
      if (Math.abs(next.y - f.y - my) > 0.1) { f.vy = 0; f.ky = 0; }
      f.x = next.x; f.y = next.y;
    } else { f.x += mx; f.y += my; }
    const dec = f.iceT > 0 ? Math.exp(-KNOCK_DECAY * 0.3 * dt) : decay;
    f.kx *= dec;
    f.ky *= dec;
    const R = world.room;
    if (R) {
      // The edges of a dungeon room: rubble and roots nobody can cross.
      const r = rad(f), lx = R.hw - r, ly = R.hh - r;
      if (f.x < -lx || f.x > lx) { f.x = clamp(f.x, -lx, lx); f.bump = (f.bump || 0) + 1; f.slam = Math.max(f.slam || 0, Math.abs(f.kx)); if (f.vx * f.x > 0) f.vx = 0; if (f.kx * f.x > 0) f.kx *= -0.4; }
      if (f.y < -ly || f.y > ly) { f.y = clamp(f.y, -ly, ly); f.bump = (f.bump || 0) + 1; f.slam = Math.max(f.slam || 0, Math.abs(f.ky)); if (f.vy * f.y > 0) f.vy = 0; if (f.ky * f.y > 0) f.ky *= -0.4; }
    }
    // Trees (or crypt walls, or ice) at the edge of the clearing.
    const n = R ? 0 : fieldNorm(world, f.x, f.y);
    if (!R && n > EDGE_R) {
      const d = Math.hypot(f.x, f.y) || 1;
      const nx = f.x / d, ny = f.y / d;
      f.x *= EDGE_R / n;
      f.y *= EDGE_R / n;
      const vr = f.vx * nx + f.vy * ny, kr = f.kx * nx + f.ky * ny;
      if (kr > 0) f.slam = Math.max(f.slam || 0, kr);
      if (vr > 0) { f.vx -= vr * nx; f.vy -= vr * ny; }
      if (kr > 0) { f.kx -= kr * nx * 1.5; f.ky -= kr * ny * 1.5; }
    }
    // Standing stones in the clearing.
    for (const p of world.pillars || []) {
      const ox = f.x - p.x, oy = f.y - p.y, od = Math.hypot(ox, oy), min = p.r + rad(f);
      if (od >= min || f.air || f.phaseT > 0) continue;
      const nx = od > 1e-4 ? ox / od : 1, ny = od > 1e-4 ? oy / od : 0;
      f.x = p.x + nx * min;
      f.y = p.y + ny * min;
      const vn = f.vx * nx + f.vy * ny, kn = f.kx * nx + f.ky * ny;
      if (kn < 0) f.slam = Math.max(f.slam || 0, -kn);
      if (vn < 0) { f.vx -= vn * nx; f.vy -= vn * ny; }
      if (kn < 0) { f.kx -= kn * nx * 1.4; f.ky -= kn * ny * 1.4; }
      if (f.st === 'dash') f.stT = f.spell.dur;
    }
    // Ghosts, phased bodies and vessels allowed through a wall skip its displacement.
    if (!f.cloak.ghost && !(f.phaseT > 0)) for (const w of world.walls) {
      if (world.passableWall?.(f, w)) continue;
      closestOnSegment(f.x, f.y, w.x1, w.y1, w.x2, w.y2, c);
      const ox = f.x - c.x, oy = f.y - c.y;
      const od = Math.hypot(ox, oy), min = w.thick / 2 + rad(f);
      if (od < min) {
        const nx = od > 1e-4 ? ox / od : -(w.y2 - w.y1) / w.len, ny = od > 1e-4 ? oy / od : (w.x2 - w.x1) / w.len;
        const x = c.x + nx * min, y = c.y + ny * min;
        if (world.terrain && world.terrain.cut(f.x, f.y, x, y, rad(f)) < 1) continue;
        f.x = x;
        f.y = y;
        const vn = f.vx * nx + f.vy * ny, kn = f.kx * nx + f.ky * ny;
        if (kn < 0) f.slam = Math.max(f.slam || 0, -kn);
        if (vn < 0) { f.vx -= vn * nx; f.vy -= vn * ny; }
        if (kn < 0) { f.kx -= kn * nx; f.ky -= kn * ny; }
        if (f.st === 'dash') { f.stT = f.spell.dur; }
      }
    }
  }
  // Bodies push each other unless one of them is dashing through.
  const solid = (f) => f.st !== 'dead' && f.st !== 'dash' && !f.hidden && !f.air && !f.cloak.ghost && !(f.phaseT > 0);
  world.indexBodies?.();
  for (const a of fs) {
    if (!solid(a)) continue;
    const candidates = world.nearby?.(a.x, a.y, rad(a) + 100) || fs;
    for (const b of candidates) {
      if (b.side <= a.side || !solid(b)) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy), min = rad(a) + rad(b);
      if (d >= min || d <= 1e-4 || world.skipBodyContact?.(a, b)) continue;
      // Heavier bodies (bigger radius) give way less.
      const ma = a.mass ?? 1, mb = b.mass ?? 1, ka = mb / (ma + mb), kb = ma / (ma + mb);
      const push = min - d, nx = dx / d, ny = dy / d;
      const tx = a.x - nx * push * ka, ty = a.y - ny * push * ka;
      if (!world.terrain?.blocked(tx, ty, rad(a))) { a.x = tx; a.y = ty; }
      const ux = b.x + nx * push * kb, uy = b.y + ny * push * kb;
      if (!world.terrain?.blocked(ux, uy, rad(b))) { b.x = ux; b.y = uy; }
    }
  }
}

function hazards(world) {
  for (let i = world.hazards.length - 1; i >= 0; i--) {
    const h = world.hazards[i];
    h.t += DT;
    if (h.t >= h.delay) {
      world.hazards.splice(i, 1);
      emit(world, { type: 'bloomErupt', who: h.owner, x: h.x, y: h.y, r: h.r });
      const src = world.fighters[h.owner];
      for (const t of enemies(world, src)) {
        const dx = t.x - h.x, dy = t.y - h.y, d = Math.hypot(dx, dy);
        if (d <= h.r + rad(t) * 0.5 && t.st !== 'dead' && !t.hidden) {
          const sp = SPELLS.bloom;
          const nx = d > 1 ? dx / d : 1, ny = d > 1 ? dy / d : 0;
          if (tryHit(world, src, t, sp.dmg, nx, ny, sp.kb, 0.35, 'bloom')) emit(world, { type: 'spellHit', who: h.owner, dmg: sp.dmg });
        }
      }
    }
  }
  for (let i = world.walls.length - 1; i >= 0; i--) {
    const w = world.walls[i];
    w.t += DT;
    if (w.t >= w.life) {
      world.walls.splice(i, 1);
      emit(world, { type: 'wallFall', x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2, id: w.id });
    }
  }
}

// Seeker wisps drift forward and curve toward the foe of whoever cast them.
function shots(world) {
  const sp = SPELLS.seeker;
  for (let i = world.shots.length - 1; i >= 0; i--) {
    const s = world.shots[i];
    const src = world.fighters[s.owner];
    const t = foeOf(world, src);
    s.t += DT;
    if (t.st !== 'dead' && !t.hidden) {
      const want = Math.atan2(t.y - s.y, t.x - s.x);
      s.ang = wrapAngle(s.ang + clamp(angleDiff(want, s.ang), -sp.turn * DT, sp.turn * DT));
    }
    const nx = s.x + Math.cos(s.ang) * sp.speed * DT, ny = s.y + Math.sin(s.ang) * sp.speed * DT;
    let pop = s.t >= sp.life || outOfBounds(world, nx, ny) || wallCut(world, s.x, s.y, nx, ny) < 1;
    s.x = nx;
    s.y = ny;
    const struck = pop ? null : enemies(world, src).find((o) => o.st !== 'dead' && !o.hidden && Math.hypot(o.x - s.x, o.y - s.y) < rad(o) + sp.radius);
    if (struck) {
      pop = true;
      const t = struck;
      if (tryHit(world, src, t, sp.dmg, Math.cos(s.ang), Math.sin(s.ang), sp.kb, 0.12, 'seeker')) emit(world, { type: 'spellHit', who: s.owner, dmg: sp.dmg });
    }
    if (pop) {
      world.shots.splice(i, 1);
      emit(world, { type: 'shotPop', who: s.owner, x: s.x, y: s.y, id: s.id });
    }
  }
}

function ring(world) {
  const r = world.ring;
  if (r) {
    const k = clamp((world.time - r.start) / Math.max(1e-3, r.end - r.start), 0, 1);
    world.borderR = r.from + (r.to - r.from) * k;
  }
  for (const f of inTurn(world)) {
    if (f.st === 'dead') continue;
    if (fieldNorm(world, f.x, f.y) > world.borderR) {
      f.burnT += DT;
      while (f.burnT >= 0.25 && f.st !== 'dead') {
        f.burnT -= 0.25;
        // The nocturne cloak is mended by the dark instead.
        if (f.cloak.nocturne) { f.hp = Math.min(f.maxHp, f.hp + world.burnDps * 0.25 * f.cloak.nocturne.heal); continue; }
        applyDamage(world, f, null, (world.burnDps * 0.25) * (f.delve?.darkGuard ?? 1), 0, 0, 0, 0, 'burn');
      }
    } else {
      f.burnT = Math.max(0, f.burnT - DT);
    }
  }
}

// Advance one 1/60 s step. actions[i] steers fighter i.
export function step(world, actions) {
  world.events.length = 0;
  world.stop = 0;
  const ext = world.ext;
  for (const f of inTurn(world)) {
    if (world.delveFighting) delveRegen(f);
    if (f.mon && ext) ext.control(world, f);
    else control(world, f, actions[f.side] || {});
  }
  if (ext) ext.before(world);
  cloakTick(world);
  physics(world);
  hazards(world);
  shots(world);
  updateArcana(world);
  tickStatuses(world);
  if (world.fieldTraps?.length) updateField(world);
  if (ext) ext.update(world);
  ring(world);
  world.tick += 1;
  world.time += DT;
  return world.events;
}

export function isThreatening(f) {
  return (f.st === 'attack' && f.atk.phase < 2) || (f.st === 'cast' && f.cast.phase === 0) || f.st === 'dash';
}
