// Runs monsters and everything they leave in the world: projectiles, marked
// strikes, shockwaves, beams, lingering pools, traps and pickups. It plugs
// into the fight simulation through world.ext, so vessels' minds fight
// monsters with exactly the same rules they fight each other with.
//
// Monsters are ordinary fighters (team 1) with a `mon` record. While a
// monster winds up or strikes it reports st = 'attack' with atk.phase 0/1/2,
// which is what a vessel's mind already reads as "the foe is swinging".
// Every telegraph also goes into world.dangers, which the mind senses as
// "danger is ahead / to the right / close". There is no dodging: the only way
// to avoid a hit is to not be where it lands.

import { DT, BODY_R, KNOCK_DECAY } from './constants.js';
import {
  makeFighter, applyDamage, tryHit, enemies, rad, wrapAngle, angleDiff, closestOnSegment,
  clampToBounds, outOfBounds, wallCut,
} from './sim.js';
import { ALL } from './bestiary.js';

const TAU = Math.PI * 2;
// What traps do to a vessel. They hit monsters harder, so luring them in pays.
const TRAP = { spikes: 6, vent: 2.5, blade: 6, rune: 7, brambles: 2 };
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const tmp = { x: 0, y: 0, t: 0 };

function emit(world, e) { world.events.push(e); }

// ---------------------------------------------------------------- setup

export function initDungeonWorld(world, scale) {
  world.bolts = [];
  world.strikes = [];
  world.tells = [];
  world.waves = [];
  world.beams = [];
  world.zones = [];
  world.lobs = [];
  world.traps = world.traps || [];
  world.props = world.props || [];
  world.pickups = [];
  world.dangers = [];
  world.nextId = 1;
  world.scale = scale || { hp: 1, dmg: 1 };
  world.manualEnd = true;
  world.ext = EXT;
}

// Builds a monster fighter and adds it to the world. It appears after `delay`.
export function spawnMonster(world, type, x, y, delay = 0.9, extra = {}) {
  const def = ALL[type];
  if (!def) return null;
  // `size` also widens what can hit it, and `tough` multiplies its health.
  const { size = 1, tough = 1 } = extra;
  const p = clampToBounds(world, x, y, def.r * size + 6);
  const side = world.allocateSide?.() ?? world.fighters.length;
  const sc = world.scale;
  const effects = world.delveEnemy;
  delay *= effects?.spawnTime ?? 1;
  const hpMul = (def.boss ? sc.bossHp ?? sc.hp : sc.hp) * (effects?.health ?? 1) * tough;
  const f = makeFighter(side, { name: def.name, team: 1, hp: Math.round(def.hp * hpMul), loadout: { weapon: 'sword', spell: 'blast', cloak: 'none' } }, p.x, p.y, Math.PI / 2);
  f.loadout = { weapon: 'sword', spell: 'none', cloak: 'none' };
  f.delve = effects;
  f.r = def.r * size;
  f.mass = (def.mass ?? Math.max(0.6, (def.r / 18) ** 2)) * size;
  f.cloak = { name: '', kbMul: def.kbMul ?? 1, stunMul: def.stunMul ?? 1 };
  const reach = Math.max(50, ...def.attacks.filter((a) => a.kind === 'bite').map((a) => a.reach + a.lunge * 0.15));
  f.weapon = { reach, arc: 2, combo: [{ windup: 0.4, active: 0.1, recover: 0.4, dmg: 8, kb: 100, lunge: 0, stun: 0.1 }], moveMul: 1, slowDuring: 1 };
  f.spirit = 0;
  f.hidden = delay > 0;
  f.look = null;
  f.mon = {
    type, def, boss: !!def.boss,
    move: null, mt: 0, mp: 0, data: null, cd: {},
    think: 0.5 + world.rng.next() * 0.8, target: -1, retarget: 0,
    spawnT: delay, phase: 0, pace: sc.pace || 1, roar: 0,
    wander: world.rng.range(0, TAU), wanderT: 0, hopT: world.rng.range(0, 0.6), hop: 0,
    trailT: 0, onHitCd: 0, lurking: !!def.lurks && !extra.asleep, lurkT: 0, orbitDir: world.rng.chance(0.5) ? 1 : -1,
    dead: false, ...extra,
  };
  world.fighters.push(f);
  emit(world, { type: 'summon', who: side, x: f.x, y: f.y, r: f.r, delay, boss: !!def.boss, lurk: !!def.lurks });
  return f;
}

const vesselsOf = (world) => world.fighters.filter((f) => !f.mon);
const liveVessels = (world) => world.fighters.filter((f) => !f.mon && f.st !== 'dead');
const areaTargets = (world, f) => world.nearby
  ? world.nearby(f.x, f.y, f.mon.boss ? 650 : 485).filter((v) => !v.mon && v.st !== 'dead' && !world.safeVessel?.(v))
  : liveVessels(world);
export const liveMonsters = (world) => world.fighters.filter((f) => f.mon && f.st !== 'dead');

// ---------------------------------------------------------------- shared shapes

function nextId(world) { return world.nextId++; }

function fireBolt(world, f, ang, a, x = f.x + Math.cos(ang) * (rad(f) + 6), y = f.y + Math.sin(ang) * (rad(f) + 6)) {
  world.bolts.push({
    id: nextId(world), x, y, ang, speed: a.speed * (f.delve?.boltSpeed ?? 1), turn: a.turn || 0, r: (a.size || 8) * (f.delve?.boltSize ?? 1),
    dmg: a.dmg * world.scale.dmg, kb: a.kb ?? 120, life: a.life || 3, t: 0, team: f.team, owner: f.side, look: a.look || 'orb',
    popAtRange: a.popAtRange,
  });
}

function ringOfBolts(world, f, n, offset, a) {
  for (let i = 0; i < n; i++) fireBolt(world, f, offset + (i / n) * TAU, a);
}

export function addStrike(world, s) {
  const st = { id: nextId(world), t: 0, shape: 'circle', team: 1, kb: 200, stun: 0.25, look: 'dust', ...s };
  if (st.dmg) st.dmg *= world.scale.dmg;
  world.strikes.push(st);
  return st;
}

function addTell(world, f, t) {
  const tell = { id: nextId(world), owner: f.side, team: f.team, ...t };
  world.tells.push(tell);
  return tell;
}
function clearTells(world, f) {
  for (let i = world.tells.length - 1; i >= 0; i--) if (world.tells[i].owner === f.side) world.tells.splice(i, 1);
}

function addWave(world, f, x, y, a) {
  const startR = rad(f) * 0.6;
  world.waves.push({ id: nextId(world), x, y, r: startR, startR, speed: a.speed, maxR: a.maxR, width: a.width || 26, dmg: a.dmg * world.scale.dmg, kb: a.kb ?? 240, team: f.team, owner: f.side, hit: new Set(), look: a.look || 'dust' });
  emit(world, { type: 'waveStart', x, y, look: a.look || 'dust' });
}

function addZone(world, z) {
  const life = z.life * (world.delveEnemy?.zoneLife ?? 1);
  world.zones.push({ id: nextId(world), t: 0, tickT: 0, team: 1, slow: 1, dps: 0, ...z, life });
}

// Damage from a monster's attack to one vessel.
function hitTarget(world, f, t, dmg, dx, dy, kb, stun, kind = 'mon') {
  const d = Math.hypot(dx, dy) || 1;
  return tryHit(world, f, t, dmg, dx / d, dy / d, kb, stun, kind);
}

function inCircle(t, x, y, r) { return Math.hypot(t.x - x, t.y - y) <= r + rad(t) * 0.6; }
function nearLine(t, x1, y1, x2, y2, w) {
  closestOnSegment(t.x, t.y, x1, y1, x2, y2, tmp);
  return Math.hypot(t.x - tmp.x, t.y - tmp.y) <= w / 2 + rad(t) * 0.8;
}

// Who a strike may hurt: monsters hurt vessels, traps (team -1) hurt everyone.
function victims(world, team) {
  return world.fighters.filter((o) => o.st !== 'dead' && !o.hidden && !o.air && (team < 0 || o.team !== team));
}

// ---------------------------------------------------------------- a player as the boss

// A player can steer a boss through `mon.pilot`: { mx, my, target, want,
// wantUntil, at }. The boss keeps its own windups, cooldowns and pauses. When
// the player has been still for a while, it fights on its own.
export const PILOT_IDLE = 5;
const PILOT_SPEED = 70; // even a rooted boss can creep along
const piloted = (world, m) => !!m.pilot && world.time - m.pilot.at < PILOT_IDLE;

function pilotAttack(world, f, m, t) {
  const p = m.pilot;
  if (!p.want || world.time > p.wantUntil || !t) return null;
  const a = attacksNow(m).find((x) => x.id === p.want);
  return a && inReach(f, a, t) && (m.cd[a.id] || 0) <= 0 ? a : null;
}

const reachOf = (f, t) => Math.hypot(t.x - f.x, t.y - f.y) - rad(t);
export const inReach = (f, a, t) => reachOf(f, t) >= a.range[0] && reachOf(f, t) <= a.range[1];

// ---------------------------------------------------------------- monster brain

function pickTarget(world, f, m) {
  const vs = areaTargets(world, f);
  if (!vs.length) return null;
  if (piloted(world, m)) {
    const aim = vs.find((v) => v.side === m.pilot.target);
    if (aim) { m.target = aim.side; return aim; }
  }
  const cur = world.fighters[m.target];
  m.retarget -= DT;
  if (cur && !cur.mon && cur.st !== 'dead' && m.retarget > 0 && (!world.nearby || vs.includes(cur))) return cur;
  m.retarget = 1.6 + world.rng.next() * 1.4;
  let best = vs[0], bd = Infinity;
  for (const v of vs) {
    // Bosses spread their attention around the party.
    const d = Math.hypot(v.x - f.x, v.y - f.y) * (m.boss ? 0.6 + world.rng.next() * 0.8 : 1);
    if (d < bd) { bd = d; best = v; }
  }
  m.target = best.side;
  return best;
}

function turnTo(f, ang, rate) {
  f.aim = wrapAngle(f.aim + clamp(angleDiff(ang, f.aim), -rate * DT, rate * DT));
}

function steer(f, vx, vy, k = 8) {
  const a = Math.min(1, DT * k);
  f.vx += (vx - f.vx) * a;
  f.vy += (vy - f.vy) * a;
}

function roamingSpeed(world, f) {
  const packHaste = world.enemyFallen ? f.delve?.allyDeathSpeed ?? 1 : 1;
  return (f.delve?.speed ?? 1) * packHaste;
}

function locomote(world, f, m, t) {
  const def = m.def;
  if (piloted(world, m)) {
    const { mx, my } = m.pilot;
    const pace = Math.max(PILOT_SPEED, def.speed) * m.pace * roamingSpeed(world, f);
    steer(f, mx * pace, my * pace);
    f.moveX = mx; f.moveY = my;
    return;
  }
  const speed = def.speed * m.pace * roamingSpeed(world, f);
  let dvx = 0, dvy = 0;
  if (speed <= 0 || !t) {
    const home = !t && (m.patrol?.[m.post] ?? m.home);
    const x = home ? home.x - f.x : 0, y = home ? home.y - f.y : 0;
    const d = Math.hypot(x, y);
    if (d > 42) {
      steer(f, x / d * speed * (m.patrol ? 0.67 : 0.5), y / d * speed * (m.patrol ? 0.67 : 0.5));
      turnTo(f, Math.atan2(y, x), 3.2);
    } else {
      if (m.patrol && !t) m.post = (m.post + 1) % m.patrol.length;
      steer(f, 0, 0);
    }
    return;
  }
  const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy) || 1;
  const ux = dx / d, uy = dy / d, px = -uy * m.orbitDir, py = ux * m.orbitDir;
  const keep = def.keep + rad(t);
  switch (def.move) {
    case 'chase':
      if (d > keep) { dvx = ux; dvy = uy; } else { dvx = px * 0.3; dvy = py * 0.3; }
      break;
    case 'swarm': {
      m.wanderT -= DT;
      if (m.wanderT <= 0) { m.wanderT = 0.3 + world.rng.next() * 0.4; m.wander = world.rng.range(-0.9, 0.9); }
      const a = Math.atan2(dy, dx) + m.wander * clamp(d / 200, 0, 1);
      dvx = Math.cos(a); dvy = Math.sin(a);
      if (d < keep) { dvx *= 0.2; dvy *= 0.2; }
      break;
    }
    case 'kite':
      if (d < keep * 0.75) { dvx = -ux + px * 0.4; dvy = -uy + py * 0.4; }
      else if (d > keep * 1.25) { dvx = ux; dvy = uy; }
      else { dvx = px * 0.55; dvy = py * 0.55; }
      break;
    case 'orbit': {
      const radial = clamp((d - keep) / 120, -1, 1);
      dvx = px * 0.85 + ux * radial; dvy = py * 0.85 + uy * radial;
      break;
    }
    case 'wander': {
      m.wanderT -= DT;
      if (m.wanderT <= 0) { m.wanderT = 1 + world.rng.next() * 1.5; m.wander = Math.atan2(dy, dx) + world.rng.range(-1.6, 1.6); }
      dvx = Math.cos(m.wander) * 0.7; dvy = Math.sin(m.wander) * 0.7;
      break;
    }
    case 'hop': {
      m.hopT -= DT;
      if (m.hopT <= 0 && d > keep * 0.6) {
        m.hopT = 0.62 + world.rng.next() * 0.3;
        const a = Math.atan2(dy, dx) + world.rng.range(-0.35, 0.35);
        const dist = Math.min(d - keep * 0.5, speed * 0.42);
        f.kx += Math.cos(a) * dist * KNOCK_DECAY;
        f.ky += Math.sin(a) * dist * KNOCK_DECAY;
        m.hop = 0.32;
        emit(world, { type: 'hop', who: f.side, x: f.x, y: f.y });
      }
      steer(f, 0, 0);
      return;
    }
    default: steer(f, 0, 0); return;
  }
  // Outdoor packs stay near their encounter instead of kiting across the map.
  if (m.home || world.encounter) {
    const spot = m.home || world.encounter;
    const x = spot.x - f.x, y = spot.y - f.y;
    const d = Math.hypot(x, y);
    const leash = clamp((d - spot.radius * 0.78) / (spot.radius * 0.24), 0, 2.3);
    if (leash > 0) { dvx += x / d * leash; dvy += y / d * leash; }
  }
  // Keep off the very edges of the room so it does not grind along them.
  const R = world.room;
  if (R) {
    const mx = R.hw - rad(f) - 40, my = R.hh - rad(f) - 40;
    if (f.x > mx) dvx -= (f.x - mx) / 40; if (f.x < -mx) dvx += (-mx - f.x) / 40;
    if (f.y > my) dvy -= (f.y - my) / 40; if (f.y < -my) dvy += (-my - f.y) / 40;
  }
  const mm = Math.hypot(dvx, dvy);
  if (mm > 1) { dvx /= mm; dvy /= mm; }
  steer(f, dvx * speed, dvy * speed);
  f.moveX = dvx; f.moveY = dvy;
}

function attacksNow(m) {
  const def = m.def;
  if (!def.phases) return def.attacks;
  const ids = def.phases[m.phase].attacks;
  return def.attacks.filter((a) => ids.includes(a.id));
}

function chooseAttack(world, f, m, t) {
  if (!t) return null;
  const d = Math.hypot(t.x - f.x, t.y - f.y) - rad(t);
  const ready = attacksNow(m).filter((a) => (m.cd[a.id] || 0) <= 0 && d >= a.range[0] && d <= a.range[1]);
  // Avoid repeating the last attack when there is anything else to do.
  const fresh = ready.filter((a) => a.id !== m.lastId);
  const list = fresh.length ? fresh : ready;
  if (!list.length) return null;
  let total = 0;
  for (const a of list) total += a.weight;
  let r = world.rng.next() * total;
  for (const a of list) { r -= a.weight; if (r <= 0) return a; }
  return list[list.length - 1];
}

const dur = (m, v) => v / m.pace;

function startMove(world, f, m, a, t) {
  m.move = a;
  m.mt = 0;
  m.mp = 0;
  m.lastId = a.id;
  m.data = { hit: new Set(), left: (a.repeat || 1) - 1, ticks: 0, combo: (a.combo || 1) - 1 };
  f.st = 'attack';
  f.stT = 0;
  f.atk.phase = 0;
  f.atk.t = 0;
  if (t) f.aim = Math.atan2(t.y - f.y, t.x - f.x);
  beginWindup(world, f, m, a, t);
  emit(world, { type: 'windup', who: f.side, id: a.id, kind: a.kind, x: f.x, y: f.y, boss: m.boss });
}

// Telegraphs that show during a windup.
function beginWindup(world, f, m, a, t) {
  const D = m.data;
  const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
  switch (a.kind) {
    case 'charge':
      D.tell = addTell(world, f, { shape: 'line', x: f.x, y: f.y, x2: f.x + ax * a.dist, y2: f.y + ay * a.dist, w: rad(f) * 2, k: 0.8, look: 'charge' });
      break;
    case 'tongue':
      D.tell = addTell(world, f, { shape: 'line', x: f.x, y: f.y, x2: f.x + ax * a.len, y2: f.y + ay * a.len, w: a.width, k: 0.7, look: 'tongue' });
      break;
    case 'lance':
      D.tell = addTell(world, f, { shape: 'line', x: f.x, y: f.y, x2: f.x + ax * a.len, y2: f.y + ay * a.len, w: a.width, k: 0.9, look: 'lance' });
      break;
    case 'beam':
      D.tells = [];
      for (let k = 0; k < a.arms; k++) D.tells.push(addTell(world, f, { shape: 'line', x: f.x, y: f.y, x2: f.x, y2: f.y, w: a.width, k: 0.6, look: 'beam' }));
      break;
    case 'bolt':
      if (a.tell) D.tell = addTell(world, f, { shape: 'line', x: f.x, y: f.y, x2: f.x + ax * a.tell, y2: f.y + ay * a.tell, w: 10, k: 0.6, look: 'aim' });
      break;
    case 'slam': {
      const x = f.x + ax * a.at, y = f.y + ay * a.at;
      D.strike = addStrike(world, { x, y, r: a.r, delay: dur(m, a.windup), dmg: a.dmg, kb: a.kb, stun: a.stun, team: f.team, owner: f.side, look: a.look, ring: a.ring, follow: a.at ? null : f.side });
      break;
    }
    case 'leap': {
      let tx = t ? t.x + (t.vx || 0) * (a.lead || 0.25) : f.x, ty = t ? t.y + (t.vy || 0) * (a.lead || 0.25) : f.y;
      const dx = tx - f.x, dy = ty - f.y, d = Math.hypot(dx, dy) || 1;
      if (d > a.dist) { tx = f.x + dx / d * a.dist; ty = f.y + dy / d * a.dist; }
      const p = clampToBounds(world, tx, ty, rad(f) + 4);
      D.from = { x: f.x, y: f.y };
      D.to = p;
      D.strike = addStrike(world, { x: p.x, y: p.y, r: a.r, delay: dur(m, a.windup) + dur(m, a.active), dmg: a.dmg, kb: a.kb, stun: a.stun, team: f.team, owner: f.side, look: a.look || 'dust', ring: a.ring });
      break;
    }
    case 'explode':
      D.strike = addStrike(world, { x: f.x, y: f.y, r: a.r, delay: dur(m, a.windup), dmg: a.dmg, kb: a.kb, stun: a.stun, team: f.team, owner: f.side, look: 'fire', follow: f.side, blast: true });
      break;
  }
}

function updateWindup(world, f, m, a, t) {
  const D = m.data;
  // Most attacks keep turning toward their target while they wind up.
  if (t && a.kind !== 'explode') turnTo(f, Math.atan2(t.y - f.y, t.x - f.x), a.track ?? (m.boss ? 1.8 : 2.4));
  const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
  if (D.tell) {
    const len = a.kind === 'charge' ? a.dist : a.kind === 'bolt' ? a.tell : a.len;
    const p = clampSegment(world, f.x, f.y, ax, ay, len);
    Object.assign(D.tell, { x: f.x, y: f.y, x2: p.x, y2: p.y, k: 0.5 + 0.5 * clamp(m.mt / dur(m, a.windup), 0, 1) });
  }
  if (D.tells) D.tells.forEach((tl, k) => {
    const ang = f.aim + (k / a.arms) * TAU;
    Object.assign(tl, { x: f.x, y: f.y, x2: f.x + Math.cos(ang) * a.len, y2: f.y + Math.sin(ang) * a.len });
  });
  if (a.kind === 'slam' && D.strike && a.at) { D.strike.x = f.x + ax * a.at; D.strike.y = f.y + ay * a.at; }
  steer(f, 0, 0, 10);
}

// Where a line from (x, y) along (ax, ay) leaves the room.
function clampSegment(world, x, y, ax, ay, len) {
  let L = len;
  const R = world.room;
  if (R) {
    if (ax > 1e-6) L = Math.min(L, (R.hw - x) / ax); else if (ax < -1e-6) L = Math.min(L, (-R.hw - x) / ax);
    if (ay > 1e-6) L = Math.min(L, (R.hh - y) / ay); else if (ay < -1e-6) L = Math.min(L, (-R.hh - y) / ay);
  }
  L = Math.max(0, L);
  return { x: x + ax * L, y: y + ay * L, len: L };
}

function activeDur(m, a) {
  let d = a.active;
  if (a.kind === 'nova') d = Math.max(d, (a.waves - 1) * a.gap + 0.05);
  if (a.kind === 'bolt') d = Math.max(d, (a.burst - 1) * a.gap + 0.05);
  if (a.kind === 'wave') d = Math.max(d, ((a.repeat || 1) - 1) * (a.gap || 0.5) + 0.05);
  if (a.kind === 'charge') d = a.dist / a.speed + 0.05;
  return dur(m, d);
}

// The moment the windup ends.
function release(world, f, m, a, t) {
  const D = m.data;
  const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
  if (D.tell && a.kind !== 'charge') { removeTell(world, D.tell); D.tell = null; }
  if (D.tells) { for (const tl of D.tells) removeTell(world, tl); D.tells = null; }
  switch (a.kind) {
    case 'bite':
      f.kx += ax * a.lunge;
      f.ky += ay * a.lunge;
      emit(world, { type: 'bite', who: f.side, x: f.x, y: f.y, aim: f.aim, reach: a.reach, arc: a.arc, boss: m.boss });
      break;
    case 'charge':
      if (D.tell) D.tell.k = 1;
      D.dir = { x: ax, y: ay };
      f.bump = 0;
      emit(world, { type: 'charge', who: f.side, x: f.x, y: f.y, dx: ax, dy: ay });
      break;
    case 'leap':
      f.air = true;
      f.hidden = true;
      emit(world, { type: 'leap', who: f.side, x: f.x, y: f.y });
      break;
    case 'bolt':
      D.shots = 0;
      shootBolts(world, f, m, a, t);
      break;
    case 'lob': {
      const vs = areaTargets(world, f);
      for (let i = 0; i < a.count; i++) {
        const tt = a.count > 1 && vs.length ? vs[i % vs.length] : t;
        let x = tt ? tt.x + (tt.vx || 0) * 0.35 : f.x + ax * 200, y = tt ? tt.y + (tt.vy || 0) * 0.35 : f.y + ay * 200;
        if (a.scatter) { const ang = world.rng.range(0, TAU), r = Math.sqrt(world.rng.next()) * a.scatter; x += Math.cos(ang) * r; y += Math.sin(ang) * r; }
        const p = clampToBounds(world, x, y, 20);
        const flight = a.flight * (0.85 + world.rng.next() * 0.3);
        addStrike(world, { x: p.x, y: p.y, r: a.r, delay: flight, dmg: a.dmg, kb: a.kb, stun: 0.2, team: f.team, owner: f.side, look: a.look, pool: a.pool });
        world.lobs.push({ id: nextId(world), x0: f.x, y0: f.y, x1: p.x, y1: p.y, t: 0, dur: flight, look: a.look, h: 120 + Math.hypot(p.x - f.x, p.y - f.y) * 0.25 });
      }
      emit(world, { type: 'lob', who: f.side, x: f.x, y: f.y });
      break;
    }
    case 'nova':
      D.waves = 0;
      ringOfBolts(world, f, a.count, f.aim, a);
      D.waves = 1;
      emit(world, { type: 'nova', who: f.side, x: f.x, y: f.y, look: a.look });
      break;
    case 'spiral':
      D.ang = f.aim;
      D.emitT = 0;
      emit(world, { type: 'nova', who: f.side, x: f.x, y: f.y, look: a.look });
      break;
    case 'slam':
      emit(world, { type: 'slamSwing', who: f.side, x: f.x, y: f.y, boss: m.boss });
      break;
    case 'wave':
      addWave(world, f, f.x, f.y, a);
      D.waves = 1;
      break;
    case 'spikes': {
      const n = a.dirs;
      for (let k = 0; k < n; k++) {
        const base = n === 1 || a.fan ? f.aim + (n > 1 ? (k - (n - 1) / 2) * a.fan : 0) : f.aim + (k / n) * TAU;
        const ux = Math.cos(base), uy = Math.sin(base);
        for (let i = 1; i <= a.n; i++) {
          const x = f.x + ux * (rad(f) * 0.6 + a.gap * i), y = f.y + uy * (rad(f) * 0.6 + a.gap * i);
          if (outOfBounds(world, x, y, -10)) break;
          addStrike(world, { x, y, r: a.r, delay: 0.32 + i * a.step, dmg: a.dmg, kb: a.kb, stun: a.stun, team: f.team, owner: f.side, look: a.look, dir: base });
        }
      }
      emit(world, { type: 'slamSwing', who: f.side, x: f.x, y: f.y, boss: m.boss });
      break;
    }
    case 'rain': {
      const vs = areaTargets(world, f);
      const spots = [];
      if (a.perTarget) for (const v of vs) for (let i = 0; i < a.count; i++) spots.push(v);
      else for (let i = 0; i < a.count; i++) spots.push(vs.length ? vs[world.rng.int(vs.length)] : null);
      spots.forEach((v, i) => {
        let x = v ? v.x + (v.vx || 0) * 0.3 : f.x + world.rng.range(-300, 300);
        let y = v ? v.y + (v.vy || 0) * 0.3 : f.y + world.rng.range(-200, 200);
        const ang = world.rng.range(0, TAU), r = Math.sqrt(world.rng.next()) * a.scatter * (i === 0 ? 0.3 : 1);
        x += Math.cos(ang) * r; y += Math.sin(ang) * r;
        const p = clampToBounds(world, x, y, 20);
        addStrike(world, { x: p.x, y: p.y, r: a.r, delay: a.delay + i * a.stagger, dmg: a.dmg, kb: a.kb, stun: a.stun, team: f.team, owner: f.side, look: a.look });
      });
      emit(world, { type: 'chant', who: f.side, x: f.x, y: f.y });
      break;
    }
    case 'beam':
      world.beams.push({ id: nextId(world), owner: f.side, team: f.team, ang: f.aim, arms: a.arms, sweep: a.sweep * (world.rng.chance(0.5) ? 1 : -1), len: a.len, width: a.width, dmg: a.dmg * world.scale.dmg, tick: a.tick, kb: a.kb, t: 0, dur: activeDur(m, a), timers: new Map(), look: a.look || 'ray' });
      emit(world, { type: 'beam', who: f.side, x: f.x, y: f.y });
      break;
    case 'zone':
      if (t) addZone(world, { x: t.x, y: t.y, r: a.r, life: a.life, dps: a.dps * world.scale.dmg, slow: a.slow, team: f.team, look: a.look, follow: a.follow ? { who: t.side, speed: a.follow } : null });
      emit(world, { type: 'chant', who: f.side, x: f.x, y: f.y });
      break;
    case 'summon': {
      if (world.blockMonsterReinforcements?.(f)) break;
      const alive = liveMonsters(world).filter((o) => o.mon.type === a.type).length;
      const n = Math.max(0, Math.min(a.count, a.max - alive));
      for (let i = 0; i < n; i++) {
        const ang = f.aim + Math.PI + (i - (n - 1) / 2) * 0.9;
        spawnMonster(world, a.type, f.x + Math.cos(ang) * (rad(f) + a.dist), f.y + Math.sin(ang) * (rad(f) + a.dist), 0.9);
      }
      emit(world, { type: 'chant', who: f.side, x: f.x, y: f.y, summon: true });
      break;
    }
    case 'burrow':
      f.hidden = true;
      emit(world, { type: 'burrow', who: f.side, x: f.x, y: f.y, look: a.look });
      break;
    case 'explode':
      // The strike made at windup resolves now; the monster goes with it.
      break;
    case 'blink':
      f.hidden = true;
      emit(world, { type: 'blink', who: f.side, x: f.x, y: f.y });
      break;
    case 'tongue': {
      const p = clampSegment(world, f.x, f.y, ax, ay, a.len);
      let caught = null, cd = Infinity;
      for (const v of victims(world, f.team)) {
        if (!nearLine(v, f.x, f.y, p.x, p.y, a.width)) continue;
        const d = Math.hypot(v.x - f.x, v.y - f.y);
        if (d < cd) { cd = d; caught = v; }
      }
      let ex = p.x, ey = p.y;
      if (caught && wallCut(world, f.x, f.y, caught.x, caught.y) >= 1) {
        if (hitTarget(world, f, caught, a.dmg * world.scale.dmg, -ax, -ay, 0, a.stun, 'grasp')) {
          const tx = f.x + ax * (rad(f) + BODY_R + 8), ty = f.y + ay * (rad(f) + BODY_R + 8);
          const k = KNOCK_DECAY * Math.sqrt(caught.cloak.kbMul ?? 1);
          caught.kx = (tx - caught.x) * k;
          caught.ky = (ty - caught.y) * k;
        }
        ex = caught.x; ey = caught.y;
      }
      emit(world, { type: 'tongue', who: f.side, x1: f.x, y1: f.y, x2: ex, y2: ey, caught: !!caught });
      break;
    }
    case 'lance': {
      const p = clampSegment(world, f.x, f.y, ax, ay, a.len);
      addStrike(world, { shape: 'line', x: f.x, y: f.y, x2: p.x, y2: p.y, w: a.width, delay: 0, dmg: a.dmg, kb: a.kb, stun: a.stun, team: f.team, owner: f.side, look: a.look || 'spike', dir: f.aim });
      f.kx += ax * 160; f.ky += ay * 160;
      emit(world, { type: 'lance', who: f.side, x1: f.x, y1: f.y, x2: p.x, y2: p.y });
      break;
    }
    case 'cone':
      D.tickT = 0;
      emit(world, { type: 'breath', who: f.side, x: f.x, y: f.y, look: a.look });
      break;
    case 'spin':
      D.tickT = 0;
      D.novaT = 0;
      emit(world, { type: 'spin', who: f.side, x: f.x, y: f.y });
      break;
  }
}

function shootBolts(world, f, m, a, t) {
  let aim = f.aim;
  if (t && a.lead) {
    const d = Math.hypot(t.x - f.x, t.y - f.y);
    const time = d / (a.speed * (f.delve?.boltSpeed ?? 1));
    aim = Math.atan2(t.y + (t.vy || 0) * time * 0.8 - f.y, t.x + (t.vx || 0) * time * 0.8 - f.x);
  }
  for (let i = 0; i < a.count; i++) fireBolt(world, f, aim + (i - (a.count - 1) / 2) * a.spread, a);
  m.data.shots = (m.data.shots || 0) + 1;
  emit(world, { type: 'shoot', who: f.side, x: f.x, y: f.y, look: a.look });
}

function updateActive(world, f, m, a, t) {
  const D = m.data;
  const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
  switch (a.kind) {
    case 'bite': {
      steer(f, 0, 0, 6);
      for (const v of victims(world, f.team)) {
        if (D.hit.has(v.side)) continue;
        const dx = v.x - f.x, dy = v.y - f.y, d = Math.hypot(dx, dy);
        if (d > a.reach + rad(f) + rad(v)) continue;
        if (Math.abs(angleDiff(Math.atan2(dy, dx), f.aim)) > a.arc / 2 && d > rad(f) + rad(v) + 6) continue;
        if (wallCut(world, f.x, f.y, v.x, v.y) < 1) { D.hit.add(v.side); emit(world, { type: 'clang', who: f.side, x: (f.x + v.x) / 2, y: (f.y + v.y) / 2 }); continue; }
        D.hit.add(v.side);
        if (hitTarget(world, f, v, a.dmg * world.scale.dmg, dx, dy, a.kb, a.stun, 'melee') && a.drain) {
          f.hp = Math.min(f.maxHp, f.hp + a.drain);
          emit(world, { type: 'drain', who: f.side, x: f.x, y: f.y });
        }
      }
      break;
    }
    case 'charge': {
      const sp = a.speed * m.pace;
      f.vx = D.dir.x * sp;
      f.vy = D.dir.y * sp;
      if (D.tell) { D.tell.x = f.x; D.tell.y = f.y; }
      for (const v of victims(world, f.team)) {
        if (D.hit.has(v.side)) continue;
        if (Math.hypot(v.x - f.x, v.y - f.y) < rad(f) + rad(v) + 6) {
          D.hit.add(v.side);
          const sx = v.x - f.x, sy = v.y - f.y, sd = Math.hypot(sx, sy) || 1;
          hitTarget(world, f, v, a.dmg * world.scale.dmg, sx / sd * 0.6 + D.dir.x * 0.4, sy / sd * 0.6 + D.dir.y * 0.4, a.kb, a.stun, 'melee');
        }
      }
      if (a.fire || a.thornPath) {
        D.trailT = (D.trailT || 0) - DT;
        if (D.trailT <= 0) {
          D.trailT = 0.07;
          if (a.fire) addZone(world, { x: f.x, y: f.y, r: 28, life: 2, dps: 4 * world.scale.dmg, slow: 1, team: f.team, look: 'fire' });
          else addStrike(world, { x: f.x - D.dir.x * 30, y: f.y - D.dir.y * 30, r: 34, delay: 0.7, dmg: 10, kb: 200, team: f.team, owner: f.side, look: 'thorn' });
        }
      }
      // Slamming into the room's edge ends the charge and dazes it.
      if (f.bump > 0) {
        m.mt = 1e9;
        if (a.wallStun) {
          emit(world, { type: 'crash', who: f.side, x: f.x, y: f.y, boss: m.boss });
          f.vx = f.vy = 0;
          D.left = 0;
          D.dazed = a.wallStun;
        }
      }
      break;
    }
    case 'leap': {
      const k = clamp(m.mt / dur(m, a.active), 0, 1);
      f.x = D.from.x + (D.to.x - D.from.x) * k;
      f.y = D.from.y + (D.to.y - D.from.y) * k;
      f.vx = f.vy = 0;
      f.z = Math.sin(k * Math.PI) * (90 + rad(f));
      break;
    }
    case 'bolt':
      if (D.shots < a.burst && m.mt >= dur(m, a.gap) * D.shots) {
        if (t) f.aim = Math.atan2(t.y - f.y, t.x - f.x);
        shootBolts(world, f, m, a, t);
      }
      break;
    case 'nova':
      if (D.waves < a.waves && m.mt >= dur(m, a.gap) * D.waves) {
        ringOfBolts(world, f, a.count, f.aim + D.waves * a.twist, a);
        D.waves += 1;
        emit(world, { type: 'nova', who: f.side, x: f.x, y: f.y, look: a.look });
      }
      break;
    case 'wave':
      if (D.waves < (a.repeat || 1) && m.mt >= dur(m, a.gap || 0.5) * D.waves) { addWave(world, f, f.x, f.y, a); D.waves += 1; }
      break;
    case 'spiral':
      D.emitT -= DT;
      D.ang += a.spin * DT * m.pace;
      if (D.emitT <= 0) {
        D.emitT += a.every / m.pace;
        for (let k = 0; k < a.arms; k++) fireBolt(world, f, D.ang + (k / a.arms) * TAU, a);
      }
      steer(f, 0, 0);
      break;
    case 'burrow': {
      if (t) {
        const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy) || 1;
        const sp = Math.min(a.speed * m.pace, d / DT * 0.5);
        steer(f, dx / d * sp, dy / d * sp, 12);
      }
      D.dustT = (D.dustT || 0) - DT;
      if (D.dustT <= 0) { D.dustT = 0.12; emit(world, { type: 'tunnel', who: f.side, x: f.x, y: f.y, look: a.look }); }
      break;
    }
    case 'blink':
      steer(f, 0, 0);
      break;
    case 'cone': {
      if (t) turnTo(f, Math.atan2(t.y - f.y, t.x - f.x), a.track);
      steer(f, 0, 0);
      D.tickT -= DT;
      if (D.tickT <= 0) {
        D.tickT += a.tick;
        for (const v of victims(world, f.team)) {
          const dx = v.x - f.x, dy = v.y - f.y, d = Math.hypot(dx, dy);
          if (d < a.reach + rad(v) && Math.abs(angleDiff(Math.atan2(dy, dx), f.aim)) < a.arc / 2 && wallCut(world, f.x, f.y, v.x, v.y) >= 1) {
            hitTarget(world, f, v, a.dmg * world.scale.dmg, dx, dy, a.kb, 0, 'cone');
          }
        }
      }
      D.puffT = (D.puffT || 0) - DT;
      if (D.puffT <= 0) { D.puffT = 0.05; emit(world, { type: 'breathPuff', who: f.side, x: f.x + ax * rad(f), y: f.y + ay * rad(f), aim: f.aim, reach: a.reach, arc: a.arc, look: a.look }); }
      break;
    }
    case 'spin': {
      if (t) {
        const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy) || 1;
        steer(f, dx / d * a.speed * m.pace, dy / d * a.speed * m.pace, 4);
      }
      f.aim = wrapAngle(f.aim + 11 * DT);
      D.tickT -= DT;
      if (D.tickT <= 0) {
        D.tickT += a.tick;
        D.hit.clear();
        for (const v of victims(world, f.team)) {
          const dx = v.x - f.x, dy = v.y - f.y;
          if (Math.hypot(dx, dy) < a.reach + rad(v)) hitTarget(world, f, v, a.dmg * world.scale.dmg, dx, dy, a.kb, 0.12, 'melee');
        }
      }
      if (a.nova) {
        D.novaT -= DT;
        if (D.novaT <= 0) { D.novaT = a.nova.every; ringOfBolts(world, f, a.nova.count, f.aim, a.nova); }
      }
      break;
    }
    default:
      steer(f, 0, 0, 10);
  }
}

function removeTell(world, tl) {
  const i = world.tells.indexOf(tl);
  if (i >= 0) world.tells.splice(i, 1);
}

// The active part ends: recover, or chain into the next step.
function endActive(world, f, m, a, t) {
  const D = m.data;
  if (D.tell) { removeTell(world, D.tell); D.tell = null; }
  switch (a.kind) {
    case 'charge':
      f.vx *= 0.2; f.vy *= 0.2;
      if (D.dazed) { f.st = 'hurt'; f.stun = D.dazed; m.move = null; m.data = null; f.atk.phase = 0; return 'done'; }
      if (D.left > 0) {
        D.left -= 1;
        D.hit.clear();
        m.mp = 0; m.mt = 0; f.atk.phase = 0;
        m.shortWindup = 0.38;
        if (t) f.aim = Math.atan2(t.y - f.y, t.x - f.x);
        beginWindup(world, f, m, a, t);
        return 'again';
      }
      break;
    case 'lance':
      if (D.left > 0) {
        D.left -= 1;
        m.mp = 0; m.mt = 0; f.atk.phase = 0;
        m.shortWindup = 0.45;
        beginWindup(world, f, m, a, t);
        return 'again';
      }
      break;
    case 'bite':
      if (D.combo > 0) {
        D.combo -= 1;
        D.hit.clear();
        m.mp = 0; m.mt = 0; f.atk.phase = 0;
        m.shortWindup = 0.4;
        return 'again';
      }
      break;
    case 'leap':
      f.air = false;
      f.hidden = false;
      f.z = 0;
      f.x = D.to.x; f.y = D.to.y;
      emit(world, { type: 'land', who: f.side, x: f.x, y: f.y, boss: m.boss });
      break;
    case 'burrow':
      D.erupt = addStrike(world, { x: f.x, y: f.y, r: a.r, delay: 0.5, dmg: a.dmg, kb: a.kb, stun: a.stun, team: f.team, owner: f.side, look: a.look, nova: a.nova });
      f.vx = f.vy = 0;
      break;
    case 'blink': {
      const tt = t || liveVessels(world)[0];
      if (tt) {
        // Reappear behind the target (or, with a negative distance, far off).
        const back = a.behind >= 0 ? tt.aim + Math.PI : Math.atan2(f.y - tt.y, f.x - tt.x) + world.rng.range(-0.8, 0.8);
        const dist = Math.abs(a.behind) + rad(f);
        const p = clampToBounds(world, tt.x + Math.cos(back) * dist, tt.y + Math.sin(back) * dist, rad(f) + 10);
        f.x = p.x; f.y = p.y; f.vx = f.vy = 0;
        f.aim = Math.atan2(tt.y - f.y, tt.x - f.x);
      }
      f.hidden = false;
      emit(world, { type: 'appear', who: f.side, x: f.x, y: f.y });
      if (a.then) {
        const next = m.def.attacks.find((x) => x.id === a.then);
        if (next) { m.cd[a.id] = a.cd; startMove(world, f, m, next, tt); return 'chain'; }
      }
      break;
    }
    case 'explode':
      // Goes up with its own blast.
      applyDamage(world, f, f, f.hp + 1, 0, 0, 0, 0, 'burn');
      return 'done';
  }
  return null;
}

function finishMove(world, f, m) {
  const a = m.move;
  m.cd[a.id] = a.cd;
  m.move = null;
  m.data = null;
  if (f.st === 'attack') { f.st = 'free'; f.stT = 0; }
  f.atk.phase = 0;
  m.think = (m.boss ? 0.45 + world.rng.next() * 0.5 : 0.6 + world.rng.next() * 0.9) / m.pace;
}

function cancelMove(world, f, m) {
  if (!m.move) return;
  const D = m.data || {};
  if (D.tell) removeTell(world, D.tell);
  if (D.tells) for (const tl of D.tells) removeTell(world, tl);
  // A slam or explosion that was interrupted never lands.
  if (D.strike && D.strike.t < D.strike.delay && m.move.kind !== 'leap') {
    const i = world.strikes.indexOf(D.strike);
    if (i >= 0) world.strikes.splice(i, 1);
  }
  if (m.move.kind === 'leap' && D.to) { f.x = D.to.x; f.y = D.to.y; }
  f.air = false;
  f.z = 0;
  if (!m.lurking) f.hidden = false;
  m.cd[m.move.id] = m.move.cd * 0.6;
  m.move = null;
  m.data = null;
  f.atk.phase = 0;
  m.think = 0.4;
}

function runMove(world, f, m, t) {
  const a = m.move;
  m.mt += DT;
  f.atk.t = m.mt;
  if (m.mp === 0) {
    updateWindup(world, f, m, a, t);
    const w = m.shortWindup ?? a.windup;
    if (m.mt >= dur(m, w)) {
      m.shortWindup = undefined;
      m.mp = 1; m.mt = 0; f.atk.phase = 1;
      release(world, f, m, a, t);
    }
  } else if (m.mp === 1) {
    updateActive(world, f, m, a, t);
    if (m.mt >= activeDur(m, a)) {
      const r = endActive(world, f, m, a, t);
      if (r === 'done' || r === 'chain' || r === 'again') return;
      m.mp = 2; m.mt = 0; f.atk.phase = 2;
    }
  } else {
    steer(f, 0, 0, 6);
    const D = m.data;
    if (a.kind === 'burrow' && f.hidden && D.erupt && D.erupt.t >= D.erupt.delay) { f.hidden = false; emit(world, { type: 'appear', who: f.side, x: f.x, y: f.y }); }
    if (m.mt >= dur(m, a.recover) && !(a.kind === 'burrow' && f.hidden)) finishMove(world, f, m);
  }
}

// ---------------------------------------------------------------- per-tick control

function control(world, f) {
  const m = f.mon;
  f.stT += DT;
  if (f.flash > 0) f.flash -= DT;
  if (m.hop > 0) m.hop -= DT;
  if (f.st === 'dead') { f.vx = f.vy = 0; return; }
  if (m.spawnT > 0) {
    m.spawnT -= DT;
    f.hidden = true;
    f.vx = f.vy = 0;
    if (m.spawnT <= 0) {
      f.hidden = m.lurking;
      emit(world, { type: 'arrive', who: f.side, x: f.x, y: f.y, boss: m.boss, lurk: m.lurking });
    }
    return;
  }
  if (world.delveFighting === false) return;
  // Asleep until something hits it, or the clock wakes it.
  if (m.asleep > 0) { m.asleep -= DT; steer(f, 0, 0, 10); return; }
  for (const k in m.cd) if (m.cd[k] > 0) m.cd[k] -= DT * (f.delve?.cooldownRate ?? 1);
  if (m.onHitCd > 0) m.onHitCd -= DT;

  // Bosses change phase at health thresholds: a roar, then a wave of adds.
  if (m.boss && m.def.phases) {
    const next = m.def.phases[m.phase + 1];
    if (next && f.hp / f.maxHp <= next.at) {
      m.phase += 1;
      m.pace = (next.pace || 1) * (world.scale.pace || 1) * (m.tempo ?? 1);
      cancelMove(world, f, m);
      if (f.st === 'attack' || f.st === 'hurt') f.st = 'free';
      m.roar = 1.7;
      emit(world, { type: 'bossPhase', who: f.side, phase: m.phase, x: f.x, y: f.y });
      let i = 0;
      const R = world.room;
      const adds = world.blockMonsterReinforcements?.(f) ? [] : next.adds ?? [];
      for (const [type, n] of adds) {
        for (let k = 0; k < Math.round(n * (world.scale.adds || 1)); k++, i++) {
          const ang = (i / 6) * TAU + world.rng.range(-0.3, 0.3);
          const spot = m.home || world.encounter;
          const r = spot ? spot.radius * 0.60 : R ? Math.min(R.hw, R.hh) * 0.75 : 300;
          const p = { x: (spot?.x ?? 0) + Math.cos(ang) * r, y: (spot?.y ?? 0) + Math.sin(ang) * r * 0.9 };
          const at = m.home && world.terrain?.place ? world.terrain.place(p, ALL[type].r + 6) : p;
          spawnMonster(world, type, at.x, at.y, 1.3 + i * 0.12, m.home ? { home: m.home, reinforcement: f.side } : {});
        }
      }
    }
  }
  if (m.roar > 0) { m.roar -= DT; steer(f, 0, 0, 10); return; }

  if (f.st === 'hurt') {
    cancelMove(world, f, m);
    f.stun -= DT;
    steer(f, 0, 0, 10);
    if (f.stun <= 0) { f.st = 'free'; f.stT = 0; }
    return;
  }

  const t = pickTarget(world, f, m);

  // Lurkers hide underwater until something walks close.
  if (m.lurking) {
    f.hidden = true;
    if (t) {
      const d = Math.hypot(t.x - f.x, t.y - f.y);
      const dx = t.x - f.x, dy = t.y - f.y;
      const speed = m.def.speed * 0.55 * roamingSpeed(world, f);
      steer(f, dx / (d || 1) * speed, dy / (d || 1) * speed);
      if (d < 150) {
        m.lurking = false;
        f.hidden = false;
        m.lurkT = 7 + world.rng.next() * 3;
        emit(world, { type: 'appear', who: f.side, x: f.x, y: f.y, splash: true });
        const amb = m.def.attacks[0];
        startMove(world, f, m, amb, t);
      }
    } else steer(f, 0, 0);
    return;
  }
  if (m.def.lurks && !m.move) {
    m.lurkT -= DT;
    if (m.lurkT <= 0) { m.lurking = true; f.hidden = true; emit(world, { type: 'submerge', who: f.side, x: f.x, y: f.y }); return; }
  }

  if (m.move) { runMove(world, f, m, t); return; }

  if (t) turnTo(f, Math.atan2(t.y - f.y, t.x - f.x), m.def.turn ?? (m.boss ? 3.5 : 7));
  locomote(world, f, m, t);
  m.think -= DT;
  if (m.think <= 0) {
    const steered = piloted(world, m);
    const a = steered ? pilotAttack(world, f, m, t) : chooseAttack(world, f, m, t);
    if (steered && a) m.pilot.want = null;
    if (a) startMove(world, f, m, a, t);
    else m.think = 0.15;
  }

  // Some monsters leave something behind wherever they crawl.
  const tr = m.def.trail;
  if (tr && Math.hypot(f.vx, f.vy) > 15) {
    m.trailT -= DT;
    if (m.trailT <= 0) {
      m.trailT = tr.every;
      addZone(world, { x: f.x, y: f.y, r: tr.r, life: tr.life, dps: tr.dps * world.scale.dmg, slow: tr.slow, team: f.team, look: tr.look });
    }
  }
}

// ---------------------------------------------------------------- the world extension

function before(world) {
  for (const f of world.fighters) f.slowMul = 1;
  // Slowing pools and storms.
  for (const z of world.zones) {
    if (z.slow >= 1) continue;
    for (const f of world.fighters) {
      if (f.st === 'dead' || f.hidden || (z.team >= 0 && f.team === z.team)) continue;
      if (Math.hypot(f.x - z.x, f.y - z.y) < z.r + rad(f) * 0.4) f.slowMul = Math.min(f.slowMul, z.slow);
    }
  }
  for (const tr of world.traps) {
    if (tr.type !== 'pool' && tr.type !== 'brambles') continue;
    for (const f of world.fighters) {
      if (f.st === 'dead' || f.hidden || f.air || (f.mon && f.mon.def.flies)) continue;
      if (Math.hypot(f.x - tr.x, (f.y - tr.y) * tr.rx / tr.ry) < tr.rx) f.slowMul = Math.min(f.slowMul, tr.type === 'pool' ? 0.62 : 0.78);
    }
  }
}

function update(world) {
  const dt = DT;
  // Monster deaths: splitting, dropping hearts, dropping their spells.
  for (const f of world.fighters) {
    if (!f.mon || f.st !== 'dead' || f.mon.dead) continue;
    const m = f.mon;
    m.dead = true;
    cancelMove(world, f, m);
    f.hidden = false; f.air = false;
    for (let i = world.beams.length - 1; i >= 0; i--) if (world.beams[i].owner === f.side) world.beams.splice(i, 1);
    clearTells(world, f);
    if (m.def.split) {
      for (let i = 0; i < m.def.split.count; i++) {
        const a = (i / m.def.split.count) * TAU;
        spawnMonster(world, m.def.split.type, f.x + Math.cos(a) * 26, f.y + Math.sin(a) * 26, 0.25);
      }
    }
    const chance = m.boss ? 0 : 0.12 + 0.05 * (m.def.tier || 1);
    if (world.rng.chance(chance)) dropHeart(world, f.x, f.y);
  }

  // Projectiles.
  for (let i = world.bolts.length - 1; i >= 0; i--) {
    const b = world.bolts[i];
    const flight = b.popAtRange ? Math.min(dt, b.life - b.t) : dt;
    b.t += dt;
    if (b.turn) {
      let best = null, bd = 700;
      for (const v of world.fighters) {
        if (v.st === 'dead' || v.hidden || v.team === b.team) continue;
        const d = Math.hypot(v.x - b.x, v.y - b.y);
        if (d < bd) { bd = d; best = v; }
      }
      if (best) b.ang = wrapAngle(b.ang + clamp(angleDiff(Math.atan2(best.y - b.y, best.x - b.x), b.ang), -b.turn * dt, b.turn * dt));
    }
    const nx = b.x + Math.cos(b.ang) * b.speed * flight, ny = b.y + Math.sin(b.ang) * b.speed * flight;
    let end = outOfBounds(world, nx, ny, 10) ? 'bounds' : b.t >= b.life ? 'range' : null;
    if ((!end || (end === 'range' && b.popAtRange)) && (world.terrain || world.walls.length) && wallCut(world, b.x, b.y, nx, ny) < 1) {
      end = 'wall';
      emit(world, { type: 'boltBlocked', x: b.x, y: b.y });
    }
    b.x = nx; b.y = ny;
    if (!end) {
      for (const v of world.fighters) {
        if (v.st === 'dead' || v.hidden || v.air || v.team === b.team) continue;
        if (Math.hypot(v.x - b.x, v.y - b.y) < rad(v) + b.r) {
          hitTarget(world, world.fighters[b.owner] || null, v, b.dmg, Math.cos(b.ang), Math.sin(b.ang), b.kb, 0.12, 'bolt');
          end = 'hit';
          break;
        }
      }
    }
    if (end) {
      world.bolts.splice(i, 1);
      const type = end === 'range' && b.popAtRange ? 'boltRangePop' : 'boltPop';
      emit(world, { type, x: b.x, y: b.y, look: b.look, ...(type === 'boltRangePop' && { r: b.r }) });
    }
  }

  // Marked strikes (slams, rain, spikes, landings, lobs, traps).
  for (let i = world.strikes.length - 1; i >= 0; i--) {
    const s = world.strikes[i];
    s.t += dt;
    if (s.follow !== null && s.follow !== undefined) {
      const o = world.fighters[s.follow];
      if (o && o.st !== 'dead') { s.x = o.x; s.y = o.y; }
    }
    if (s.t < s.delay) continue;
    world.strikes.splice(i, 1);
    const src = s.owner >= 0 ? world.fighters[s.owner] : null;
    if (src && src.mon && src.st === 'dead' && !s.blast && !s.trap) continue;
    for (const v of victims(world, s.team)) {
      const hit = s.shape === 'line' ? nearLine(v, s.x, s.y, s.x2, s.y2, s.w) : inCircle(v, s.x, s.y, s.r);
      if (!hit) continue;
      if (s.blast && v === src) continue;
      const dx = s.shape === 'line' ? Math.cos(s.dir) : v.x - s.x, dy = s.shape === 'line' ? Math.sin(s.dir) : v.y - s.y;
      hitTarget(world, src && src.st !== 'dead' ? src : null, v, s.dmg, dx || 0.01, dy, s.kb, s.stun, s.trap ? 'trap' : 'strike');
    }
    emit(world, { type: 'strike', shape: s.shape, x: s.x, y: s.y, x2: s.x2, y2: s.y2, r: s.r, w: s.w, look: s.look, dir: s.dir, boss: !!(src && src.mon?.boss), trap: !!s.trap });
    breakProps(world, s.x, s.y, s.r || 40);
    if (s.ring && src) addWave(world, src, s.x, s.y, s.ring);
    if (s.pool) addZone(world, { x: s.x, y: s.y, r: s.pool.r, life: s.pool.life, dps: s.pool.dps * world.scale.dmg, slow: s.pool.slow, team: s.team, look: s.pool.look });
    if (s.nova && src) ringOfBolts(world, src, s.nova.count, world.rng.range(0, TAU), s.nova);
  }

  // Shockwave rings.
  for (let i = world.waves.length - 1; i >= 0; i--) {
    const w = world.waves[i];
    w.r += w.speed * dt;
    for (const v of victims(world, w.team)) {
      if (w.hit.has(v.side)) continue;
      const d = Math.hypot(v.x - w.x, v.y - w.y);
      if (Math.abs(d - w.r) < w.width / 2 + rad(v) * 0.5) {
        w.hit.add(v.side);
        hitTarget(world, world.fighters[w.owner], v, w.dmg, v.x - w.x, v.y - w.y, w.kb, 0.18, 'wave');
      }
    }
    if (w.r >= w.maxR) world.waves.splice(i, 1);
  }

  // Beams sweep with their caster.
  for (let i = world.beams.length - 1; i >= 0; i--) {
    const b = world.beams[i];
    const o = world.fighters[b.owner];
    b.t += dt;
    if (!o || o.st === 'dead' || o.st === 'hurt' || b.t >= b.dur) { world.beams.splice(i, 1); continue; }
    b.ang = wrapAngle(b.ang + b.sweep * dt);
    b.segs = [];
    for (let k = 0; k < b.arms; k++) {
      const ang = b.ang + (k / b.arms) * TAU;
      const ax = Math.cos(ang), ay = Math.sin(ang);
      const x1 = o.x + ax * rad(o) * 0.7, y1 = o.y + ay * rad(o) * 0.7;
      const p = clampSegment(world, x1, y1, ax, ay, b.len);
      let x2 = p.x, y2 = p.y;
      const cut = world.terrain || world.walls.length ? wallCut(world, x1, y1, x2, y2) : 1;
      x2 = x1 + (x2 - x1) * cut; y2 = y1 + (y2 - y1) * cut;
      b.segs.push([x1, y1, x2, y2]);
      for (const v of victims(world, b.team)) {
        if (!nearLine(v, x1, y1, x2, y2, b.width)) continue;
        const last = b.timers.get(v.side) ?? -1;
        if (b.t - last < b.tick) continue;
        b.timers.set(v.side, b.t);
        hitTarget(world, o, v, b.dmg, ax, ay, b.kb, 0, 'beam');
      }
    }
  }

  // Lingering pools and storms.
  for (let i = world.zones.length - 1; i >= 0; i--) {
    const z = world.zones[i];
    z.t += dt;
    if (z.follow) {
      const o = world.fighters[z.follow.who];
      if (o && o.st !== 'dead') {
        const dx = o.x - z.x, dy = o.y - z.y, d = Math.hypot(dx, dy);
        if (d > 4) { const s = Math.min(d, z.follow.speed * dt); z.x += dx / d * s; z.y += dy / d * s; }
      }
    }
    if (z.dps > 0) {
      z.tickT -= dt;
      if (z.tickT <= 0) {
        z.tickT = 0.5;
        for (const v of victims(world, z.team)) if (Math.hypot(v.x - z.x, v.y - z.y) < z.r + rad(v) * 0.3) applyDamage(world, v, null, z.dps * 0.5, 0, 0, 0, 0, 'burn');
      }
    }
    if (z.t >= z.life) world.zones.splice(i, 1);
  }
  for (let i = world.lobs.length - 1; i >= 0; i--) { const l = world.lobs[i]; l.t += dt; if (l.t >= l.dur) world.lobs.splice(i, 1); }

  updateTraps(world);
  updatePickups(world);
  updateProps(world);
  buildDangers(world);
}

// ---------------------------------------------------------------- traps

// Trap cycles depend only on world.time, so a client can draw them from the
// clock alone. Spike plates and runes warn, then strike; vents breathe fire
// in a line; blades turn forever; pools and brambles slow (and brambles cut).
export function trapState(tr, time) {
  if (tr.type === 'blade') return { ang: tr.a0 + tr.spin * time };
  if (tr.type === 'pool' || tr.type === 'brambles') return {};
  const p = ((time + tr.offset) % tr.period) / tr.period;
  if (tr.type === 'spikes') return { warn: p >= 0.55 && p < 0.72, up: p >= 0.72 && p < 0.92, p, k: p >= 0.55 && p < 0.72 ? (p - 0.55) / 0.17 : 0 };
  if (tr.type === 'vent') return { warn: p >= 0.5 && p < 0.68, up: p >= 0.68 && p < 0.9, p, k: p >= 0.5 && p < 0.68 ? (p - 0.5) / 0.18 : 0 };
  return { warn: p >= 0.62, p, k: p >= 0.62 ? (p - 0.62) / 0.38 : 0 };
}

function trapDamage(world, f, damage, dx, dy, kb, stun, kind = 'trap') {
  applyDamage(world, f, null, damage * (f.delve?.trapGuard ?? 1), dx, dy, kb, stun, kind);
}

function updateTraps(world) {
  const time = world.time;
  for (const tr of world.traps) {
    const now = trapState(tr, time), prev = trapState(tr, time - DT);
    if (tr.type === 'spikes') {
      if (now.up && !prev.up) { tr.hit = new Set(); emit(world, { type: 'trapSpikes', x: tr.x, y: tr.y }); }
      if (now.up) {
        for (const f of victims(world, -1)) {
          tr.hit = tr.hit || new Set();
          if (tr.hit.has(f.side) || (f.mon && f.mon.def.flies)) continue;
          if (Math.abs(f.x - tr.x) < tr.s + rad(f) * 0.4 && Math.abs(f.y - tr.y) < tr.s + rad(f) * 0.4) {
            tr.hit.add(f.side);
            trapDamage(world, f, f.mon ? 14 : TRAP.spikes, 0, -1, 140, 0.25);
          }
        }
      }
    } else if (tr.type === 'vent') {
      if (now.up && !prev.up) { tr.tickT = 0; emit(world, { type: 'trapVent', x: tr.x, y: tr.y, ang: tr.ang, len: tr.len }); }
      if (now.up) {
        tr.tickT -= DT;
        if (tr.tickT <= 0) {
          tr.tickT = 0.25;
          const x2 = tr.x + Math.cos(tr.ang) * tr.len, y2 = tr.y + Math.sin(tr.ang) * tr.len;
          for (const f of victims(world, -1)) if (nearLine(f, tr.x, tr.y, x2, y2, 44)) trapDamage(world, f, f.mon ? 6 : TRAP.vent, Math.cos(tr.ang), Math.sin(tr.ang), 60, 0);
        }
      }
    } else if (tr.type === 'blade') {
      const a = now.ang, x2 = tr.x + Math.cos(a) * tr.len, y2 = tr.y + Math.sin(a) * tr.len;
      const x0 = tr.x - Math.cos(a) * tr.len, y0 = tr.y - Math.sin(a) * tr.len;
      tr.cd = tr.cd || {};
      for (const f of victims(world, -1)) {
        if ((tr.cd[f.side] || 0) > time) continue;
        if (nearLine(f, x0, y0, x2, y2, 14)) {
          tr.cd[f.side] = time + 1.4;
          const tx = -Math.sin(a) * Math.sign(tr.spin), ty = Math.cos(a) * Math.sign(tr.spin);
          trapDamage(world, f, f.mon ? 12 : TRAP.blade, tx, ty, 320, 0.2);
          emit(world, { type: 'trapBlade', x: f.x, y: f.y });
        }
      }
    } else if (tr.type === 'brambles') {
      tr.tickT = (tr.tickT || 0) - DT;
      if (tr.tickT <= 0) {
        tr.tickT = 0.6;
        for (const f of victims(world, -1)) {
          if (f.mon && f.mon.def.biome === 'grove') continue;
          if (Math.hypot(f.x - tr.x, (f.y - tr.y) * tr.rx / tr.ry) < tr.rx) trapDamage(world, f, f.mon ? 4 : TRAP.brambles, 0, 0, 0, 0, 'burn');
        }
      }
    } else if (tr.type !== 'pool') {
      // Runes, falling icicles and ember cracks: warn, then erupt in a circle.
      if (now.p < prev.p) {
        for (const f of victims(world, -1)) {
          const dx = f.x - tr.x, dy = f.y - tr.y, d = Math.hypot(dx, dy);
          if (d < tr.r + rad(f) * 0.5) trapDamage(world, f, f.mon ? 15 : TRAP.rune, d > 1 ? dx / d : 1, d > 1 ? dy / d : 0, 260, 0.25);
        }
        emit(world, { type: 'strike', shape: 'circle', x: tr.x, y: tr.y, r: tr.r, look: tr.type === 'icicles' ? 'icicle' : tr.type === 'embers' ? 'fire' : 'rune', trap: true });
        breakProps(world, tr.x, tr.y, tr.r);
      }
    }
  }
}

// ---------------------------------------------------------------- props and pickups

export function dropHeart(world, x, y) {
  world.pickups.push({ id: nextId(world), x, y, t: 0, kind: 'heart', heal: 30 * (world.delveParty?.heartHeal ?? 1) * (world.delveEnemy?.heartHeal ?? 1) });
}

function breakProps(world, x, y, r) {
  for (const p of world.props) {
    if (p.broken || !p.breaks) continue;
    if (Math.hypot(p.x - x, p.y - y) < r + p.r) breakProp(world, p);
  }
}
function breakProp(world, p) {
  p.broken = true;
  emit(world, { type: 'propBreak', x: p.x, y: p.y, kind: p.kind, id: p.id });
  if (p.heart && world.rng.chance(0.5)) dropHeart(world, p.x, p.y);
}

function updateProps(world) {
  // Swings, bolts and bodies smash urns and bone piles.
  for (const p of world.props) {
    if (p.broken || !p.breaks) continue;
    for (const f of world.fighters) {
      if (f.st === 'dead' || f.hidden) continue;
      const dx = p.x - f.x, dy = p.y - f.y, d = Math.hypot(dx, dy);
      const swinging = f.st === 'attack' && f.atk.phase === 1;
      const reach = swinging ? (f.mon ? rad(f) + 40 : f.weapon.reach + 4) : f.st === 'dash' || (f.mon && f.mon.move?.kind === 'charge' && f.mon.mp === 1) ? rad(f) + 6 : 0;
      if (reach && d < reach + p.r && (!swinging || f.mon || Math.abs(angleDiff(Math.atan2(dy, dx), f.aim)) < f.weapon.arc / 2 + 0.3)) { breakProp(world, p); break; }
    }
  }
}

function updatePickups(world) {
  for (let i = world.pickups.length - 1; i >= 0; i--) {
    const p = world.pickups[i];
    p.t += DT;
    if (p.t < 0.4) continue;
    let best = null, bd = world.sweep ? Infinity : 120 * (world.delveParty?.heartRange ?? 1);
    for (const v of world.fighters) {
      if (v.mon || v.st === 'dead') continue;
      const d = Math.hypot(v.x - p.x, v.y - p.y);
      if (d < bd && (world.sweep || v.hp < v.maxHp)) { bd = d; best = v; }
    }
    if (!best) continue;
    const dx = best.x - p.x, dy = best.y - p.y, d = Math.hypot(dx, dy) || 1;
    const sp = (world.sweep ? 700 : 320) * DT;
    p.x += dx / d * Math.min(d, sp); p.y += dy / d * Math.min(d, sp);
    if (d < rad(best) + 10) {
      const before = best.hp;
      best.hp = Math.min(best.maxHp, best.hp + p.heal);
      world.pickups.splice(i, 1);
      emit(world, { type: 'pickup', who: best.side, x: best.x, y: best.y, amount: best.hp - before });
    }
  }
}

// ---------------------------------------------------------------- what minds sense

function buildDangers(world) {
  const out = world.dangers;
  out.length = 0;
  for (const s of world.strikes) {
    const k = 0.45 + 0.55 * clamp(s.t / Math.max(0.05, s.delay), 0, 1);
    if (s.shape === 'line') out.push({ x: s.x, y: s.y, x2: s.x2, y2: s.y2, r: s.w / 2, k, team: s.team });
    else out.push({ x: s.x, y: s.y, r: s.r, k, team: s.team });
  }
  for (const t of world.tells) out.push({ x: t.x, y: t.y, x2: t.x2, y2: t.y2, r: t.w / 2, k: t.k ?? 0.7, team: t.team });
  for (const b of world.bolts) out.push({ x: b.x, y: b.y, x2: b.x + Math.cos(b.ang) * b.speed * 0.4, y2: b.y + Math.sin(b.ang) * b.speed * 0.4, r: b.r, k: 1, team: b.team, bolt: 1 });
  for (const b of world.beams) for (const [x1, y1, x2, y2] of b.segs || []) out.push({ x: x1, y: y1, x2, y2, r: b.width / 2, k: 1, team: b.team });
  for (const z of world.zones) if (z.dps > 0 || z.slow < 0.8) out.push({ x: z.x, y: z.y, r: z.r, k: z.dps > 0 ? 0.7 : 0.4, team: z.team });
  for (const w of world.waves) {
    // A ring is sensed as the arc of it nearest each vessel; approximate by
    // marking the ring's front as a band around the origin.
    out.push({ x: w.x, y: w.y, r: w.r + w.width, k: 0.5, team: w.team, ring: w.r - w.width });
  }
  const time = world.time;
  for (const tr of world.traps) {
    const st = trapState(tr, time);
    if (tr.type === 'spikes' && (st.warn || st.up)) out.push({ x: tr.x, y: tr.y, r: tr.s * 1.2, k: st.up ? 1 : 0.5 + 0.5 * st.k, team: -1 });
    else if (tr.type === 'vent' && (st.warn || st.up)) out.push({ x: tr.x, y: tr.y, x2: tr.x + Math.cos(tr.ang) * tr.len, y2: tr.y + Math.sin(tr.ang) * tr.len, r: 22, k: st.up ? 1 : 0.6, team: -1 });
    else if (tr.type === 'blade') { const a = st.ang; out.push({ x: tr.x - Math.cos(a) * tr.len, y: tr.y - Math.sin(a) * tr.len, x2: tr.x + Math.cos(a) * tr.len, y2: tr.y + Math.sin(a) * tr.len, r: 10, k: 0.8, team: -1 }); }
    else if (tr.type === 'brambles') out.push({ x: tr.x, y: tr.y, r: tr.rx, k: 0.45, team: -1 });
    else if ((tr.type === 'rune' || tr.type === 'icicles' || tr.type === 'embers') && st.warn) out.push({ x: tr.x, y: tr.y, r: tr.r, k: 0.5 + 0.5 * st.k, team: -1 });
  }
}

// ---------------------------------------------------------------- damage adjustments

function adjust(world, t, src, dmg, dx, dy, kind) {
  const m = t.mon;
  if (m.roar > 0 || m.spawnT > 0) return 0;
  if (m.asleep > 0) m.asleep = 0;
  // Shields turn aside blows that come from in front.
  if (m.def.shield && src && kind !== 'burn' && kind !== 'trap') {
    const toSrc = Math.atan2(src.y - t.y, src.x - t.x);
    if (Math.abs(angleDiff(toSrc, t.aim)) < 1.1) {
      dmg *= m.def.shield;
      emit(world, { type: 'guard', who: t.side, x: (t.x + src.x) / 2, y: (t.y + src.y) / 2 });
    }
  }
  // Crystal shells answer a hit with a ring of shards.
  if (m.def.onHit && m.onHitCd <= 0 && kind !== 'burn') {
    m.onHitCd = m.def.onHit.cd;
    ringOfBolts(world, t, m.def.onHit.count, world.rng.range(0, TAU), m.def.onHit);
    emit(world, { type: 'nova', who: t.side, x: t.x, y: t.y, look: m.def.onHit.look });
  }
  return dmg;
}

const EXT = { control, before, update, adjust };
