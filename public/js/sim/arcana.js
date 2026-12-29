// Arcana: everything the higher-level weapons and spells leave behind in the
// world (arrows, ring blades, witchfire, echoes, voids, totems, wells, cages,
// tethers, hourglasses) and the lasting conditions they put on fighters
// (slowed, rooted, silenced, bleeding, chained, pact-bound, flourishing).
//
// It is plain data in world.arcana plus a few numbers on each fighter, so the
// world stays structured-clone friendly and the network snapshot can carry it.

import { DT, BODY_R, EDGE_R, SPIRIT_MAX, SPIRIT_PER_DMG, KNOCK_DECAY, SPELLS, THROWN } from './constants.js';
import {
  tryHit, enemies, foeOf, wallCut, closestOnSegment, clampToBounds, outOfBounds, rad, angleDiff, wrapAngle, swingReaches,
} from './sim.js';
import { freshCloakState } from './cloaks.js';
import { inTurn } from './turns.js';
import { fieldNorm } from './field.js';
import { ABYSS_WEAPON_KINDS, ABYSS_TICK_KINDS, ABYSS_SHOTS, ABYSS_LOBS } from './abyss-kinds.js';
import {
  ABYSS_WEAPON, ABYSS_SPELL, ABYSS_ARC, abyssArcDone, abyssCastWouldLand, freshAbyssState, abyssStatuses, packAbyss, unpackAbyss,
} from './abyss.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const emit = (world, e) => world.events.push(e);
const alive = (t) => t && t.st !== 'dead' && !t.hidden;

// Damage kinds that come from a weapon (for praise, stats and spirit).
export const WEAPON_KINDS = new Set(['melee', 'thorn', 'arrow', 'chakram', 'echo', 'flame', 'bleed', 'void', 'rupture', 'harpoon', 'stone', 'crash', 'chainBolt', 'crescent', 'whirl', ...ABYSS_WEAPON_KINDS]);
// Damage over time: no hitstop, no heavy hit effects.
export const TICK_KINDS = new Set(['burn', 'bleed', 'flame', 'leech', 'plague', 'pyre', 'ward', 'link', 'trap', ...ABYSS_TICK_KINDS]);
export const isWeaponKind = (k) => WEAPON_KINDS.has(k);

// Fresh condition fields for a fighter.
export function freshStatus() {
  return {
    slowT: 0, slowK: 1, rootT: 0, silenceT: 0,
    bleedN: 0, bleedT: 0, bleedTick: 0, bleedBy: -1,
    flourish: 0, flourishT: 0, pactN: 0, pactT: 0,
    chakOut: false, tether: null, hookTo: -1, hookT: 0,
    ...freshCloakState(),
    ...freshAbyssState(),
  };
}
export const STATUS_KEYS = Object.keys(freshStatus());

function add(world, a) {
  a.id = world.nextArc++;
  a.t = 0;
  world.arcana.push(a);
  return a;
}
const mine = (world, f, kind) => world.arcana.filter((a) => a.owner === f.side && a.kind === kind);
function drop(world, a) {
  const i = world.arcana.indexOf(a);
  if (i >= 0) { world.arcana.splice(i, 1); abyssArcDone(world, a); }
}
export { add as addArc, drop as dropArc, mine as mineArc };

export function slow(t, k, dur) {
  if (t.cloak?.oak) return;
  t.slowK = t.slowT > 0 ? Math.min(t.slowK, k) : k;
  t.slowT = Math.max(t.slowT, dur);
}

// Pull a body toward (x, y) by `amount` world units this step. Heavier and
// sure-footed bodies give way less.
function drag(t, x, y, amount) {
  const dx = x - t.x, dy = y - t.y, d = Math.hypot(dx, dy);
  if (d < 2) return;
  const k = Math.min(d, amount * (t.cloak.kbMul ?? 1) / (t.mass ?? 1));
  t.x += dx / d * k;
  t.y += dy / d * k;
}

// ---------------------------------------------------------------- weapons

// A weapon hit that is not a plain swing (arrows, echoes, ring blades...) or
// a plain swing on a special weapon. Applies the pact, gives spirit back.
export function weaponHit(world, f, t, dmg, dx, dy, kb, stun, kind) {
  if (f.pactN > 0 && kind !== 'flame' && kind !== 'bleed') dmg *= f.spell?.mul ?? SPELLS.pact.mul;
  // A thrown weapon that hits from afar barely shoves or staggers a vessel.
  // Otherwise a steady thrower could pin it at range and never be reached.
  if (f.weapon.ranged && !t.mon && Math.hypot(t.x - f.x, t.y - f.y) > THROWN.from) { kb *= THROWN.shove; stun *= THROWN.stagger; }
  if (!tryHit(world, f, t, dmg, dx, dy, kb, stun, kind)) return false;
  f.spirit = Math.min(SPIRIT_MAX, f.spirit + dmg * SPIRIT_PER_DMG * (f.cloak.spiritOnHit ?? 1) * (f.delve?.spiritOnHit ?? 1) * (kind === 'flame' || kind === 'bleed' ? 0.4 : 1));
  if (f.pactN > 0 && kind !== 'flame' && kind !== 'bleed') {
    const heal = dmg * (f.spell?.drink ?? SPELLS.pact.drink);
    f.hp = Math.min(f.maxHp, f.hp + heal);
    f.pactN -= 1;
    emit(world, { type: 'pactDrink', who: f.side, x: f.x, y: f.y, amount: heal, left: f.pactN });
  }
  return true;
}

// Damage changes for a melee swing that is about to land (before the hit).
export function swingDamage(world, f, step, t, d, dmg) {
  const w = f.weapon;
  if (w.special === 'tipper') {
    // The ball bites at the end of the chain; up close only the chain lands.
    const tip = d - rad(t) >= w.reach * w.tip.from;
    return { dmg: dmg * (tip ? w.tip.mul : w.tip.low), stun: tip ? Math.max(step.stun, w.tip.stun) : step.stun, tip };
  }
  if (w.special === 'flourish') return { dmg: dmg * (1 + f.flourish * w.flourish.per), stun: step.stun };
  const ab = ABYSS_WEAPON[w.special]?.dmg;
  if (ab) return { tip: false, ...ab(world, f, step, t, d, dmg) };
  return { dmg, stun: step.stun };
}

// After a swing lands on t.
export function afterSwingHit(world, f, step, t, dmg, tip) {
  const w = f.weapon;
  switch (w.special) {
    case 'tipper':
      if (tip) emit(world, { type: 'tipper', who: f.side, x: t.x, y: t.y });
      break;
    case 'bleed': {
      const b = w.bleed;
      if (step.rupture && t.bleedN >= b.need) {
        const n = t.bleedN;
        t.bleedN = 0; t.bleedT = 0;
        emit(world, { type: 'rupture', who: f.side, x: t.x, y: t.y, n });
        weaponHit(world, f, t, b.rupture + b.per * n, 0, 0, 120, 0.3, 'rupture');
      } else {
        t.bleedN = Math.min(b.max, t.bleedN + 1);
        t.bleedT = b.dur;
        t.bleedBy = f.side;
      }
      break;
    }
    case 'whip': {
      const s = Math.min(t.spirit, w.steal);
      t.spirit -= s;
      f.spirit = Math.min(SPIRIT_MAX, f.spirit + s);
      if (s > 0.5) emit(world, { type: 'steal', who: f.side, from: t.side, x: t.x, y: t.y, x2: f.x, y2: f.y });
      if (step.yank) {
        // Wrap and yank: knockback decays exponentially, so a push of D * decay travels about D.
        const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
        const tx = f.x + ax * (rad(f) + rad(t) + 12), ty = f.y + ay * (rad(f) + rad(t) + 12);
        const k = KNOCK_DECAY * Math.sqrt(t.cloak.kbMul ?? 1) / Math.sqrt(t.mass ?? 1);
        t.kx = (tx - t.x) * k;
        t.ky = (ty - t.y) * k;
        emit(world, { type: 'yank', who: f.side, x1: f.x, y1: f.y, x2: t.x, y2: t.y });
      }
      break;
    }
    case 'flourish': {
      const was = f.flourish;
      f.flourish = Math.min(w.flourish.max, f.flourish + 1);
      f.flourishT = w.flourish.keep;
      if (was < w.flourish.max && f.flourish === w.flourish.max) emit(world, { type: 'flourish', who: f.side, x: f.x, y: f.y });
      break;
    }
    case 'gong':
      // Thrown hard: if they hit something solid before they stop, they crash.
      t.crashT = w.crash.window; t.crashBy = f.side; t.slam = 0;
      emit(world, { type: 'gong', who: f.side, x: t.x, y: t.y });
      break;
    case 'chain': {
      const c = w.chain;
      const near = enemies(world, f).filter((o) => o !== t && alive(o) && Math.hypot(o.x - t.x, o.y - t.y) < c.range + rad(o))
        .sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y)).slice(0, c.jumps);
      let from = t;
      for (const o of near) {
        emit(world, { type: 'arc', who: f.side, x: from.x, y: from.y, x2: o.x, y2: o.y });
        weaponHit(world, f, o, dmg * c.mul, 0, 0, 90, 0.18, 'chainBolt');
        from = o;
      }
      if (!near.length) {
        f.chargeN = (f.chargeN || 0) + 1;
        if (f.chargeN >= c.charge && alive(t)) {
          f.chargeN = 0;
          emit(world, { type: 'lightning', who: f.side, x: t.x, y: t.y });
          weaponHit(world, f, t, dmg * 0.8, 0, 0, 120, 0.22, 'chainBolt');
        }
      }
      break;
    }
    case 'venom': {
      const v = w.venom;
      t.venomN = Math.min(v.max, (t.venomN || 0) + 1);
      t.venomT = v.dur; t.venomSlow = v.slow; t.venomAmp = v.amp;
      if (t.venomN === v.max) emit(world, { type: 'venomFull', who: f.side, x: t.x, y: t.y });
      break;
    }
    case 'anchor':
      if (step.tether && !(t.mon && t.mon.boss) && !t.cloak.oak) {
        const c = w.tether;
        t.tether = { x: t.x, y: t.y, len: c.len, t: c.life, by: f.side };
        t.rootT = Math.max(t.rootT, c.root);
        emit(world, { type: 'chain', who: f.side, to: t.side, x: t.x, y: t.y });
      }
      break;
    default:
      ABYSS_WEAPON[w.special]?.hit?.(world, f, step, t, dmg);
  }
}

export function afterWhiff(world, f) {
  if (f.weapon.special === 'flourish' && f.flourish > 0) {
    f.flourish = Math.max(0, f.flourish - f.weapon.flourish.whiffLoss);
    emit(world, { type: 'flourishLost', who: f.side, x: f.x, y: f.y });
  }
  ABYSS_WEAPON[f.weapon.special]?.whiff?.(world, f);
}

// The moment a swing turns active. Ranged weapons fire here instead of cutting.
export function weaponRelease(world, f, step) {
  const w = f.weapon;
  const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
  const tipX = f.x + ax * w.reach * 0.75, tipY = f.y + ay * w.reach * 0.75;
  switch (w.special) {
    case 'bow': {
      f.atk.hitDone = true;
      add(world, { kind: 'arrow', owner: f.side, team: f.team, x: f.x + ax * 26, y: f.y + ay * 26, x0: f.x, y0: f.y, ang: f.aim, life: w.arrow.range / w.arrow.speed, dmg: step.dmg, kb: step.kb, stun: step.stun, heavy: !!step.heavy, danger: 14 });
      emit(world, { type: 'loose', who: f.side, x: f.x, y: f.y, heavy: !!step.heavy });
      break;
    }
    case 'chakram': {
      f.atk.hitDone = true;
      f.chakOut = true;
      add(world, { kind: 'chakram', owner: f.side, team: f.team, x: f.x + ax * 24, y: f.y + ay * 24, ang: f.aim, life: 4, gone: 0, back: 0, hitOut: [], hitBack: [], dmg: step.dmg, kb: step.kb, stun: step.stun, danger: 20 });
      emit(world, { type: 'throw', who: f.side, x: f.x, y: f.y });
      break;
    }
    case 'lantern': {
      const c = w.flame;
      const lit = mine(world, f, 'flame');
      if (lit.length >= c.max) drop(world, lit[0]);
      const p = clampToBounds(world, tipX, tipY, 10);
      add(world, { kind: 'flame', owner: f.side, team: f.team, x: p.x, y: p.y, r: c.r, life: c.life, tick: 0, danger: c.r });
      emit(world, { type: 'kindle', who: f.side, x: p.x, y: p.y });
      break;
    }
    case 'mirror':
      add(world, { kind: 'echo', owner: f.side, team: f.team, x: f.x, y: f.y, ang: f.aim, life: w.echo.delay, dmg: step.dmg * w.echo.mul, kb: step.kb, stun: step.stun, spin: !!step.spin, combo: f.atk.i, danger: w.reach });
      break;
    case 'harpoon': {
      f.atk.hitDone = true;
      const c = w.harpoon;
      const hooked = f.hookT > 0 ? world.fighters[f.hookTo] : null;
      if (hooked && alive(hooked)) {
        // Reel in: drag the foe to your feet on the rope, then stab.
        const tx = f.x + ax * (rad(f) + rad(hooked) + 10), ty = f.y + ay * (rad(f) + rad(hooked) + 10);
        const k = KNOCK_DECAY * Math.sqrt(hooked.cloak.kbMul ?? 1) / Math.sqrt(hooked.mass ?? 1);
        hooked.kx = (tx - hooked.x) * k; hooked.ky = (ty - hooked.y) * k;
        emit(world, { type: 'reel', who: f.side, x1: f.x, y1: f.y, x2: hooked.x, y2: hooked.y });
        weaponHit(world, f, hooked, c.reelDmg, ax, ay, 0, 0.3, 'harpoon');
        f.hookT = 0; f.hookTo = -1;
        for (const r of mine(world, f, 'rope')) drop(world, r);
        break;
      }
      add(world, { kind: 'harpoon', owner: f.side, team: f.team, x: f.x + ax * 24, y: f.y + ay * 24, x0: f.x, y0: f.y, ang: f.aim, life: c.range / c.speed, dmg: step.dmg, stun: step.stun, danger: 12 });
      emit(world, { type: 'throw', who: f.side, x: f.x, y: f.y });
      break;
    }
    case 'censer': {
      const c = w.incense;
      const lit = mine(world, f, 'incense');
      if (lit.length >= c.max) drop(world, lit[0]);
      const p = clampToBounds(world, tipX, tipY, 10);
      add(world, { kind: 'incense', owner: f.side, team: f.team, x: p.x, y: p.y, r: c.r, life: c.life, danger: c.r * 0.6 });
      emit(world, { type: 'incense', who: f.side, x: p.x, y: p.y });
      break;
    }
    case 'sling': {
      f.atk.hitDone = true;
      const c = w.sling;
      // Lob at the nearest foe ahead if one is in range, otherwise as far as it goes.
      let dist = c.max * 0.8;
      for (const o of enemies(world, f)) {
        if (!alive(o)) continue;
        const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy);
        if (d >= c.min && d <= c.max + 30 && Math.abs(angleDiff(Math.atan2(dy, dx), f.aim)) < 0.45) { dist = Math.min(d, c.max); break; }
      }
      const p = clampToBounds(world, f.x + ax * dist, f.y + ay * dist, 10);
      add(world, { kind: 'stone', owner: f.side, team: f.team, x: p.x, y: p.y, x0: f.x, y0: f.y, r: c.r, life: c.flight + dist / 1400, dmg: step.dmg, kb: step.kb, stun: step.stun, danger: c.r });
      emit(world, { type: 'loose', who: f.side, x: f.x, y: f.y, heavy: true });
      break;
    }
    case 'crescent':
      if (step.wave) {
        const c = w.wave;
        add(world, { kind: 'crescent', owner: f.side, team: f.team, x: f.x + ax * 30, y: f.y + ay * 30, ang: f.aim, life: c.range / c.speed, dmg: step.dmg * c.mul, hit: [], r: c.w0 / 2, danger: c.w1 / 2 });
        emit(world, { type: 'crescentCast', who: f.side, x: f.x, y: f.y });
      }
      break;
    case 'whirl':
      if (step.whirl) {
        const c = w.whirl;
        for (const old of mine(world, f, 'whirl')) drop(world, old);
        add(world, { kind: 'whirl', owner: f.side, team: f.team, x: f.x, y: f.y, r: c.r, life: c.dur, tick: 0, dmg: c.dmg, danger: c.r });
      }
      break;
    case 'void':
      if (step.void) {
        const c = w.void, p = clampToBounds(world, tipX, tipY, 10);
        add(world, { kind: 'void', owner: f.side, team: f.team, x: p.x, y: p.y, r: c.r, life: c.life, danger: c.r });
        emit(world, { type: 'voidOpen', who: f.side, x: p.x, y: p.y, r: c.r });
      }
      break;
    default:
      ABYSS_WEAPON[w.special]?.release?.(world, f, step);
  }
}

// ---------------------------------------------------------------- spells

// Returns true if it handled the spell.
export function releaseArcanaSpell(world, f, kind) {
  const sp = f.spell?.base === kind || f.spell === SPELLS[kind] ? f.spell : SPELLS[kind];
  const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
  const foes = enemies(world, f).filter(alive);
  switch (kind) {
    case 'frost': {
      emit(world, { type: 'frost', who: f.side, x: f.x, y: f.y, aim: f.aim, range: sp.range, half: sp.half });
      for (const t of foes) {
        const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy) || 1;
        if (d > sp.range + rad(t) || Math.abs(angleDiff(Math.atan2(dy, dx), f.aim)) > sp.half + rad(t) / d) continue;
        if (wallCut(world, f.x, f.y, t.x, t.y) < 1) continue;
        const frozen = t.slowT > 0;
        if (tryHit(world, f, t, frozen ? sp.freezeDmg : sp.dmg, dx / d, dy / d, sp.kb, frozen ? sp.freeze : 0.12, 'frost')) {
          emit(world, { type: 'spellHit', who: f.side, dmg: frozen ? sp.freezeDmg : sp.dmg });
          if (frozen) { t.slowT = 0; emit(world, { type: 'freeze', who: f.side, to: t.side, x: t.x, y: t.y }); }
          else slow(t, sp.slow, sp.slowFor);
        }
      }
      return true;
    }
    case 'swap': {
      const x1 = f.x + ax * 20, y1 = f.y + ay * 20;
      const cut = wallCut(world, x1, y1, x1 + ax * sp.length, y1 + ay * sp.length);
      const x2 = x1 + ax * sp.length * cut, y2 = y1 + ay * sp.length * cut;
      let best = null, bt = 2;
      const c = { x: 0, y: 0, t: 0 };
      for (const t of foes) {
        if (t.mon && t.mon.boss) continue;
        closestOnSegment(t.x, t.y, x1, y1, x2, y2, c);
        if (Math.hypot(t.x - c.x, t.y - c.y) <= sp.width / 2 + rad(t) && c.t < bt) { best = t; bt = c.t; }
      }
      if (!best) { emit(world, { type: 'swapMiss', who: f.side, x1, y1, x2, y2 }); return true; }
      const fx = f.x, fy = f.y;
      emit(world, { type: 'swap', who: f.side, to: best.side, x1: fx, y1: fy, x2: best.x, y2: best.y });
      f.x = best.x; f.y = best.y; f.px = f.x; f.py = f.y;
      best.x = fx; best.y = fy; best.px = fx; best.py = fy;
      f.kx = f.ky = best.kx = best.ky = 0;
      best.tether = null;
      if (tryHit(world, f, best, 0.01, -ax, -ay, 0, sp.daze, 'swap')) emit(world, { type: 'spellHit', who: f.side, dmg: 0 });
      return true;
    }
    case 'totem': {
      for (const old of mine(world, f, 'totem')) { drop(world, old); emit(world, { type: 'totemFall', who: f.side, x: old.x, y: old.y }); }
      const p = clampToBounds(world, f.x + ax * sp.range, f.y + ay * sp.range, 20);
      add(world, { kind: 'totem', owner: f.side, team: f.team, x: p.x, y: p.y, r: sp.r, life: sp.life, cd: 0.45 });
      emit(world, { type: 'totem', who: f.side, x: p.x, y: p.y });
      return true;
    }
    case 'hush':
      add(world, { kind: 'hush', owner: f.side, team: f.team, x: f.x + ax * 26, y: f.y + ay * 26, ang: f.aim, life: sp.life, danger: 30 });
      emit(world, { type: 'hushCast', who: f.side, x: f.x, y: f.y });
      return true;
    case 'well': {
      const p = clampToBounds(world, f.x + ax * sp.range, f.y + ay * sp.range, 20);
      add(world, { kind: 'well', owner: f.side, team: f.team, x: p.x, y: p.y, r: sp.r, life: sp.life, danger: sp.r });
      emit(world, { type: 'wellOpen', who: f.side, x: p.x, y: p.y, r: sp.r });
      return true;
    }
    case 'rewind':
      for (const old of mine(world, f, 'rewind')) drop(world, old);
      add(world, { kind: 'rewind', owner: f.side, team: f.team, x: f.x, y: f.y, hp: f.hp, life: sp.delay });
      emit(world, { type: 'hourglass', who: f.side, x: f.x, y: f.y });
      return true;
    case 'ricochet':
      add(world, { kind: 'spark', owner: f.side, team: f.team, x: f.x + ax * 26, y: f.y + ay * 26, ang: f.aim, life: sp.life, n: 0, danger: 20 });
      emit(world, { type: 'sparkCast', who: f.side, x: f.x, y: f.y });
      return true;
    case 'leech': {
      let best = null, bd = Infinity;
      for (const t of foes) {
        const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy) || 1;
        if (d > sp.range + rad(t) || Math.abs(angleDiff(Math.atan2(dy, dx), f.aim)) > sp.half + rad(t) / d) continue;
        if (wallCut(world, f.x, f.y, t.x, t.y) < 1) continue;
        if (d < bd) { bd = d; best = t; }
      }
      if (!best) { emit(world, { type: 'leechMiss', who: f.side, x: f.x + ax * sp.range, y: f.y + ay * sp.range, x2: f.x, y2: f.y }); return true; }
      for (const old of mine(world, f, 'leech')) drop(world, old);
      add(world, { kind: 'leech', owner: f.side, team: f.team, tgt: best.side, x: best.x, y: best.y, x2: f.x, y2: f.y, life: sp.life, tick: 0 });
      emit(world, { type: 'leech', who: f.side, x: best.x, y: best.y });
      return true;
    }
    case 'cage': {
      let cx = f.x + ax * sp.ahead, cy = f.y + ay * sp.ahead;
      let best = null, bd = Infinity;
      for (const t of foes) {
        const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy) || 1;
        if (d > sp.range + rad(t) || Math.abs(angleDiff(Math.atan2(dy, dx), f.aim)) > sp.half) continue;
        if (d < bd) { bd = d; best = t; }
      }
      if (best) { cx = best.x; cy = best.y; }
      const p = clampToBounds(world, cx, cy, 10);
      for (const old of mine(world, f, 'cage')) drop(world, old);
      // Who starts inside: they are trapped, everyone else is kept out.
      add(world, { kind: 'cage', owner: f.side, team: f.team, x: p.x, y: p.y, r: sp.r, life: sp.life, cd: [] });
      emit(world, { type: 'cage', who: f.side, x: p.x, y: p.y, r: sp.r });
      return true;
    }
    case 'blink': {
      const x1 = f.x, y1 = f.y;
      const cut = wallCut(world, f.x, f.y, f.x + ax * sp.range, f.y + ay * sp.range);
      const d = Math.max(0, sp.range * cut - rad(f) - 4);
      const p = clampToBounds(world, f.x + ax * d, f.y + ay * d, rad(f) + 2);
      f.x = p.x; f.y = p.y; f.px = p.x; f.py = p.y;
      f.kx = f.ky = 0; f.tether = null;
      add(world, { kind: 'afterimage', owner: f.side, team: f.team, x: x1, y: y1, r: sp.r, life: sp.delay, ang: f.aim, danger: sp.r });
      emit(world, { type: 'blink', who: f.side, x1, y1, x2: p.x, y2: p.y });
      return true;
    }
    case 'meteor': {
      const p = clampToBounds(world, f.x + ax * sp.range, f.y + ay * sp.range, 20);
      add(world, { kind: 'meteor', owner: f.side, team: f.team, x: p.x, y: p.y, r: sp.r, life: sp.delay, danger: sp.r });
      emit(world, { type: 'meteorCall', who: f.side, x: p.x, y: p.y, r: sp.r });
      return true;
    }
    case 'link': {
      let best = null, bd = Infinity;
      for (const t of foes) {
        const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy) || 1;
        if (d > sp.range + rad(t) || Math.abs(angleDiff(Math.atan2(dy, dx), f.aim)) > sp.half + rad(t) / d) continue;
        if (d < bd) { bd = d; best = t; }
      }
      if (!best) { emit(world, { type: 'leechMiss', who: f.side, x: f.x + ax * sp.range, y: f.y + ay * sp.range, x2: f.x, y2: f.y }); return true; }
      for (const old of mine(world, f, 'link')) drop(world, old);
      f.linkTo = best.side; f.linkT = sp.life; f.linkShare = sp.share;
      add(world, { kind: 'link', owner: f.side, team: f.team, tgt: best.side, x: best.x, y: best.y, x2: f.x, y2: f.y, life: sp.life });
      emit(world, { type: 'link', who: f.side, x: best.x, y: best.y });
      emit(world, { type: 'spellHit', who: f.side, dmg: 0 });
      return true;
    }
    case 'ward': {
      for (const old of mine(world, f, 'ward')) drop(world, old);
      add(world, { kind: 'ward', owner: f.side, team: f.team, x: f.x, y: f.y, r: sp.r, life: sp.life, tick: 0, danger: sp.r * 0.8 });
      emit(world, { type: 'wardRise', who: f.side, x: f.x, y: f.y, r: sp.r });
      return true;
    }
    case 'gale': {
      emit(world, { type: 'gale', who: f.side, x: f.x, y: f.y, aim: f.aim, range: sp.range, half: sp.half });
      const inCone = (x, y, pad = 0) => {
        const dx = x - f.x, dy = y - f.y, d = Math.hypot(dx, dy) || 1;
        return d < sp.range + pad && Math.abs(angleDiff(Math.atan2(dy, dx), f.aim)) < sp.half + pad / d;
      };
      for (const t of foes) {
        if (!inCone(t.x, t.y, rad(t)) || wallCut(world, f.x, f.y, t.x, t.y) < 1) continue;
        const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy) || 1;
        if (tryHit(world, f, t, sp.dmg, dx / d, dy / d, sp.kb, sp.stun, 'gale')) emit(world, { type: 'spellHit', who: f.side, dmg: sp.dmg });
        t.crashT = Math.max(t.crashT, 0.4); t.crashBy = f.side; t.slam = 0;
      }
      // Turn enemy shots around: they are yours now.
      const turn = (a) => { a.ang = Math.atan2(a.y - f.y, a.x - f.x); a.owner = f.side; a.team = f.team; };
      for (const a of world.arcana) {
        if (a.team === f.team || a.ang === undefined || !(['arrow', 'bolt', 'hush', 'spark', 'harpoon', 'crescent'].includes(a.kind) || (ABYSS_SHOTS.has(a.kind) && a.kind !== 'comet' && !(a.kind === 'trident' && a.back))) || !inCone(a.x, a.y, 20)) continue;
        turn(a);
        if (a.x0 !== undefined) { a.x0 = a.x; a.y0 = a.y; }
        if (a.hit) a.hit = [];
        a.t = 0;
        emit(world, { type: 'deflect', who: f.side, x: a.x, y: a.y });
      }
      for (const sh of world.shots) if (sh.team !== f.team && inCone(sh.x, sh.y, 20)) { turn(sh); sh.t = 0; emit(world, { type: 'deflect', who: f.side, x: sh.x, y: sh.y }); }
      for (const b of world.bolts || []) if (b.team !== f.team && inCone(b.x, b.y, 20)) { turn(b); b.t = 0; b.turn = 0; emit(world, { type: 'deflect', who: f.side, x: b.x, y: b.y }); }
      return true;
    }
    case 'pact': {
      const price = Math.min(sp.price, f.hp - 1);
      f.hp -= price;
      f.pactN = sp.hits;
      f.pactT = sp.last;
      f.flash = 0.13;
      emit(world, { type: 'pact', who: f.side, x: f.x, y: f.y, price });
      return true;
    }
  }
  if (ABYSS_SPELL[kind]) { ABYSS_SPELL[kind](world, f, sp); return true; }
  return false;
}

// ---------------------------------------------------------------- per step

// Conditions on fighters. Runs after physics, so tethers can pull bodies back.
export function tickStatuses(world) {
  for (const f of inTurn(world)) {
    if (f.slowT > 0) { f.slowT -= DT; if (f.slowT <= 0) f.slowK = 1; }
    if (f.rootT > 0) f.rootT -= DT;
    if (f.silenceT > 0) f.silenceT -= DT;
    if (f.pactT > 0) { f.pactT -= DT; if (f.pactT <= 0) f.pactN = 0; }
    if (f.flourishT > 0) { f.flourishT -= DT; if (f.flourishT <= 0) f.flourish = 0; }
    if (f.hookT > 0) {
      f.hookT -= DT;
      const h = world.fighters[f.hookTo];
      if (f.hookT <= 0 || !alive(h) || f.st === 'dead' || Math.hypot(h.x - f.x, h.y - f.y) > 560) {
        f.hookT = 0; f.hookTo = -1;
        for (const r of mine(world, f, 'rope')) drop(world, r);
      }
    }
    // Thrown by a gong (or a gale) into something solid: a second crash.
    if (f.crashT > 0 && f.slam > 160 && f.st !== 'dead') {
      const by = world.fighters[f.crashBy];
      f.crashT = 0;
      emit(world, { type: 'crash', who: f.crashBy, x: f.x, y: f.y });
      const c = by?.weapon?.crash || { dmg: 12, stun: 0.45 };
      if (by) weaponHit(world, by, f, c.dmg, 0, 0, 0, c.stun, 'crash');
    }
    f.slam = 0;
    if (f.st === 'dead') { f.bleedN = 0; f.tether = null; continue; }
    if (f.bleedN > 0) {
      f.bleedT -= DT;
      f.bleedTick += DT;
      if (f.bleedTick >= 0.5) {
        f.bleedTick -= 0.5;
        const src = world.fighters[f.bleedBy];
        const dps = src?.weapon?.bleed?.dps ?? 2.2;
        if (src) weaponHit(world, src, f, dps * f.bleedN * 0.5, 0, 0, 0, 0, 'bleed');
      }
      if (f.bleedT <= 0) { f.bleedN = 0; f.bleedTick = 0; }
    }
    const tt = f.tether;
    if (tt) {
      tt.t -= DT;
      if (tt.t <= 0) { f.tether = null; emit(world, { type: 'chainBreak', who: f.side, x: f.x, y: f.y }); continue; }
      const dx = f.x - tt.x, dy = f.y - tt.y, d = Math.hypot(dx, dy);
      if (d > tt.len) {
        const nx = dx / d, ny = dy / d;
        f.x = tt.x + nx * tt.len;
        f.y = tt.y + ny * tt.len;
        const vn = f.vx * nx + f.vy * ny, kn = f.kx * nx + f.ky * ny;
        if (vn > 0) { f.vx -= vn * nx; f.vy -= vn * ny; }
        if (kn > 0) { f.kx -= kn * nx * 1.6; f.ky -= kn * ny * 1.6; }
      }
    }
  }
  abyssStatuses(world);
}

const seg = { x: 0, y: 0, t: 0 };

// Bounce a moving thing off the ring edge, a room's sides, or stone walls.
// Returns true if it bounced this step.
export function bounce(world, a, nx, ny) {
  const R = world.room;
  if (R) {
    let hit = false;
    if (nx < -R.hw || nx > R.hw) { a.ang = wrapAngle(Math.PI - a.ang); hit = true; }
    if (ny < -R.hh || ny > R.hh) { a.ang = wrapAngle(-a.ang); hit = true; }
    if (hit) return true;
  } else {
    const lim = Math.min(EDGE_R, world.borderR + 30);
    if (fieldNorm(world, nx, ny) > lim) {
      const d = Math.hypot(nx, ny) || 1;
      // Reflect the heading about the edge's normal.
      const ux = nx / d, uy = ny / d;
      let vx = Math.cos(a.ang), vy = Math.sin(a.ang);
      const dot = vx * ux + vy * uy;
      vx -= 2 * dot * ux; vy -= 2 * dot * uy;
      a.ang = Math.atan2(vy, vx);
      return true;
    }
  }
  for (const w of world.walls) {
    if (wallCut({ walls: [w] }, a.x, a.y, nx, ny) < 1) {
      const tx = (w.x2 - w.x1) / w.len, ty = (w.y2 - w.y1) / w.len;
      const vx = Math.cos(a.ang), vy = Math.sin(a.ang);
      const along = vx * tx + vy * ty;
      a.ang = Math.atan2(2 * along * ty - vy, 2 * along * tx - vx);
      return true;
    }
  }
  return false;
}

function struckBy(world, src, a, r) {
  for (const o of enemies(world, src)) if (alive(o) && Math.hypot(o.x - a.x, o.y - a.y) < rad(o) + r) return o;
  return null;
}

export function updateArcana(world) {
  const list = world.arcana;
  const items = list.slice();
  for (let i = items.length - 1; i >= 0; i--) {
    const a = items[i];
    if (!list.includes(a)) continue;
    const src = world.fighters[a.owner];
    a.t += DT;
    let done = a.t >= a.life;
    switch (a.kind) {
      case 'arrow': {
        const w = src.weapon.arrow || { speed: 900, grow: 1 / 380, maxMul: 2 };
        const nx = a.x + Math.cos(a.ang) * w.speed * DT, ny = a.y + Math.sin(a.ang) * w.speed * DT;
        if (outOfBounds(world, nx, ny) || wallCut(world, a.x, a.y, nx, ny) < 1) { emit(world, { type: 'arrowStop', who: a.owner, x: a.x, y: a.y }); done = true; break; }
        a.x = nx; a.y = ny;
        const t = struckBy(world, src, a, 8);
        if (t) {
          const flown = Math.hypot(a.x - a.x0, a.y - a.y0);
          const mul = Math.min(w.maxMul, 1 + flown * w.grow);
          weaponHit(world, src, t, a.dmg * mul, Math.cos(a.ang), Math.sin(a.ang), a.kb, a.stun, 'arrow');
          emit(world, { type: 'arrowHit', who: a.owner, x: a.x, y: a.y, far: mul > 1.6 });
          done = true;
        }
        break;
      }
      case 'chakram': {
        const c = src.weapon.chakram || { out: 300, speed: 720, back: 860, catchSpirit: 10, backMul: 1.3 };
        if (src.st === 'dead') { src.chakOut = false; done = true; break; }
        if (!a.back) {
          const nx = a.x + Math.cos(a.ang) * c.speed * DT, ny = a.y + Math.sin(a.ang) * c.speed * DT;
          if (outOfBounds(world, nx, ny) || wallCut(world, a.x, a.y, nx, ny) < 1) { a.back = 1; emit(world, { type: 'clang', who: a.owner, x: a.x, y: a.y }); }
          else { a.x = nx; a.y = ny; a.gone += c.speed * DT; if (a.gone >= c.out) a.back = 1; }
        } else {
          const dx = src.x - a.x, dy = src.y - a.y, d = Math.hypot(dx, dy) || 1;
          a.ang = Math.atan2(dy, dx);
          const k = Math.min(d, c.back * DT);
          a.x += dx / d * k; a.y += dy / d * k;
          if (d < rad(src) + 14) {
            src.chakOut = false;
            src.spirit = Math.min(SPIRIT_MAX, src.spirit + c.catchSpirit);
            emit(world, { type: 'catch', who: a.owner, x: src.x, y: src.y });
            done = true;
            break;
          }
        }
        const seen = a.back ? a.hitBack : a.hitOut;
        for (const o of enemies(world, src)) {
          if (!alive(o) || seen.includes(o.side) || Math.hypot(o.x - a.x, o.y - a.y) > rad(o) + 18) continue;
          seen.push(o.side);
          const mul = a.back ? c.backMul : 1;
          weaponHit(world, src, o, a.dmg * mul, Math.cos(a.ang), Math.sin(a.ang), a.kb, a.stun, 'chakram');
        }
        if (done) src.chakOut = false;
        break;
      }
      case 'flame': {
        a.tick += DT;
        if (a.tick >= 0.25) {
          a.tick -= 0.25;
          const dps = src.weapon.flame?.dps ?? 11;
          for (const o of enemies(world, src)) if (alive(o) && Math.hypot(o.x - a.x, o.y - a.y) < a.r + rad(o) * 0.5) weaponHit(world, src, o, dps * 0.25, 0, 0, 0, 0, 'flame');
        }
        break;
      }
      case 'echo': {
        if (!done) break;
        // The reflection cuts once, exactly where and how the vessel swung.
        const w = src.weapon;
        const fake = { weapon: w, r: rad(src) };
        let hit = false;
        for (const o of enemies(world, src)) {
          if (!alive(o)) continue;
          const dx = o.x - a.x, dy = o.y - a.y, d = Math.hypot(dx, dy) || 1;
          const off = Math.abs(angleDiff(Math.atan2(dy, dx), a.ang));
          if (!swingReaches(fake, o, a.spin, d, off)) continue;
          if (wallCut(world, a.x, a.y, o.x, o.y) < 1) continue;
          weaponHit(world, src, o, a.dmg, dx / d, dy / d, a.kb, a.stun, 'echo');
          hit = true;
        }
        emit(world, { type: 'echoCut', who: a.owner, x: a.x, y: a.y, aim: a.ang, combo: a.combo, hit });
        break;
      }
      case 'void': {
        const c = src.weapon.void || { pull: 250, dmg: 18, core: 80 };
        for (const o of enemies(world, src)) {
          if (!alive(o)) continue;
          const d = Math.hypot(o.x - a.x, o.y - a.y);
          if (d < a.r + rad(o)) drag(o, a.x, a.y, c.pull * (0.45 + 0.55 * (1 - d / (a.r + rad(o)))) * DT);
        }
        if (done) {
          emit(world, { type: 'voidPop', who: a.owner, x: a.x, y: a.y, r: c.core });
          for (const o of enemies(world, src)) {
            if (!alive(o)) continue;
            const dx = o.x - a.x, dy = o.y - a.y, d = Math.hypot(dx, dy);
            if (d < c.core + rad(o)) weaponHit(world, src, o, c.dmg, d > 1 ? dx / d : 1, d > 1 ? dy / d : 0, 200, 0.3, 'void');
          }
        }
        break;
      }
      case 'totem': {
        const sp = SPELLS.totem;
        // Foes who walk into it knock it over.
        const trample = enemies(world, src).find((o) => alive(o) && Math.hypot(o.x - a.x, o.y - a.y) < rad(o) + 16);
        if (trample) { emit(world, { type: 'totemFall', who: a.owner, x: a.x, y: a.y }); done = true; break; }
        a.cd -= DT;
        if (a.cd <= 0 && src.st !== 'dead') {
          let best = null, bd = sp.sight;
          for (const o of enemies(world, src)) {
            if (!alive(o)) continue;
            const d = Math.hypot(o.x - a.x, o.y - a.y);
            if (d < bd && wallCut(world, a.x, a.y, o.x, o.y) >= 1) { bd = d; best = o; }
          }
          if (best) {
            a.cd = sp.every;
            const ang = Math.atan2(best.y - a.y, best.x - a.x);
            add(world, { kind: 'bolt', owner: a.owner, team: a.team, x: a.x + Math.cos(ang) * 14, y: a.y + Math.sin(ang) * 14, ang, life: 1.4, danger: 14 });
            emit(world, { type: 'totemShoot', who: a.owner, x: a.x, y: a.y });
          }
        }
        if (done) emit(world, { type: 'totemFall', who: a.owner, x: a.x, y: a.y });
        break;
      }
      case 'bolt': {
        const sp = SPELLS.totem;
        const nx = a.x + Math.cos(a.ang) * sp.speed * DT, ny = a.y + Math.sin(a.ang) * sp.speed * DT;
        if (outOfBounds(world, nx, ny) || wallCut(world, a.x, a.y, nx, ny) < 1) { done = true; emit(world, { type: 'shotPop', who: a.owner, x: a.x, y: a.y, id: -a.id }); break; }
        a.x = nx; a.y = ny;
        const t = struckBy(world, src, a, 8);
        if (t) {
          if (tryHit(world, src, t, sp.dmg, Math.cos(a.ang), Math.sin(a.ang), sp.kb, 0.1, 'totem')) emit(world, { type: 'spellHit', who: a.owner, dmg: sp.dmg });
          emit(world, { type: 'shotPop', who: a.owner, x: a.x, y: a.y, id: -a.id });
          done = true;
        }
        break;
      }
      case 'hush': {
        const sp = SPELLS.hush;
        // Drifts, and leans a little toward its target.
        const tgt = foeOf(world, src);
        if (alive(tgt)) a.ang = wrapAngle(a.ang + clamp(angleDiff(Math.atan2(tgt.y - a.y, tgt.x - a.x), a.ang), -0.9 * DT, 0.9 * DT));
        const nx = a.x + Math.cos(a.ang) * sp.speed * DT, ny = a.y + Math.sin(a.ang) * sp.speed * DT;
        if (outOfBounds(world, nx, ny) || wallCut(world, a.x, a.y, nx, ny) < 1) { done = true; break; }
        a.x = nx; a.y = ny;
        const t = struckBy(world, src, a, sp.radius);
        if (t) {
          if (tryHit(world, src, t, sp.dmg, Math.cos(a.ang), Math.sin(a.ang), 60, 0.1, 'hush')) {
            emit(world, { type: 'spellHit', who: a.owner, dmg: sp.dmg });
            t.silenceT = Math.max(t.silenceT, sp.silence);
            const s = Math.min(t.spirit, sp.steal);
            t.spirit -= s;
            src.spirit = Math.min(SPIRIT_MAX, src.spirit + s);
            emit(world, { type: 'silence', who: a.owner, to: t.side, x: t.x, y: t.y });
          }
          done = true;
        }
        if (done) emit(world, { type: 'hushPop', who: a.owner, x: a.x, y: a.y });
        break;
      }
      case 'well': {
        const sp = SPELLS.well;
        for (const o of enemies(world, src)) {
          if (!alive(o)) continue;
          const d = Math.hypot(o.x - a.x, o.y - a.y);
          if (d < a.r + rad(o)) drag(o, a.x, a.y, sp.pull * (0.35 + 0.65 * (1 - d / (a.r + rad(o)))) * DT);
        }
        if (done) {
          emit(world, { type: 'wellPop', who: a.owner, x: a.x, y: a.y, r: sp.core });
          for (const o of enemies(world, src)) {
            if (!alive(o)) continue;
            const dx = o.x - a.x, dy = o.y - a.y, d = Math.hypot(dx, dy);
            if (d < sp.core + rad(o) && tryHit(world, src, o, sp.dmg, d > 1 ? dx / d : 1, d > 1 ? dy / d : 0, sp.kb, 0.35, 'well')) emit(world, { type: 'spellHit', who: a.owner, dmg: sp.dmg });
          }
        }
        break;
      }
      case 'rewind': {
        if (!done || src.st === 'dead') break;
        const p = clampToBounds(world, a.x, a.y, rad(src));
        const back = Math.max(0, a.hp - src.hp) * (src.spell?.back ?? SPELLS.rewind.back);
        emit(world, { type: 'rewind', who: a.owner, x1: src.x, y1: src.y, x2: p.x, y2: p.y, amount: back });
        src.x = p.x; src.y = p.y; src.px = p.x; src.py = p.y;
        src.vx = src.vy = src.kx = src.ky = 0;
        src.tether = null;
        src.hp = Math.min(src.maxHp, src.hp + back);
        break;
      }
      case 'spark': {
        const sp = SPELLS.ricochet;
        const nx = a.x + Math.cos(a.ang) * sp.speed * DT, ny = a.y + Math.sin(a.ang) * sp.speed * DT;
        if (bounce(world, a, nx, ny)) {
          a.n += 1;
          emit(world, { type: 'bounce', who: a.owner, x: a.x, y: a.y, n: a.n });
          if (a.n > sp.bounces) { done = true; break; }
        } else { a.x = nx; a.y = ny; }
        const t = struckBy(world, src, a, sp.radius);
        if (t) {
          const dmg = sp.dmg + sp.per * a.n;
          if (tryHit(world, src, t, dmg, Math.cos(a.ang), Math.sin(a.ang), sp.kb, 0.2 + 0.05 * a.n, 'spark')) emit(world, { type: 'spellHit', who: a.owner, dmg });
          emit(world, { type: 'sparkHit', who: a.owner, x: a.x, y: a.y, n: a.n });
          done = true;
        }
        break;
      }
      case 'leech': {
        const sp = SPELLS.leech;
        const t = world.fighters[a.tgt];
        const d = t ? Math.hypot(t.x - src.x, t.y - src.y) : Infinity;
        if (src.st === 'dead' || !alive(t) || d > sp.snap || wallCut(world, src.x, src.y, t.x, t.y) < 1) {
          emit(world, { type: 'leechSnap', who: a.owner, x: (a.x + src.x) / 2, y: (a.y + src.y) / 2 });
          done = true;
          break;
        }
        a.x = t.x; a.y = t.y; a.x2 = src.x; a.y2 = src.y;
        slow(t, sp.slow, 0.2);
        a.tick += DT;
        if (a.tick >= 0.25) {
          a.tick -= 0.25;
          const dmg = sp.dps * 0.25;
          if (tryHit(world, src, t, dmg, 0, 0, 0, 0, 'leech')) {
            src.hp = Math.min(src.maxHp, src.hp + dmg);
            emit(world, { type: 'spellHit', who: a.owner, dmg });
            emit(world, { type: 'drink', who: a.owner, x: t.x, y: t.y, x2: src.x, y2: src.y });
          }
        }
        break;
      }
      case 'harpoon': {
        const nx = a.x + Math.cos(a.ang) * (src.weapon.harpoon?.speed ?? 980) * DT, ny = a.y + Math.sin(a.ang) * (src.weapon.harpoon?.speed ?? 980) * DT;
        if (outOfBounds(world, nx, ny) || wallCut(world, a.x, a.y, nx, ny) < 1) { emit(world, { type: 'arrowStop', who: a.owner, x: a.x, y: a.y }); done = true; break; }
        a.x = nx; a.y = ny;
        const t = struckBy(world, src, a, 10);
        if (t) {
          weaponHit(world, src, t, a.dmg, Math.cos(a.ang), Math.sin(a.ang), 40, a.stun, 'harpoon');
          if (src.weapon.harpoon && src.st !== 'dead') {
            src.hookTo = t.side; src.hookT = src.weapon.harpoon.hold;
            for (const r of mine(world, src, 'rope')) drop(world, r);
            add(world, { kind: 'rope', owner: a.owner, team: a.team, tgt: t.side, x: t.x, y: t.y, x2: src.x, y2: src.y, life: src.weapon.harpoon.hold });
          }
          emit(world, { type: 'arrowHit', who: a.owner, x: a.x, y: a.y, far: false });
          done = true;
        }
        break;
      }
      case 'rope': {
        const t = world.fighters[a.tgt];
        if (!alive(t) || src.hookT <= 0) { done = true; break; }
        a.x = t.x; a.y = t.y; a.x2 = src.x; a.y2 = src.y;
        break;
      }
      case 'incense': {
        const c = src.weapon.incense || { slow: 0.62, heal: 6 };
        for (const o of world.fighters) {
          if (!alive(o) || Math.hypot(o.x - a.x, o.y - a.y) > a.r + rad(o) * 0.5) continue;
          if (o.team === a.team) { if (!o.mon) o.hp = Math.min(o.maxHp, o.hp + c.heal * DT); }
          else slow(o, c.slow, 0.15);
        }
        break;
      }
      case 'stone': {
        if (!done) break;
        emit(world, { type: 'stoneLand', who: a.owner, x: a.x, y: a.y, r: a.r });
        for (const o of enemies(world, src)) {
          if (!alive(o)) continue;
          const dx = o.x - a.x, dy = o.y - a.y, d = Math.hypot(dx, dy);
          if (d < a.r + rad(o) * 0.6) weaponHit(world, src, o, a.dmg, d > 1 ? dx / d : 1, d > 1 ? dy / d : 0, a.kb, a.stun, 'stone');
        }
        break;
      }
      case 'crescent': {
        const c = src.weapon.wave || { speed: 560, w0: 36, w1: 110 };
        const nx = a.x + Math.cos(a.ang) * c.speed * DT, ny = a.y + Math.sin(a.ang) * c.speed * DT;
        if (outOfBounds(world, nx, ny) || wallCut(world, a.x, a.y, nx, ny) < 1) { emit(world, { type: 'arrowStop', who: a.owner, x: a.x, y: a.y }); done = true; break; }
        a.x = nx; a.y = ny;
        a.r = (c.w0 + (c.w1 - c.w0) * Math.min(1, a.t / a.life)) / 2;
        // A crescent is a short bar across its path.
        const px = -Math.sin(a.ang), py = Math.cos(a.ang);
        for (const o of enemies(world, src)) {
          if (!alive(o) || a.hit.includes(o.side)) continue;
          closestOnSegment(o.x, o.y, a.x - px * a.r, a.y - py * a.r, a.x + px * a.r, a.y + py * a.r, seg);
          if (Math.hypot(o.x - seg.x, o.y - seg.y) > rad(o) + 8) continue;
          a.hit.push(o.side);
          weaponHit(world, src, o, a.dmg, Math.cos(a.ang), Math.sin(a.ang), 200, 0.2, 'crescent');
        }
        break;
      }
      case 'whirl': {
        if (src.st === 'dead') { done = true; break; }
        a.x = src.x; a.y = src.y;
        a.tick -= DT;
        if (a.tick <= 0) {
          a.tick = src.weapon.whirl?.every ?? 0.19;
          for (const o of enemies(world, src)) {
            if (!alive(o)) continue;
            const dx = o.x - a.x, dy = o.y - a.y, d = Math.hypot(dx, dy);
            if (d < a.r + rad(o)) weaponHit(world, src, o, a.dmg, d > 1 ? dx / d : 1, d > 1 ? dy / d : 0, 70, 0.1, 'whirl');
          }
        }
        break;
      }
      case 'afterimage': {
        if (!done) break;
        const sp = SPELLS.blink;
        emit(world, { type: 'imageBurst', who: a.owner, x: a.x, y: a.y, r: a.r });
        for (const o of enemies(world, src)) {
          if (!alive(o)) continue;
          const dx = o.x - a.x, dy = o.y - a.y, d = Math.hypot(dx, dy);
          if (d < a.r + rad(o) && tryHit(world, src, o, sp.dmg, d > 1 ? dx / d : 1, d > 1 ? dy / d : 0, sp.kb, 0.25, 'blink')) emit(world, { type: 'spellHit', who: a.owner, dmg: sp.dmg });
        }
        break;
      }
      case 'meteor': {
        if (!done) break;
        const sp = SPELLS.meteor;
        emit(world, { type: 'meteorLand', who: a.owner, x: a.x, y: a.y, r: a.r });
        for (const o of enemies(world, src)) {
          if (!alive(o)) continue;
          const dx = o.x - a.x, dy = o.y - a.y, d = Math.hypot(dx, dy);
          if (d < a.r + rad(o) * 0.5 && tryHit(world, src, o, sp.dmg, d > 1 ? dx / d : 1, d > 1 ? dy / d : 0, sp.kb, 0.4, 'meteor')) emit(world, { type: 'spellHit', who: a.owner, dmg: sp.dmg });
        }
        add(world, { kind: 'pyre', owner: a.owner, team: a.team, x: a.x, y: a.y, r: sp.burn.r, life: sp.burn.life, tick: 0, danger: sp.burn.r });
        break;
      }
      case 'pyre': {
        a.tick += DT;
        if (a.tick >= 0.25) {
          a.tick -= 0.25;
          const sp = SPELLS.meteor;
          for (const o of enemies(world, src)) if (alive(o) && Math.hypot(o.x - a.x, o.y - a.y) < a.r + rad(o) * 0.5 && tryHit(world, src, o, sp.burn.dps * 0.25, 0, 0, 0, 0, 'pyre')) emit(world, { type: 'spellHit', who: a.owner, dmg: sp.burn.dps * 0.25 });
        }
        break;
      }
      case 'link': {
        const t = world.fighters[a.tgt];
        if (src.st === 'dead' || !alive(t) || src.linkT <= 0 || Math.hypot(t.x - src.x, t.y - src.y) > SPELLS.link.snap) {
          if (src.linkT > 0) { src.linkT = 0; src.linkTo = -1; emit(world, { type: 'leechSnap', who: a.owner, x: (a.x + src.x) / 2, y: (a.y + src.y) / 2 }); }
          done = true;
          break;
        }
        a.x = t.x; a.y = t.y; a.x2 = src.x; a.y2 = src.y;
        break;
      }
      case 'ward': {
        const sp = SPELLS.ward;
        a.tick += DT;
        const tickNow = a.tick >= 0.25;
        if (tickNow) a.tick -= 0.25;
        for (const o of world.fighters) {
          if (!alive(o) || Math.hypot(o.x - a.x, o.y - a.y) > a.r) continue;
          if (o.team === a.team) { o.wardT = 0.1; o.wardGuard = sp.guard; }
          else {
            slow(o, sp.slow, 0.15);
            if (tickNow && tryHit(world, src, o, sp.dps * 0.25, 0, 0, 0, 0, 'ward')) emit(world, { type: 'spellHit', who: a.owner, dmg: sp.dps * 0.25 });
          }
        }
        break;
      }
      case 'cage': {
        const sp = SPELLS.cage;
        for (const o of enemies(world, src)) {
          if (!alive(o)) continue;
          const d0 = Math.hypot(o.px - a.x, o.py - a.y), d1 = Math.hypot(o.x - a.x, o.y - a.y);
          const r = rad(o);
          const wasIn = d0 < a.r, isIn = d1 < a.r;
          const touching = Math.abs(d1 - a.r) < r * 0.6;
          if (wasIn === isIn && !touching) continue;
          // Throw them back to the side they came from.
          const nx = d1 > 1 ? (o.x - a.x) / d1 : 1, ny = d1 > 1 ? (o.y - a.y) / d1 : 0;
          const keep = wasIn ? a.r - r - 4 : a.r + r + 4;
          o.x = a.x + nx * keep; o.y = a.y + ny * keep;
          const s = wasIn ? -1 : 1;
          o.kx = nx * 260 * s; o.ky = ny * 260 * s;
          if (!a.cd.includes(o.side)) {
            a.cd.push(o.side);
            if (tryHit(world, src, o, sp.dmg, nx * s, ny * s, 0, 0.2, 'cage')) emit(world, { type: 'spellHit', who: a.owner, dmg: sp.dmg });
            emit(world, { type: 'cageCut', who: a.owner, x: a.x + nx * a.r, y: a.y + ny * a.r });
          }
        }
        // Each foe can be cut once per half second.
        if (a.cd.length && Math.floor(a.t / 0.5) !== Math.floor((a.t - DT) / 0.5)) a.cd.length = 0;
        if (done) emit(world, { type: 'cageFall', who: a.owner, x: a.x, y: a.y, r: a.r });
        break;
      }
      default:
        if (ABYSS_ARC[a.kind] && src) done = ABYSS_ARC[a.kind](world, a, src, done);
    }
    if (done) {
      const k = list.indexOf(a);
      if (k >= 0) { list.splice(k, 1); abyssArcDone(world, a); }
    }
  }
}

// What a mind should fear right now among the arcana: a list of circles.
export function arcanaDangers(world, f) {
  const out = [];
  for (const a of world.arcana) {
    if (a.team === f.team || !a.danger) continue;
    out.push(a);
  }
  return out;
}

// Would casting one of the new spells right now plausibly do something?
export function arcanaCastWouldLand(world, f, o, kind) {
  const sp = f.spell?.base === kind || f.spell === SPELLS[kind] ? f.spell : SPELLS[kind];
  const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 1;
  const off = Math.abs(angleDiff(Math.atan2(dy, dx), f.aim));
  const ahead = Math.cos(off) > 0, lateral = Math.sin(off) * d;
  switch (kind) {
    case 'frost': return d < sp.range + BODY_R && off < sp.half + 0.15;
    case 'swap': return ahead && d < sp.length && lateral < sp.width / 2 + BODY_R;
    case 'totem': return d < sp.sight;
    case 'hush': return ahead && d < 560 && lateral < 60 && o.silenceT <= 0;
    case 'well': {
      const x = f.x + Math.cos(f.aim) * sp.range, y = f.y + Math.sin(f.aim) * sp.range;
      return Math.hypot(o.x - x, o.y - y) < sp.r * 0.8;
    }
    case 'rewind': return f.hp < f.maxHp * 0.9;
    case 'ricochet': return d < 640 && off < 0.5;
    case 'leech': return d < sp.range && off < sp.half;
    case 'cage': return d < sp.range && off < sp.half;
    case 'pact': return d < 220 && f.pactN === 0 && f.hp > 70;
    case 'blink': return d > 160 && d < 520 && off < 0.6;
    case 'meteor': {
      const x = f.x + Math.cos(f.aim) * sp.range, y = f.y + Math.sin(f.aim) * sp.range;
      return Math.hypot(o.x - x, o.y - y) < sp.r * 0.9;
    }
    case 'link': return d < sp.range && off < sp.half && f.linkT <= 0;
    case 'ward': return d < sp.r + 60;
    case 'gale': return d < sp.range && off < sp.half;
    default: return abyssCastWouldLand(world, f, o, kind, sp);
  }
}

// Compact network form. The client rebuilds the same field names.
const r1 = (v) => Math.round((v || 0) * 10) / 10;
const r2 = (v) => Math.round((v || 0) * 100) / 100;
export function packArcana(world) {
  // Thrown things carry where they were thrown from in the x2/y2 slots.
  return world.arcana.map((a) => [a.id, a.kind, r1(a.x), r1(a.y), r1(a.r), r2(a.t), r2(a.life), a.owner, r2(a.ang), r1(a.x2 ?? a.x0), r1(a.y2 ?? a.y0), a.tgt ?? -1, a.back ? 1 : 0, a.n || 0, a.combo || 0, a.spin ? 1 : 0]);
}
const FROM_SLOTS = new Set(['stone', 'harpoon', ...ABYSS_LOBS]);
export function unpackArcana(list) {
  return (list || []).map(([id, kind, x, y, r, t, life, owner, ang, x2, y2, tgt, back, n, combo, spin]) => {
    const a = { id, kind, x, y, r, t, life, owner, ang, x2, y2, tgt, back, n, combo, spin: !!spin };
    if (FROM_SLOTS.has(kind)) { a.x0 = x2; a.y0 = y2; }
    return a;
  });
}
export function packStatus(f) {
  const s = [r2(f.slowT), r2(f.rootT), r2(f.silenceT), f.bleedN || 0, f.flourish || 0, f.pactN || 0, f.chakOut ? 1 : 0, f.venomN || 0, f.phoenixUsed ? 1 : 0];
  s.push(f.tether ? [r1(f.tether.x), r1(f.tether.y), f.tether.len, r2(f.tether.t)] : 0, packAbyss(f));
  return s;
}
export function unpackStatus(f, s) {
  if (!s) return;
  [f.slowT, f.rootT, f.silenceT, f.bleedN, f.flourish, f.pactN] = s;
  f.chakOut = !!s[6];
  f.venomN = s[7] || 0;
  f.phoenixUsed = s[8] || 0;
  f.tether = Array.isArray(s[9]) ? { x: s[9][0], y: s[9][1], len: s[9][2], t: s[9][3] } : null;
  unpackAbyss(f, s[10]);
}
