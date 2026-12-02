// One training bout: a mind fights a partner, and the player's praise turns
// what happened into a single score. Strategy cards switch on and off during
// the bout so the mind learns what each one asks for.

import { DT, DECIDE_EVERY, ARENA_R, BODY_R, MAX_CARDS, PRAISE, DEFAULT_PRAISE, TRAIN_HP } from './constants.js';
import { createWorld, step, foeOf } from './sim.js';
import { isWeaponKind } from './arcana.js';
import { mindController, SENSE_INDEX } from './brain.js';
import { isDrill, makeDrillWorld, drillDuration, DRILLS } from './drills.js';
import { markPoint } from './rules.js';
import { fieldNorm, fieldFor, fieldSafeSpot } from './field.js';
import { scriptedController, PARTNERS } from './partners.js';
import { makeRng } from './rng.js';

// Reward scale per praise point. Rates are per second; others per event.
export const UNIT = {
  hit: 0.1, // per weapon damage dealt
  hurt: -0.1, // per damage taken
  face: 0.35, // per second, times how squarely it faces the foe
  close: 0.5, // per second, times closeness to striking distance
  far: 0.5, // per second, peaks a few steps beyond striking distance
  run: 0.5, // per second, grows with every step of distance from the foe
  dodge: 0.6, // per dodged attack
  spell: 0.1, // per spell damage dealt
  inside: -0.7, // per second outside the ring
  center: 0.4, // per second, times closeness to the middle
  win: 4, // knock-out bonus (half as much scolding for being knocked out)
  care: -0.12, // per swing that hits nothing
  mark: 0.6, // per second, times its closeness to the marker
  herd: 0.6, // per second, times the foe's closeness to the marker
  clear: -0.6, // per second standing where a shot or a marked strike will land
  kill: 0.35, // share of the knock-out bonus for each monster slain in a drill
};
const I_SHOT = SENSE_INDEX.shotSoon, I_COUNT = SENSE_INDEX.shotCount, I_MARK = SENSE_INDEX.inMark, I_LANDS = SENSE_INDEX.markLands;
// How much harm's way the mind is standing in right now, from what it senses.
export function harmsWay(input) {
  return Math.max(input[I_MARK] * input[I_LANDS], input[I_COUNT] > 0 ? input[I_SHOT] : 0);
}
const MARK_FALLOFF = 320;

export const PRAISE_KEYS = PRAISE.map((p) => p.key);

export function positionPraise(pr, d, facing, reach, cd, outside, markDist = Infinity, herdDist = Infinity) {
  return pr.face * UNIT.face * Math.max(0, facing) +
    pr.close * UNIT.close * Math.max(0, Math.min(1, 1 - (d - reach) / 380)) +
    pr.far * UNIT.far * Math.max(0, 1 - Math.abs(d - reach - 220) / 220) +
    pr.run * UNIT.run * Math.min(1, d / 640) +
    (outside ? pr.inside * UNIT.inside : 0) +
    pr.center * UNIT.center * Math.max(0, 1 - cd / ARENA_R) +
    (pr.mark * UNIT.mark * Math.max(0, 1 - markDist / MARK_FALLOFF) +
      pr.herd * UNIT.herd * Math.max(0, 1 - herdDist / MARK_FALLOFF));
}

export function emptyStats() {
  return {
    ticks: 0, dealt: 0, taken: 0, swings: 0, hits: 0, whiffs: 0, rolls: 0, dodges: 0, threats: 0,
    casts: 0, spellHits: 0, spellDmg: 0, aimOn: 0, inReach: 0, outside: 0, distSum: 0, moved: 0,
    ko: 0, died: 0, episodes: 0, markTicks: 0, markDist: 0, herdDist: 0,
    marked: 0, kills: 0, clears: 0,
    // Behavior per command slot (0 = no card, 1..4 = cards) to measure obedience.
    cmd: Array.from({ length: MAX_CARDS + 1 }, () => ({ ticks: 0, dist: 0, center: 0, dealt: 0, taken: 0, spellDmg: 0, dodges: 0 })),
  };
}

export function addStats(a, b) {
  for (const k of Object.keys(a)) if (typeof a[k] === 'number') a[k] += b[k];
  for (let i = 0; i < a.cmd.length; i++) for (const k of Object.keys(a.cmd[i])) a.cmd[i][k] += b.cmd[i][k];
  return a;
}

// Spawn both fighters somewhere sensible but random, facing random ways.
export function spawnPair(rng) {
  const a = rng.range(0, Math.PI * 2);
  const r1 = rng.range(60, 300);
  const x1 = Math.cos(a) * r1, y1 = Math.sin(a) * r1;
  let x2, y2;
  for (let tries = 0; tries < 20; tries++) {
    const b = rng.range(0, Math.PI * 2), r2 = rng.range(60, 360);
    x2 = Math.cos(b) * r2; y2 = Math.sin(b) * r2;
    if (Math.hypot(x2 - x1, y2 - y1) > 230) break;
  }
  return [
    { x: x1, y: y1, aim: rng.range(-Math.PI, Math.PI) },
    { x: x2, y: y2, aim: rng.range(-Math.PI, Math.PI) },
  ];
}

// Sparring rivals are saved foes: 'rival:<id>' partners carry their own mind.
export const isRival = (kind) => typeof kind === 'string' && kind.startsWith('rival:');

export function partnerSpec(kind, ownSpec, rival = null) {
  if (isDrill(kind)) return { name: DRILLS[kind].name, look: ownSpec.look, loadout: ownSpec.loadout };
  if (kind === 'mirror') return { name: 'Mirror', look: ownSpec.look, loadout: ownSpec.loadout };
  if (isRival(kind)) return { name: rival?.name || 'Rival', look: rival?.look || ownSpec.look, loadout: rival?.loadout || ownSpec.loadout };
  const p = PARTNERS[kind] || PARTNERS.straw;
  return { name: p.name, look: p.look, loadout: p.loadout };
}

// Builds a controller for the partner side.
export function makePartner(kind, rng, mirrorParams, mirrorRules = null, rival = null) {
  if (isDrill(kind)) return null;
  if (kind === 'mirror') return mindController(mirrorParams, mirrorRules);
  if (isRival(kind)) return rival?.params ? mindController(rival.params, rival.rules || null) : scriptedController('brawler', rng);
  return scriptedController(kind, rng);
}

// A command schedule. With practiced cards, about half the bouts drill a single
// card from start to finish (a clean signal for what that card asks for); the
// rest switch every 3-6 s so the mind also learns to change plans mid-fight.
// Cards with a target get a marker. Picked spots move every few seconds so the
// mind learns to follow the marker rather than memorise a place.
// `hold` forces one card (or -1 for none). `ghost` (a card index) works out
// that card's markers without telling the mind, to measure where it would go anyway.
// `cardsOnly` keeps one of the selected cards active throughout training.
function randomMark(rng) {
  const a = rng.range(0, Math.PI * 2), r = Math.sqrt(rng.next()) * 330;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}
export const targetOf = (places, i) => {
  const t = i >= 0 ? places[i] : null;
  return t === true ? 'spot' : t && t !== 'none' ? t : null;
};
function segmentsFor(rng, cmd, duration, places, ghost = -1) {
  const target = targetOf(places, ghost >= 0 ? ghost : cmd);
  if (!target) return [{ until: Infinity, cmd }];
  const segs = [];
  let t = 0;
  while (t < duration) {
    const len = rng.range(4, 7);
    segs.push({ until: t + len, cmd, target, mark: target === 'spot' ? randomMark(rng) : null, ghost: ghost >= 0 });
    t += len;
  }
  segs[segs.length - 1].until = Infinity;
  return segs;
}
export function makeSchedule(rng, rotation, duration, hold, places = [], ghost = -1, cardsOnly = false) {
  if (ghost >= 0) return segmentsFor(rng, -1, duration, places, ghost);
  if (hold !== undefined) return segmentsFor(rng, hold, duration, places);
  if (!rotation.length) return [{ until: Infinity, cmd: -1 }];
  if (cardsOnly && rotation.length === 1) return segmentsFor(rng, rotation[0], duration, places);
  if (rng.next() < 0.5) {
    const r = rng.int(rotation.length + (cardsOnly ? 0 : 1));
    return segmentsFor(rng, r === rotation.length ? -1 : rotation[r], duration, places);
  }
  const segs = [];
  let t = 0;
  while (t < duration) {
    const len = rng.range(3, 6);
    let cmd = -1;
    if (cardsOnly || rng.next() < 0.75) cmd = rotation[rng.int(rotation.length)];
    const target = targetOf(places, cmd);
    segs.push({ until: t + len, cmd, target, mark: target === 'spot' ? randomMark(rng) : null });
    t += len;
  }
  return segs;
}

// Follows a schedule for one fighter: switches cards and keeps its marker where
// the active card's target says. Returns the marker point (also when hidden).
export function scheduleFollower(schedule) {
  let i = -1, anchor = null;
  return (world, side) => {
    const f = world.fighters[side];
    let j = Math.max(0, i);
    while (j < schedule.length - 1 && world.time >= schedule[j].until) j++;
    const seg = schedule[j];
    if (j !== i) { i = j; anchor = { x: f.x, y: f.y }; }
    f.cmd = seg.cmd;
    const point = seg.target ? markPoint(world, side, seg.target, seg.mark, anchor) : null;
    f.mark = seg.ghost ? null : point;
    return { seg, point };
  };
}

// Team sizes a training bout can have: one-on-one, or squads of 3, 4 or 5 a side.
export const TEAM_SIZES = [1, 3, 4, 5];
export const teamSize = (n) => (TEAM_SIZES.includes(n) ? n : 1);

/**
 * Lays out a ring bout (not a drill). Fighter 0 is the mind being trained; in
 * team bouts fighters 1..n-1 are copies of it on its side, and the last n are
 * partners on the other side.
 * Returns { world, partners: [controller|null per fighter], allies: [indexes], n }.
 */
export function makeBout({ spec, partner, rival, params, rules, mirrorParams, ring, arena, team, hitstop = false }, rng) {
  const n = teamSize(team);
  const theirs = partnerSpec(partner, spec, rival);
  let specs;
  if (n === 1) {
    const spawn = spawnPair(rng);
    specs = [{ ...spec, ...spawn[0], team: 0 }, { ...theirs, ...spawn[1], team: 1 }];
  } else {
    // Two lines facing each other across the middle, a little ragged.
    const flip = rng.chance(0.5) ? 1 : -1, tilt = rng.range(-0.5, 0.5);
    const c = Math.cos(tilt), s = Math.sin(tilt);
    specs = [];
    for (const t of [0, 1]) for (let k = 0; k < n; k++) {
      const lx = (t ? 1 : -1) * flip * rng.range(190, 250), ly = (k - (n - 1) / 2) * 92 + rng.range(-18, 18);
      const x = lx * c - ly * s, y = lx * s + ly * c;
      const base = t ? theirs : spec;
      specs.push({ ...base, name: t ? `${base.name} ${k + 1}` : k ? `${spec.name} ${k + 1}` : spec.name, x, y, aim: Math.atan2(-y, -x), team: t });
    }
  }
  const field = fieldFor(arena);
  if (field) for (const sp of specs) Object.assign(sp, fieldSafeSpot({ shape: field.shape, pillars: field.pillars }, sp.x, sp.y, 50));
  const world = createWorld({ fighters: specs.map((x) => ({ ...x, hp: TRAIN_HP })), seed: rng.seed(), ring, hitstop, arena });
  // Dummies stay easy to knock out so a beginner mind can find the win at all.
  if (PARTNERS[partner]?.straw || partner === 'wander') for (const f of world.fighters) if (f.team === 1) f.hp = f.maxHp = 100;
  const partners = world.fighters.map((f, i) => {
    if (i === 0) return null;
    if (f.team === 0) return mindController(params, rules || null);
    return makePartner(partner, makeRng(rng.seed()), mirrorParams || params, rules || null, rival);
  });
  return { world, partners, n, allies: world.fighters.map((f, i) => i).filter((i) => i > 0 && world.fighters[i].team === 0) };
}

/**
 * cfg: {
 *   params, spec: {name, look, loadout}, dungeon (for drills),
 *   partner: 'straw' | ... | 'mirror' | 'rival:<id>', mirrorParams, rival: {params, rules, look, loadout, name},
 *   profiles: [freePraise, card1Praise, ...], rotation: [card indexes practiced],
 *   seed, duration, ring: bool, trace: bool,
 *   places: [target id per card, or null], rules: [strict rules per head], schedule (optional precomputed),
 *   hold (optional single card), ghost (card index whose markers are measured but hidden), cardsOnly
 * }
 */
export function runEpisode(cfg) {
  const rng = makeRng(cfg.seed);
  const drill = isDrill(cfg.partner);
  // Team bouts run half again as long: there are more foes to get through.
  const duration = drill ? drillDuration(cfg.duration || 14) : (cfg.duration || 14) * (teamSize(cfg.team) > 1 ? 1.5 : 1);
  let world, bout = null;
  if (drill) {
    world = makeDrillWorld(cfg.partner, cfg.dungeon, rng.seed(), cfg.spec, TRAIN_HP);
  } else {
    const ring = cfg.ring ? { from: ARENA_R, to: 190, start: duration * 0.25, end: duration * 0.9 } : null;
    bout = makeBout({ ...cfg, ring }, rng);
    world = bout.world;
  }
  const teamN = bout ? bout.n : 1;

  const me = mindController(cfg.params, cfg.rules || null);
  const places = cfg.places || [];
  const schedule = cfg.schedule || makeSchedule(rng, cfg.rotation || [], duration, cfg.hold, places, cfg.ghost ?? -1, cfg.cardsOnly);
  const partnerSchedule = cfg.partner === 'mirror' && teamN === 1
    ? makeSchedule(rng, cfg.rotation || [], duration, undefined, places, -1, cfg.cardsOnly) : null;
  const follow = scheduleFollower(schedule);
  const followP = partnerSchedule ? scheduleFollower(partnerSchedule) : null;
  let seg = schedule[0], point = null;

  const stats = emptyStats();
  stats.episodes = 1;
  const f = world.fighters[0];
  const profiles = cfg.profiles.map((p) => ({ ...DEFAULT_PRAISE, ...p }));
  let fitness = 0;
  let actA = {};
  const acts = world.fighters.map(() => ({}));
  const steps = Math.round(duration / DT);
  const trace = cfg.trace ? [] : null;
  const decideDt = DT * DECIDE_EVERY;
  let left = drill ? world.drill.monsters : 1;

  for (let t = 0; t < steps && !world.over; t++) {
    if (t % DECIDE_EVERY === 0) {
      ({ seg, point } = follow(world, 0));
      if (followP) followP(world, 1);
    }
    const pr = profiles[f.cmd + 1] || profiles[0];
    const cs = stats.cmd[f.cmd + 1];

    if (t % DECIDE_EVERY === 0) {
      acts[0] = actA = me.think(world, 0);
      if (bout) for (let i = 1; i < acts.length; i++) if (bout.partners[i]) acts[i] = bout.partners[i].think(world, i);
      // Shaping terms, sampled at decision rate.
      const o = foeOf(world, f);
      const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 1;
      const facing = (dx * Math.cos(f.aim) + dy * Math.sin(f.aim)) / d;
      const reach = f.weapon.reach + BODY_R;
      const cd = world.room ? Math.hypot(f.x, f.y) : fieldNorm(world, f.x, f.y);
      const outside = cd > world.borderR;
      let md = Infinity, hd = Infinity;
      if (point) {
        md = Math.hypot(f.x - point.x, f.y - point.y);
        hd = Math.hypot(o.x - point.x, o.y - point.y);
        stats.markTicks += DECIDE_EVERY;
        stats.markDist += md * DECIDE_EVERY;
        stats.herdDist += hd * DECIDE_EVERY;
      }
      // Monsters waiting to rise are not a foe to face or close on yet.
      const awake = !o.hidden && o !== f;
      if (awake) fitness += decideDt * positionPraise(pr, d, facing, reach, cd, outside, seg.ghost ? Infinity : md, seg.ghost ? Infinity : hd);
      const harm = harmsWay(me.input);
      fitness += decideDt * pr.clear * UNIT.clear * harm;
      const n = DECIDE_EVERY;
      stats.marked += harm * n;
      stats.ticks += n;
      stats.distSum += d * n;
      if (facing > 0.9) stats.aimOn += n;
      if (d < reach + 10) stats.inReach += n;
      if (outside) stats.outside += n;
      stats.moved += Math.hypot(f.vx, f.vy) / 235 * n;
      cs.ticks += n;
      cs.dist += d * n;
      cs.center += cd * n;
      if (trace && t % 6 === 0) trace.push([Math.round(f.x), Math.round(f.y), Math.round(o.x), Math.round(o.y), +f.aim.toFixed(2)]);
    }

    const events = step(world, acts);
    let done = false;
    for (const e of events) {
      switch (e.type) {
        case 'hit':
          if (e.by === 0 && e.to !== 0 && world.fighters[e.to]?.team !== f.team) {
            if (isWeaponKind(e.kind)) fitness += pr.hit * UNIT.hit * e.dmg;
            stats.dealt += e.dmg; stats.hits += e.kind === 'melee' || (isWeaponKind(e.kind) && !e.tick) ? 1 : 0; cs.dealt += e.dmg;
          }
          else if (e.to === 0) { fitness += pr.hurt * UNIT.hurt * e.dmg; stats.taken += e.dmg; cs.taken += e.dmg; }
          break;
        case 'spellHit':
          if (e.who === 0) { fitness += pr.spell * UNIT.spell * e.dmg; stats.spellHits += 1; stats.spellDmg += e.dmg; cs.spellDmg += e.dmg; }
          break;
        case 'swing':
          if (e.who === 0) stats.swings += 1;
          else if (Math.hypot(world.fighters[e.who].x - f.x, world.fighters[e.who].y - f.y) < world.fighters[e.who].weapon.reach + BODY_R + 30) stats.threats += 1;
          break;
        case 'blast':
        case 'bloomErupt':
          if (e.who !== 0) stats.threats += 1;
          break;
        case 'whiff':
          if (e.who === 0) { fitness += pr.care * UNIT.care; stats.whiffs += 1; }
          break;
        case 'roll':
          if (e.who === 0) stats.rolls += 1;
          break;
        case 'cast':
          if (e.who === 0) stats.casts += 1;
          break;
        case 'dodge':
          if (e.who === 0) { fitness += pr.dodge * UNIT.dodge; stats.dodges += 1; cs.dodges += 1; }
          break;
        case 'ko':
          if (e.who === 0) { fitness -= pr.win * UNIT.win * 0.5; stats.died += 1; done = drill || teamN > 1; }
          else if (world.fighters[e.who]?.team !== f.team) {
            if (!drill && teamN === 1) { fitness += pr.win * UNIT.win; stats.ko += 1; break; }
            if (!drill) {
              // Team bouts: a share for every foe that falls (more if it was this mind's
              // blow), and the rest when the last foe goes down.
              fitness += pr.win * UNIT.win * (e.by === 0 ? 0.35 : 0.12);
              stats.kills += 1;
              if (world.over && world.winner === f.team) { fitness += pr.win * UNIT.win * 0.7; stats.ko += 1; }
              break;
            }
            const boss = world.fighters[e.who].mon?.boss;
            fitness += pr.win * UNIT.win * (boss ? 1 : UNIT.kill);
            stats.kills += 1;
            if (boss) left = 0;
            else left -= 1;
            // A cleared room is the drill's knockout.
            if (left <= 0 && !world.fighters.some((x) => x.mon && x.st !== 'dead')) {
              fitness += pr.win * UNIT.win * 0.5;
              stats.ko += 1; stats.clears += 1;
              done = true;
            }
          }
          break;
      }
    }
    if (done) break;
  }
  return { fitness, stats, trace };
}

// Plain-language skill readings from accumulated stats.
export function readSkills(s) {
  const t = Math.max(1, s.ticks);
  const secs = t * DT;
  return {
    aim: s.aimOn / t, // share of time aimed squarely at the foe
    footwork: s.inReach / t, // share of time within striking distance
    accuracy: s.swings ? s.hits / s.swings : 0,
    hitsPerMin: (s.hits + s.spellHits) / secs * 60,
    dodge: s.threats ? Math.min(1, s.dodges / s.threats) : 0,
    spell: s.casts ? s.spellHits / s.casts : 0,
    ratio: s.dealt + s.taken ? s.dealt / (s.dealt + s.taken) : 0.5,
    outside: s.outside / t,
    koRate: s.episodes ? s.ko / s.episodes : 0,
    avgDist: s.distSum / t,
    avgCenter: s.cmd.reduce((a, c) => a + c.center, 0) / t,
    dealtPerMin: s.dealt / secs * 60,
    takenPerMin: s.taken / secs * 60,
    spellPerMin: s.spellDmg / secs * 60,
    dodgesPerMin: s.dodges / secs * 60,
    whiffRate: s.swings ? s.whiffs / s.swings : 0,
    markDist: s.markTicks ? s.markDist / s.markTicks : 0,
    herdDist: s.markTicks ? s.herdDist / s.markTicks : 0,
    clear: 1 - Math.min(1, s.marked / t), // share of time out of harm's way
    marked: s.marked / t,
    killsPerMin: s.kills / secs * 60,
  };
}
