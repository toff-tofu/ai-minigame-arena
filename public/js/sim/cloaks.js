// The deep cloaks: each one bends a single rule of the fight. Their numbers
// live in CLOAKS (constants.js); this file is where they act. Everything is
// plain numbers on the fighter, so worlds stay clone-friendly and the planner
// and the network snapshot can carry them.

import { DT, SPIRIT_MAX } from './constants.js';
import { applyDamage, rad } from './sim.js';
import { slow, TICK_KINDS } from './arcana.js';
import { inTurn } from './turns.js';
import { abyssOutMul, abyssInMul, abyssAfterDamage, abyssKnockout, abyssTick } from './abyss.js';

const emit = (world, e) => world.events.push(e);
const alive = (t) => t && t.st !== 'dead' && !t.hidden;

// Fresh per-fight cloak state for a fighter (merged into freshStatus).
export function freshCloakState() {
  return {
    mirrorCd: 0, hourCd: 0, wispT: 0.6, plagueT: 0, stillT: 0, stormN: 0,
    phoenixUsed: 0, dmgBuff: 1, spiritBuff: 1, furySpeed: 1, wardT: 0,
    venomN: 0, venomT: 0, venomSlow: 0, linkTo: -1, linkT: 0, crashT: 0, crashBy: -1, slam: 0, chargeN: 0,
    swingDrag: 0, fieldSlow: 1,
  };
}

// How hard a hit from src lands, from src's side.
export function outgoingMul(world, src, t, kind) {
  const c = src.cloak;
  let m = (c.dealMul ?? 1) * (src.dmgBuff ?? 1);
  if (c.fury) m *= 1 + c.fury.dmg * (1 - src.hp / src.maxHp);
  if (c.candle) m *= 1 + Math.min(c.candle.max, c.candle.per * Math.floor(world.time / c.candle.every));
  if (c.dice && !TICK_KINDS.has(kind)) {
    const r = world.rng.next();
    if (r < 1 / 6) { m *= c.dice.high; emit(world, { type: 'dice', who: src.side, x: t.x, y: t.y, high: true }); }
    else if (r > 5 / 6) { m *= c.dice.low; emit(world, { type: 'dice', who: src.side, x: t.x, y: t.y, high: false }); }
  }
  return m * abyssOutMul(world, src, t, kind);
}

// How hard a hit lands on t, from t's side (its cloak, venom, wards, a raised coffin lid).
export function incomingMul(world, t, src, kind) {
  let m = 1;
  if (t.venomN > 0) m *= 1 + (t.venomAmp || 0.07) * t.venomN;
  if (t.cloak.shell && t.stillT >= t.cloak.shell.after && kind !== 'burn') m *= t.cloak.shell.mul;
  if (t.wardT > 0) m *= t.wardGuard || 0.6;
  const g = t.weapon?.guard;
  if (g && src && src !== t && t.st === 'attack' && !TICK_KINDS.has(kind)) {
    const toSrc = Math.atan2(src.y - t.y, src.x - t.x);
    let off = Math.abs(((toSrc - t.aim) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
    if (off < g.arc) { m *= g.mul; emit(world, { type: 'block', who: t.side, x: (t.x + src.x) / 2, y: (t.y + src.y) / 2 }); }
  }
  return m * abyssInMul(world, t, src, kind);
}

// After t has taken dmg from src.
export function afterDamage(world, t, src, dmg, kind) {
  // Soul link: the linked foe feels half of it too.
  if (t.linkT > 0 && kind !== 'link' && t.linkTo >= 0) {
    const o = world.fighters[t.linkTo];
    if (alive(o)) applyDamage(world, o, t, dmg * (t.linkShare || 0.5), 0, 0, 0, 0, 'link');
  }
  if (src && src !== t && src.st !== 'dead') {
    const c = src.cloak;
    if (c.lifesteal && kind !== 'burn' && kind !== 'link') src.hp = Math.min(src.maxHp, src.hp + dmg * c.lifesteal);
    if (c.storm && !TICK_KINDS.has(kind) && kind !== 'storm' && kind !== 'mirror') {
      src.stormN += 1;
      if (src.stormN >= c.storm.every && t.st !== 'dead') {
        src.stormN = 0;
        emit(world, { type: 'lightning', who: src.side, x: t.x, y: t.y });
        applyDamage(world, t, src, c.storm.dmg, 0, 0, 60, 0.18, 'storm');
      }
    }
    if (t.cloak.hoarfrost && (kind === 'melee' || kind === 'echo' || kind === 'chakram' || kind === 'arrow' || kind === 'harpoon' || kind === 'stone' || kind === 'crescent' || kind === 'whirl')) {
      slow(src, t.cloak.hoarfrost.slow, t.cloak.hoarfrost.dur);
      emit(world, { type: 'chill', who: t.side, x: src.x, y: src.y });
    }
  }
  // The hourglass thickens time once it has been hurt past half.
  const hg = t.cloak.hourglass;
  if (hg && t.hourCd <= 0 && t.hp > 0 && t.hp < t.maxHp / 2) {
    t.hourCd = hg.cd;
    emit(world, { type: 'timeSlow', who: t.side, x: t.x, y: t.y, r: hg.r });
    for (const o of world.fighters) if (o.team !== t.team && alive(o) && Math.hypot(o.x - t.x, o.y - t.y) < hg.r + rad(o)) slow(o, hg.slow, hg.dur);
  }
  abyssAfterDamage(world, t, src, dmg, kind);
}

// A fighter has just dropped to 0. Returns true if it gets back up.
export function onKnockout(world, t) {
  const c = t.cloak;
  if (abyssKnockout(world, t)) return true;
  if (c.phoenix && !t.phoenixUsed) {
    t.phoenixUsed = 1;
    t.hp = c.phoenix.hp;
    t.st = 'hurt'; t.stun = 0.5; t.stT = 0;
    emit(world, { type: 'rebirth', who: t.side, x: t.x, y: t.y, r: c.phoenix.r });
    for (const o of world.fighters) {
      if (o.team === t.team || !alive(o)) continue;
      const dx = o.x - t.x, dy = o.y - t.y, d = Math.hypot(dx, dy);
      if (d < c.phoenix.r + rad(o)) applyDamage(world, o, t, c.phoenix.dmg, d > 1 ? dx / d : 1, d > 1 ? dy / d : 0, 320, 0.3, 'phoenix');
    }
    return true;
  }
  if (c.martyr && !t.martyrDone) {
    t.martyrDone = 1;
    emit(world, { type: 'martyr', who: t.side, x: t.x, y: t.y, r: c.martyr.r });
    // Burst after the knockout itself is recorded, so a last-two trade is fair.
    world.martyrs = world.martyrs || [];
    world.martyrs.push({ side: t.side, x: t.x, y: t.y });
  }
  return false;
}

// Per step, before physics: auras, wisps, fury, banners, shells.
export function cloakTick(world) {
  const fs = world.fighters;
  if (world.martyrs?.length) {
    for (const m of world.martyrs) {
      const t = fs[m.side], c = t.cloak.martyr;
      for (const o of fs) {
        if (o.team === t.team || !alive(o)) continue;
        const dx = o.x - m.x, dy = o.y - m.y, d = Math.hypot(dx, dy);
        if (d < c.r + rad(o)) applyDamage(world, o, t, c.dmg, d > 1 ? dx / d : 1, d > 1 ? dy / d : 0, 380, 0.35, 'martyr');
      }
    }
    world.martyrs.length = 0;
  }
  for (const f of fs) { f.dmgBuff = 1; f.spiritBuff = 1; }
  for (const f of inTurn(world)) {
    if (f.mirrorCd > 0) f.mirrorCd -= DT;
    if (f.hourCd > 0) f.hourCd -= DT;
    if (f.wardT > 0) f.wardT -= DT;
    if (f.linkT > 0) { f.linkT -= DT; if (f.linkT <= 0) f.linkTo = -1; }
    if (f.crashT > 0) f.crashT -= DT;
    if (f.venomT > 0) { f.venomT -= DT; if (f.venomT <= 0) f.venomN = 0; }
    const c = f.cloak;
    if (!c.fx || f.st === 'dead') continue;
    // Standing still hardens the shell.
    if (c.shell) f.stillT = Math.hypot(f.vx, f.vy) < 25 && Math.hypot(f.kx, f.ky) < 40 ? f.stillT + DT : 0;
    if (c.fury) f.furySpeed = 1 + c.fury.speed * (1 - f.hp / f.maxHp);
    if (c.banner) {
      for (const o of fs) {
        if (o === f || o.team !== f.team || o.st === 'dead' || Math.hypot(o.x - f.x, o.y - f.y) > c.banner.r) continue;
        o.dmgBuff = Math.max(o.dmgBuff, 1 + c.banner.dmg);
        o.spiritBuff = Math.max(o.spiritBuff, c.banner.spirit);
      }
    }
    if (c.plague) {
      f.plagueT += DT;
      if (f.plagueT >= 0.25) {
        f.plagueT -= 0.25;
        for (const o of fs) if (o.team !== f.team && alive(o) && Math.hypot(o.x - f.x, o.y - f.y) < c.plague.r + rad(o)) applyDamage(world, o, f, c.plague.dps * 0.25, 0, 0, 0, 0, 'plague');
      }
    }
    if (c.wisp) {
      f.wispT -= DT;
      if (f.wispT <= 0) {
        let best = null, bd = c.wisp.r;
        for (const o of fs) {
          if (o.team === f.team || !alive(o)) continue;
          const d = Math.hypot(o.x - f.x, o.y - f.y) - rad(o);
          if (d < bd) { bd = d; best = o; }
        }
        if (best) {
          f.wispT = c.wisp.every;
          const a = world.time * 3 + f.side;
          emit(world, { type: 'zap', who: f.side, x: f.x + Math.cos(a) * 26, y: f.y + Math.sin(a) * 26, x2: best.x, y2: best.y });
          applyDamage(world, best, f, c.wisp.dmg, 0, 0, 40, 0.05, 'wisp');
        } else f.wispT = 0.2;
      }
    }
    if (c.lodestone) {
      for (const o of fs) {
        if (o.team === f.team || !alive(o) || o.cloak.oak) continue;
        const dx = f.x - o.x, dy = f.y - o.y, d = Math.hypot(dx, dy);
        if (d > c.lodestone.r || d < rad(f) + rad(o) + 6) continue;
        const k = c.lodestone.pull * DT * (0.4 + 0.6 * (1 - d / c.lodestone.r)) / (o.mass ?? 1);
        o.x += dx / d * k; o.y += dy / d * k;
      }
    }
  }
  abyssTick(world);
}

// What a cast costs: spirit, or health for the void cloak.
export function spellCostOf(f) {
  const spirit = f.spell.cost * (f.cloak.spellCost ?? 1);
  if (f.cloak.bloodCast) return { spirit: 0, hp: Math.round(spirit * f.cloak.bloodCast) };
  return { spirit: spirit * (f.delve?.spiritCost ?? 1), hp: 0 };
}
export function castReady(f) {
  const c = spellCostOf(f);
  return c.hp ? f.hp > c.hp + 1 : f.spirit >= c.spirit;
}
export const spiritCapped = (v) => Math.min(SPIRIT_MAX, v);
