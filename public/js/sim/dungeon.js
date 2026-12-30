// A dungeon run for a party of up to six vessels: 8 to 10 rooms of monsters,
// traps and breakable things, then a boss room. Each room has a timer; when it
// runs out the candles gutter and the dark closes in from the walls. Clearing
// every monster opens two doors, one safer and one that pays more, and the
// party picks which to walk through (delve-doors.js). Vessels that fell get
// back up in the next room; the run is lost only when the whole party is down
// at once.
//
// Runs in the page (a party of you plus house rivals) and on the server
// (parties of players), exactly like Match.

import { createWorld, step, rad } from './sim.js';
import { mindController } from './brain.js';
import { CombatExperience } from './combat-experience.js';
import { markPoint, headRules } from './rules.js';
import { BODY_R, DT, DECIDE_EVERY, MAX_CARDS, MAX_HP, SPIRIT_MAX, WEAPONS, SPELLS, CLOAKS, cardTarget } from './constants.js';
import { addStrike, initDungeonWorld, spawnMonster, liveMonsters, dropHeart } from './monsters.js';
import { DUNGEON_BY_ID, MONSTERS, ALL, TYPE_LIST, TYPE_INDEX } from './bestiary.js';
import { makeRng } from './rng.js';
import { MODIFIERS_BY_ID, rollDelveModifiers } from './delve-modifiers.js';
import { countVotes, doorXp, nextRoom, openDoor, rollDoors, roomRules, strangeRoom, throughDoor, withDoor } from './delve-doors.js';
import { delveSpell, delveWeapon } from './delve-effects.js';
import { STATES } from './match.js';
import { packArcana, unpackArcana, packStatus, unpackStatus } from './arcana.js';

export const MAX_PARTY = 6;
export const DOOR_X = [-130, 130]; // where the two doors stand in the far wall
// Built on first use: training drills import this file from inside match.js's import chain.
let stateCode = null;
const STATE_CODE_OF = (st) => (stateCode ||= Object.fromEntries(STATES.map((s, i) => [s, i])))[st];
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const TAU = Math.PI * 2;

export const DELVE = {
  reveal: 4, // read the room cards before anything moves
  enter: 1.6, // walking in before monsters wake
  clear: 2.6, // the door opens, then the party walks through
  cheer: 1, // the shorter pause before a choice of doors
  choose: 10, // time to pick a door
  travel: 1.1, // the screen goes dark between rooms
  bossIntro: 3.4,
  reviveShare: 0.5, // health a fallen vessel gets back up with
  clearHeal: 45, // every living vessel mends a heart and a half when a room is cleared
  darkDps: 12,
  // How the dungeon meets a party of one to six. A lone vessel takes every hit
  // meant for a party and has nobody to hold on while it is down, so it faces
  // fewer, softer monsters. Bigger parties face more of them.
  party: {
    hp: [1, 1.18, 1.36, 1.54, 1.72, 1.9],
    bossHp: [0.52, 1.1, 1.7, 2.3, 2.85, 3.4],
    dmg: [0.67, 0.87, 0.97, 1.06, 1.15, 1.23],
    count: [0.8, 1.3, 1.72, 2.1, 2.5, 2.85],
    adds: [0.4, 0.9, 1.4, 1.75, 2.1, 2.4],
  },
  // Each room pays xpRoom more than the one before, so getting deeper always
  // counts. A full clear of nine rooms comes to about 8,200 XP.
  xpRoom: 40, xpBoss: 120, xpWin: 6300,
  // The boss pays in full the first time a player beats a dungeon, then this share.
  repeatShare: 0.25,
  // Rooms with rules of their own (see DOORS).
  starEvery: 2, starDmg: 8, // how often a star falls, and what it does
  blastDmg: 15, // what a fallen monster's blast does
  broodSize: 0.65, broodHp: 0.45, // the two small ones a fallen monster leaves
  guestHp: 0.4, // a boss met on the way, next to the one at the end
  giantBoss: 1.3, // the biggest a strange side makes its boss, so it still fits the room
  napTime: 20, // sleeping monsters wake by themselves after this
  // A boss fight against a player pays this to each side, whatever the dungeon.
  bossFightWin: 400, bossFightLose: 150,
};

// How strong monsters are for a party of n, in a dungeon of a given
// hardness (each deeper dungeon is harder; see DUNGEONS in bestiary.js).
export function partyScale(n, hard = null) {
  const h = { hp: 1, dmg: 0.6, count: 1, pace: 1, bossHp: 0.62, ...hard };
  const P = DELVE.party, k = Math.max(1, Math.min(MAX_PARTY, n)) - 1;
  return {
    hp: P.hp[k] * h.hp, bossHp: P.bossHp[k] * h.hp * h.bossHp, dmg: P.dmg[k] * h.dmg,
    adds: P.adds[k] * Math.sqrt(h.count), count: P.count[k] * h.count, pace: h.pace,
  };
}

// XP a delve pays: for the first room (the second pays twice that, the third
// three times), for the boss and for a full clear, times the dungeon's reward (the Drowned Mire pays five times the Hollow Grove).
export function delveRewards(dungeonId) {
  const D = DUNGEON_BY_ID[dungeonId] || DUNGEON_BY_ID.grove;
  const k = D.reward || 1;
  return { mul: k, room: Math.round(DELVE.xpRoom * k), boss: Math.round(DELVE.xpBoss * k), win: Math.round(DELVE.xpWin * k) };
}

// What a finished run pays one player. Rooms always pay in full.
export function runXp(result, beatenBefore, asBoss = false) {
  if (result.bossFight) return result.won !== asBoss ? DELVE.bossFightWin : DELVE.bossFightLose;
  if (!result.won || !beatenBefore) return result.xp || 0;
  const { boss, win } = delveRewards(result.tier || result.dungeon);
  return result.xp - Math.round((boss + win) * (1 - DELVE.repeatShare));
}

// ---------------------------------------------------------------- room plans

// A run is planned up front from its seed: room sizes, trap layouts, props
// and which monsters come in each wave. `opts.tier` names another dungeon to
// borrow the hardness and pay of.
export function planRun(dungeonId, seed, partySize, opts = {}) {
  const D = DUNGEON_BY_ID[dungeonId] || DUNGEON_BY_ID.grove;
  const rng = makeRng(seed);
  const count = opts.rooms ?? 8 + rng.int(3);
  const tier = DUNGEON_BY_ID[opts.tier] ? opts.tier : D.id;
  const sc = partyScale(partySize, DUNGEON_BY_ID[tier].hard);
  const rooms = [];
  for (let i = 0; i < count; i++) {
    const room = planRoom(D, i, count, rng, sc);
    rooms.push(D.twist ? strangeRoom(room, D.twist, seed) : room);
  }
  const boss = opts.boss && D.bosses.includes(opts.boss) ? opts.boss : rng.pick(D.bosses);
  rooms.push(planBossRoom(D, boss, rng));
  return { dungeon: D.id, tier, seed, rooms, boss };
}

const LAYOUTS = ['scatter', 'cross', 'ring', 'lanes', 'corners', 'checker', 'gauntlet', 'center'];

function planRoom(D, i, count, rng, sc, forceLayout = null) {
  const depth = i / Math.max(1, count - 1);
  const hw = Math.round(430 + rng.int(4) * 30 + depth * 40), hh = Math.round(300 + rng.int(3) * 25 + depth * 20);
  const layout = forceLayout || (i === 0 ? 'scatter' : rng.pick(LAYOUTS));
  const traps = planTraps(D, layout, hw, hh, rng, depth);
  // No candles where the two doors stand.
  const props = planProps(D, hw, hh, rng, traps).filter((p) => p.kind !== 'candles' || p.y > 0 || Math.abs(p.x) > 200);
  // Waves: a budget spent on monsters the depth allows.
  const pool = D.enemies.filter((id) => MONSTERS[id].tier <= 1 + Math.floor(depth * 2.6 + (i > 1 ? 0.5 : 0)));
  const budget = (2.4 + i * 0.6) * sc.count;
  const nWaves = i < 2 ? 1 : i < count - 3 ? 1 + (rng.next() < 0.5 ? 1 : 0) : 2;
  const waves = [];
  for (let w = 0; w < nWaves; w++) {
    let left = budget * (nWaves > 1 ? (w ? 0.5 : 0.62) : 1);
    const list = [];
    let guard = 0;
    while (left > 0.4 && guard++ < 40) {
      const id = rng.pick(pool);
      const def = MONSTERS[id];
      if (def.cost > left + 0.6 && list.length) continue;
      const n = def.pack || 1;
      for (let k = 0; k < n; k++) list.push(id);
      left -= def.cost * (def.pack ? 1.3 : 1);
    }
    waves.push(list);
  }
  const total = waves.reduce((a, w) => a + w.length, 0);
  return { kind: 'room', i, hw, hh, layout, traps, props, waves, limit: Math.min(120, Math.round(45 + total * 6.5)) };
}

// How crowded drill rooms are. Kept apart from the numbers above, so tuning a
// delve never changes what training teaches.
const DRILL_COUNT = 1.07;

// One room on its own, for training drills: a monster den somewhere in the
// descent, a trap-heavy gauntlet, or a boss room.
export function planDrillRoom(dungeonId, seed, kind) {
  const D = DUNGEON_BY_ID[dungeonId] || DUNGEON_BY_ID.grove;
  const rng = makeRng(seed);
  if (kind === 'boss') return planBossRoom(D, rng.pick(D.bosses), rng);
  const count = 8, i = 1 + rng.int(count - 1);
  const layout = kind === 'gauntlet' ? rng.pick(['checker', 'gauntlet', 'lanes', 'cross', 'ring']) : null;
  return planRoom(D, kind === 'gauntlet' ? count - 1 : i, count, rng, { count: DRILL_COUNT }, layout);
}

function planBossRoom(D, boss, rng) {
  const hw = 640, hh = 430;
  const traps = [];
  // A few traps at the edges keep the boss room from being a flat plate.
  const kinds = D.traps.filter((t) => t !== 'blade');
  const k = rng.pick(kinds);
  for (const [x, y] of [[-hw + 110, -hh + 100], [hw - 110, -hh + 100], [-hw + 110, hh - 100], [hw - 110, hh - 100]]) traps.push(makeTrap(k, x, y, rng));
  const props = planProps(D, hw, hh, rng, traps, 0.5);
  return { kind: 'boss', i: -1, hw, hh, layout: 'boss', traps, props, waves: [[boss]], boss, limit: 180 };
}

function makeTrap(type, x, y, rng, extra = {}) {
  const period = 2.6 + rng.next() * 1.6, offset = rng.next() * period;
  switch (type) {
    case 'spikes': return { type, x, y, s: 30, period, offset, ...extra };
    case 'vent': return { type, x, y, ang: extra.ang ?? rng.range(0, TAU), len: 190, period: period + 0.8, offset, ...extra };
    case 'blade': return { type, x, y, len: 92, spin: (rng.chance(0.5) ? 1 : -1) * (1.3 + rng.next() * 0.6), a0: rng.range(0, TAU), ...extra };
    case 'pool': return { type, x, y, rx: 70 + rng.int(40), ry: 46 + rng.int(20), ...extra };
    case 'brambles': return { type, x, y, rx: 56 + rng.int(30), ry: 38 + rng.int(14), ...extra };
    default: return { type, x, y, r: 56, period: period + 0.6, offset, ...extra }; // rune, icicles, embers
  }
}

function planTraps(D, layout, hw, hh, rng, depth) {
  const T = D.traps;
  const out = [];
  const pick = () => rng.pick(T);
  const add = (type, x, y, extra) => {
    // Never at the entrance, where the party walks in.
    if (y > hh - 150 && Math.abs(x) < 170) return;
    if (Math.abs(x) > hw - 40 || Math.abs(y) > hh - 40) return;
    out.push(makeTrap(type, x, y, rng, extra));
  };
  const main = pick(), second = pick();
  switch (layout) {
    case 'scatter':
      for (let n = 0; n < 3 + Math.round(depth * 3); n++) add(rng.chance(0.6) ? main : second, rng.range(-hw + 90, hw - 90), rng.range(-hh + 90, hh - 160));
      break;
    case 'cross':
      for (let k = -2; k <= 2; k++) { if (k) { add('spikes', k * 64, -40); add('spikes', 0, -40 + k * 64); } }
      add(main === 'spikes' ? second : main, 0, -40);
      break;
    case 'ring':
      for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; add(k % 2 ? main : second, Math.cos(a) * hw * 0.55, Math.sin(a) * hh * 0.55 - 20); }
      break;
    case 'lanes':
      for (let y = -hh + 110; y < hh - 120; y += 130) { add(T.includes('vent') ? 'vent' : main, -hw + 50, y, { ang: 0 }); add(T.includes('vent') ? 'vent' : second, hw - 50, y + 65, { ang: Math.PI }); }
      break;
    case 'corners':
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(T.includes('blade') ? 'blade' : main, sx * hw * 0.55, sy * hh * 0.5 - 20);
      add(main, 0, -hh * 0.4);
      break;
    case 'checker':
      for (let x = -3; x <= 3; x++) for (let y = -2; y <= 1; y++) if ((x + y) % 2 === 0 && rng.chance(0.75)) add('spikes', x * 72, y * 72 - 20, { period: 3.2, offset: ((x + y + 8) % 4) * 0.8 });
      break;
    case 'gauntlet':
      for (let x = -hw + 140; x < hw - 100; x += 150) add(x % 300 ? main : second, x, rng.range(-60, 60) - 40);
      break;
    case 'center':
      add(T.includes('blade') ? 'blade' : main, 0, -30, { len: 120 });
      for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.785; add(second, Math.cos(a) * 200, Math.sin(a) * 150 - 30); }
      break;
  }
  return out;
}

// Breakable urns and bone piles, candles, banners and rubble. Nothing here
// blocks anyone: no permanent walls.
function planProps(D, hw, hh, rng, traps, density = 1) {
  const out = [];
  let id = 1;
  const clear = (x, y, r) => traps.every((t) => Math.hypot(t.x - x, t.y - y) > r + (t.r || t.rx || t.s || t.len || 40) + 10);
  const n = Math.round((7 + rng.int(6)) * density);
  for (let k = 0, guard = 0; k < n && guard < 80; guard++) {
    const edge = rng.chance(0.7);
    let x, y;
    if (edge) {
      const side = rng.int(4);
      x = side < 2 ? rng.range(-hw + 40, hw - 40) : (side === 2 ? -hw + 34 : hw - 34);
      y = side < 2 ? (side === 0 ? -hh + 34 : hh - 34) : rng.range(-hh + 40, hh - 40);
    } else { x = rng.range(-hw + 80, hw - 80); y = rng.range(-hh + 80, hh - 80); }
    if (y > hh - 120 && Math.abs(x) < 150) continue;
    if (y < -hh + 120 && Math.abs(x) < 110) continue;
    if (!clear(x, y, 20)) continue;
    const kind = rng.chance(0.55) ? 'urn' : rng.chance(0.5) ? 'bones' : 'skullpile';
    out.push({ id: id++, kind, x: Math.round(x), y: Math.round(y), r: kind === 'urn' ? 14 : 16, breaks: true, heart: kind === 'urn', seed: rng.int(1000) });
    k++;
  }
  // Candles and standing decorations at the walls.
  for (let k = 0; k < 10; k++) {
    const t = (k + 0.5) / 10;
    const top = k % 2 === 0;
    const x = -hw + 60 + t * (hw * 2 - 120);
    if (Math.abs(x) < 120) continue;
    out.push({ id: id++, kind: 'candles', x: Math.round(x), y: top ? -hh + 18 : hh - 14, r: 10, breaks: false, seed: rng.int(1000) });
  }
  return out;
}

// ---------------------------------------------------------------- the run

function emptyStats() { return { dealt: 0, taken: 0, kos: 0, downs: 0, hearts: 0, cards: 0 }; }

export class Dungeon {
  /**
   * vessels: [{ name, look, loadout, params, rules, cards, team? }] (max six)
   * pilot: a player steers the boss, through steerBoss
   */
  constructor({ vessels, dungeon = 'grove', seed = 1, rooms, boss, tier, learn = [], plan = null, pilot = false }) {
    this.vessels = vessels.slice(0, MAX_PARTY);
    this.plan = plan ? { ...plan, rooms: plan.rooms.slice() } : planRun(dungeon, seed, this.vessels.length, { rooms, boss, tier });
    this.D = DUNGEON_BY_ID[this.plan.dungeon];
    this.seed = seed;
    this.scale = partyScale(this.vessels.length, DUNGEON_BY_ID[this.tier].hard);
    this.rewards = delveRewards(this.tier);
    this.controllers = this.vessels.map((v) => mindController(v.params, headRules(v.rules, v.cards || [])));
    this.experience = learn.length ? new CombatExperience(this.vessels, learn, seed) : null;
    this.pilot = pilot ? { mx: 0, my: 0, target: -1, want: null, wantUntil: 0, at: -Infinity } : null;
    this.stats = this.vessels.map(() => emptyStats());
    this.marks = this.vessels.map(() => null);
    this.acts = this.vessels.map(() => ({}));
    this.roomIndex = -1;
    this.roomsCleared = 0;
    this.result = null;
    this.freeze = 0;
    this.acc = 0;
    this.totalTime = 0;
    this.fightTime = 0;
    this.risks = 0; // riskier rooms cleared
    this.xp = 0;
    this.vesselState = this.vessels.map(() => ({ hp: MAX_HP }));
    this.choice = null; // the doors on offer: { doors, votes, pick }
    this.enterRoom(0, []);
  }

  get room() { return this.plan.rooms[this.roomIndex]; }
  // A run saved before dungeons could borrow a hardness has none in its plan.
  get tier() { return this.plan.tier || this.D.id; }
  get isBoss() { return this.room.kind === 'boss'; }
  get roomCount() { return this.plan.rooms.length; }
  // Whether this room ends in two doors. The way to the boss is a single one.
  get forks() { return this.roomIndex + 2 < this.roomCount; }

  // What the door and the dungeon's strange side do to this room.
  get rules() { return roomRules(this.door, this.D); }

  // Builds the world for room i, entered by the door that was picked. Vessels
  // keep their health between rooms.
  enterRoom(i, out, picked = null) {
    this.experience?.endStretch(true);
    this.roomIndex = i;
    this.picked = picked;
    const hurt = this.vesselState.some((v) => v.hp < MAX_HP);
    const door = this.door = picked && openDoor(this.seed, i, picked, nextRoom(this.plan.rooms[i], hurt, this.D.skip));
    this.choice = null;
    if (door) this.plan.rooms[i] = throughDoor(this.plan.rooms[i], door, this.seed, this.plan.boss);
    const behind = this.rules;
    const R = this.room;
    const boss = R.kind === 'boss';
    // The party rests at the last door, so a boss is never met half dead.
    if (boss) for (const v of this.vesselState) v.hp = MAX_HP;
    const health = this.vesselState.map((v) => v.hp);
    const { party, enemy } = rollDelveModifiers(this.seed, i, {
      boss, traps: R.traps.length > 0, allies: this.vessels.length > 1,
      hurt: health.some((hp) => hp < MAX_HP), fallen: health.some((hp) => hp <= 0), dark: !!behind.enemy?.darkNow, idle: behind.idle,
    });
    const P = withDoor(party.effects, behind.party), E = withDoor(enemy.effects, behind.enemy);
    this.modifiers = { party: party.id, enemy: enemy.id };
    this.darkAt = Math.max(0, (E.darkNow ? 0 : R.limit) + (P.darkDelay ?? 0) + (E.darkDelay ?? 0));
    this.darkDuration = 24 * (P.darkDuration ?? 1) * (E.darkDuration ?? 1);
    this.darkRadius = 110 + (P.darkRadius ?? 0) + (E.darkRadius ?? 0);
    const trapPace = (P.trapPace ?? 1) * (E.trapPace ?? 1);
    this.roomTraps = R.traps.map((t) => t.type === 'blade'
      ? { ...t, spin: t.spin * trapPace }
      : { ...t, period: t.period / trapPace, offset: t.offset / trapPace });
    const n = this.vessels.length;
    const fighters = this.vessels.map((v, k) => {
      const x = (k - (n - 1) / 2) * 56;
      return { name: v.name, look: v.look, loadout: v.loadout, team: 0, hp: MAX_HP, x, y: R.hh - 70 - (k % 2) * 26, aim: -Math.PI / 2 };
    });
    const w = createWorld({ fighters, seed: (this.seed * 31 + i * 977) >>> 0, hitstop: true });
    w.room = { hw: R.hw, hh: R.hh };
    w.borderR = 99999;
    w.burnDps = DELVE.darkDps;
    w.traps = this.roomTraps.map((t) => ({ ...t }));
    w.props = R.props.map((p) => ({ ...p }));
    w.delveParty = P;
    w.delveEnemy = {
      ...E,
      trapGuard: (E.trapGuard ?? 1) * (P.enemyTrapDamage ?? 1),
    };
    w.delveFighting = false;
    w.delveCombatTime = 0;
    initDungeonWorld(w, {
      ...this.scale,
      bossHp: this.scale.bossHp * (this.D.ease?.[boss ? R.boss : R.waves[0][0]] ?? 1) * (behind.guest ? DELVE.guestHp : 1),
      adds: this.scale.adds * (behind.guest ? 0.5 : 1) * (this.D.twist?.count ?? 1),
      hp: this.scale.hp * (behind.hp ?? 1),
      dmg: this.scale.dmg * (E.damage ?? 1) * (behind.dmg ?? 1),
      pace: this.scale.pace * (E.pace ?? 1),
    });
    this.baseDmg = w.scale.dmg;
    const vesselEffects = {
      ...P,
      darkGuard: (P.darkGuard ?? 1) * (E.partyDarkDamage ?? 1),
      trapGuard: (P.trapGuard ?? 1) * (E.partyTrapDamage ?? 1),
      spiritRegen: (P.spiritRegen ?? 1) * (E.partySpiritRegen ?? 1),
      spellCooldown: (P.spellCooldown ?? 1) * (E.partySpellCooldown ?? 1),
      spiritCost: (P.spiritCost ?? 1) * (E.partySpiritCost ?? 1),
    };
    // Carry health over; the fallen get back up.
    w.fighters.forEach((f, k) => {
      const prev = this.vesselState[k];
      f.delve = vesselEffects;
      f.weapon = delveWeapon(f.weapon, P);
      resize(f, P);
      f.spell = delveSpell(f.spell, vesselEffects);
      const extra = P.bonusHealth ?? 0;
      f.maxHp = MAX_HP + extra;
      const carried = prev.hp > 0 ? prev.hp : Math.round(MAX_HP * (P.reviveShare ?? DELVE.reviveShare));
      f.hp = Math.min(f.maxHp, carried + extra + (P.entryHeal ?? 0) + (behind.heal ?? 0));
      if (P.fullSpirit) f.spirit = SPIRIT_MAX;
      f.cmd = prev.cmd ?? -1;
    });
    this.world = w;
    this.phase = 'reveal';
    this.phaseT = 0;
    this.spawned = false;
    this.wave = 0;
    this.roomTime = 0;
    this.dark = false;
    this.starT = 0;
    this.boss = null;
    this.marks = this.vessels.map((_, k) => (this.marks[k] && this.marks[k].target !== 'spot' ? this.marks[k] : null));
    out.push({ type: 'room', index: i, boss });
  }

  get chooseLeft() { return this.phase === 'choose' ? Math.max(0, DELVE.choose - this.phaseT) : 0; }
  get timeLeft() { return Math.max(0, this.darkAt - this.roomTime); }

  // Monsters of wave w come out of summoning circles.
  spawnWave(w, out) {
    const R = this.room, world = this.world;
    const wave = R.waves[w];
    if (!wave) return;
    const extra = world.delveEnemy.extraEnemy;
    if (R.kind === 'boss') {
      this.boss = spawnMonster(world, R.boss, 0, -R.hh * 0.32, 1.4, { size: Math.min(DELVE.giantBoss, this.rules.size ?? 1) });
      if (this.pilot) this.boss.mon.pilot = this.pilot;
      if (extra) spawnMonster(world, this.D.enemies[0], R.hw * 0.3, -R.hh * 0.2, 1.4);
      out.push({ type: 'bossIntro', who: this.boss.side, boss: R.boss });
      return;
    }
    const rng = world.rng, { size = 1, asleep = false } = this.rules;
    // One that holds the room alone brings company of the usual kind.
    const list = extra && wave.length ? [...wave, R.alone ? this.D.enemies[0] : wave[0]] : wave;
    list.forEach((type, k) => {
      const def = ALL[type];
      // Spread them over the far two thirds of the room, away from the party.
      let x = 0, y = 0;
      for (let tries = 0; tries < 12; tries++) {
        x = rng.range(-R.hw + 70, R.hw - 70);
        y = rng.range(-R.hh + 70, R.hh * 0.25);
        const near = world.fighters.some((f) => !f.mon && f.st !== 'dead' && Math.hypot(f.x - x, f.y - y) < 230);
        const onTrap = world.traps.some((t) => Math.hypot(t.x - x, t.y - y) < 60);
        if (!near && !onTrap) break;
      }
      const alone = R.alone && k === 0;
      const f = spawnMonster(world, type, x, y, 0.8 + k * 0.12, {
        size: R.alone && !alone ? 1 : def.boss ? Math.min(DELVE.giantBoss, size) : size, tough: alone ? R.alone : 1, asleep: asleep && DELVE.napTime,
      });
      if (def.boss) { this.boss = f; out.push({ type: 'bossIntro', who: f.side, boss: type }); }
    });
    out.push({ type: 'wave', index: w });
  }

  setCommand(side, card, x, y) {
    const w = this.world, f = w.fighters[side];
    if (!f || f.mon) return false;
    const cards = this.vessels[side].cards || [];
    const max = Math.min(MAX_CARDS, cards.length);
    const c = Number.isInteger(card) && card >= 0 && card < max ? card : -1;
    const target = c >= 0 ? cardTarget(cards[c]) : 'none';
    let spot = null;
    if (target === 'spot' && Number.isFinite(x) && Number.isFinite(y)) spot = { x: Math.max(-w.room.hw + 30, Math.min(w.room.hw - 30, x)), y: Math.max(-w.room.hh + 30, Math.min(w.room.hh - 30, y)) };
    const prev = this.marks[side];
    const same = f.cmd === c;
    const changed = !same || !!spot || target === 'here';
    f.cmd = c;
    this.vesselState[side].cmd = c;
    this.marks[side] = target === 'none' ? null : { target, spot: spot || (same ? prev?.spot : null) || null, anchor: same && target !== 'here' && prev?.anchor ? prev.anchor : { x: f.x, y: f.y } };
    this.placeMark(side);
    if (changed) this.stats[side].cards += 1;
    return changed;
  }

  // What the player who is the boss is pressing: a direction to walk, the
  // vessel to aim at, and an attack to use as soon as the boss is ready.
  steerBoss({ mx, my, target, attack }) {
    const p = this.pilot;
    if (!p) return;
    const x = Number(mx) || 0, y = Number(my) || 0, d = Math.max(1, Math.hypot(x, y));
    p.mx = Number.isFinite(d) ? x / d : 0;
    p.my = Number.isFinite(d) ? y / d : 0;
    if (Number.isInteger(target) && this.vessels[target]) p.target = target;
    p.at = this.world.time;
    if (typeof attack !== 'string') return;
    p.want = attack;
    p.wantUntil = this.world.time + 1.2;
  }

  placeMark(side) {
    const m = this.marks[side];
    const f = this.world.fighters[side];
    f.mark = m && liveMonsters(this.world).length ? markPoint(this.world, side, m.target, m.spot, m.anchor) : m && m.target === 'spot' ? m.spot : null;
  }

  update(dtReal, out = []) {
    if (this.freeze > 0) { this.freeze -= dtReal; return out; }
    this.acc += Math.min(dtReal, 0.1);
    while (this.acc >= DT) {
      this.acc -= DT;
      this.tick(out);
      if (this.freeze > 0) { this.acc = 0; break; }
      if (this.result) break;
    }
    return out;
  }

  tick(out) {
    if (this.result) return;
    const w = this.world;
    const n = this.vessels.length;
    if (this.phase === 'reveal') {
      this.phaseT += DT;
      if (this.phaseT >= DELVE.reveal) { this.phase = 'enter'; this.phaseT = 0; }
      return;
    }
    if (this.phase === 'fight') {
      this.roomTime += DT;
      this.fightTime += DT;
      w.delveCombatTime = this.roomTime;
      if (w.delveParty.silent) for (let i = 0; i < n; i++) w.fighters[i].silenceT = 0.5;
      if (this.rules.stars) this.dropStars();
      if (w.delveEnemy.lateDamage && this.roomTime >= 25) w.scale.dmg = this.baseDmg * w.delveEnemy.lateDamage;
    }
    const fighting = this.phase === 'fight' || this.phase === 'clear' || this.phase === 'choose';
    if (fighting && w.tick % DECIDE_EVERY === 0) {
      for (let i = 0; i < n; i++) {
        this.placeMark(i);
        this.acts[i] = w.fighters[i].st === 'dead' ? {} : this.controllers[i].think(w, i);
      }
    } else if (!fighting) {
      for (let i = 0; i < n; i++) this.acts[i] = this.walkIn(i);
    }
    if (this.phase === 'fight') this.experience?.beforeStep(w, this.acts, this.controllers, this.marks);
    const events = step(w, this.acts);
    if (this.phase === 'fight') this.experience?.afterStep(w, events);
    for (const e of events) {
      this.tally(e);
      out.push(e);
      if (e.type === 'ko' && e.who >= n && this.phase === 'fight') this.monsterFell(w.fighters[e.who]);
    }
    if (w.stop > 0) this.freeze = Math.min(w.stop, 0.1);
    this.phaseT += DT;
    this.totalTime += DT;

    switch (this.phase) {
      case 'enter':
        if (this.phaseT >= (this.isBoss ? 0.6 : DELVE.enter * 0.5) && !this.spawned) { this.spawned = true; this.spawnWave(0, out); }
        if (this.phaseT >= (this.isBoss ? DELVE.bossIntro : DELVE.enter)) {
          this.phase = 'fight';
          this.phaseT = 0;
          w.delveFighting = true;
          out.push({ type: 'begin' });
          if (this.darkAt === 0) this.startDark(out);
        }
        break;
      case 'fight': {
        const live = liveMonsters(w);
        // A second wave comes when the first is nearly gone.
        if (this.wave + 1 < this.room.waves.length && live.length <= Math.max(1, Math.floor(this.vessels.length / 3))) {
          this.experience?.endStretch();
          this.wave += 1;
          this.spawnWave(this.wave, out);
        }
        if (!this.dark && this.roomTime >= this.darkAt) this.startDark(out);
        if (!live.length && this.wave + 1 >= this.room.waves.length && w.fighters.some((f) => f.mon)) this.roomClear(out);
        else if (w.fighters.every((f) => f.mon || f.st === 'dead')) this.finish(false, out);
        break;
      }
      case 'clear':
        if (this.phaseT < (this.forks ? DELVE.cheer : DELVE.clear)) break;
        if (this.forks) this.offerDoors(out);
        else this.setOff(out);
        break;
      case 'choose':
        if (this.phaseT >= DELVE.choose) this.settleDoor(out);
        break;
      case 'travel':
        if (this.phaseT >= DELVE.travel) {
          this.saveVessels();
          this.enterRoom(this.roomIndex + 1, out, this.choice?.doors[this.choice.pick]);
        }
        break;
    }
  }

  // Stars fall on or near the vessels, marked on the floor a second ahead.
  dropStars() {
    const w = this.world;
    this.starT -= DT;
    if (this.starT > 0) return;
    const up = w.fighters.filter((f) => !f.mon && f.st !== 'dead');
    if (!up.length) return;
    this.starT = DELVE.starEvery / Math.sqrt(up.length);
    const at = w.rng.pick(up), a = w.rng.range(0, TAU), d = w.rng.range(0, 90);
    addStrike(w, { x: at.x + Math.cos(a) * d, y: at.y + Math.sin(a) * d, r: 62, delay: 1.1, dmg: DELVE.starDmg, team: -1, owner: -1, look: 'star' });
  }

  // What some rooms do when a monster falls.
  monsterFell(f) {
    const w = this.world, { brood, blast } = this.rules;
    if (blast) addStrike(w, { x: f.x, y: f.y, r: 84, delay: 0.9, dmg: DELVE.blastDmg, team: -1, owner: -1, look: 'fire' });
    if (!brood || f.mon.brood || f.mon.boss) return;
    for (const side of [-1, 1]) {
      spawnMonster(w, f.mon.type, f.x + side * 28, f.y, 0.45, { size: DELVE.broodSize, tough: DELVE.broodHp, brood: true });
    }
  }

  setOff(out) {
    this.phase = 'travel';
    this.phaseT = 0;
    out.push({ type: 'travel' });
  }

  offerDoors(out) {
    const hurt = this.world.fighters.some((f) => !f.mon && (f.st === 'dead' || f.hp < MAX_HP));
    this.choice = { doors: rollDoors(this.seed, this.roomIndex + 1, nextRoom(this.plan.rooms[this.roomIndex + 1], hurt, this.D.skip)), votes: this.vessels.map(() => null), pick: null };
    this.phase = 'choose';
    this.phaseT = 0;
    out.push({ type: 'doors' });
  }

  // A player's vote for the left (0) or right (1) door. The party sets off
  // once every player has voted. Bots follow along.
  voteDoor(side, k) {
    if (this.phase !== 'choose' || (k !== 0 && k !== 1) || !this.vessels[side] || this.vessels[side].bot) return false;
    const { votes } = this.choice;
    votes[side] = k;
    if (this.vessels.every((v, i) => v.bot || votes[i] !== null)) this.phaseT = DELVE.choose;
    return true;
  }

  settleDoor(out) {
    this.choice.pick = countVotes(this.choice.doors, this.choice.votes);
    this.setOff(out);
  }

  startDark(out) {
    this.experience?.endStretch();
    const w = this.world;
    this.dark = true;
    w.ring = { from: Math.hypot(this.room.hw, this.room.hh), to: this.darkRadius, start: w.time, end: w.time + this.darkDuration };
    w.borderR = w.ring.from;
    out.push({ type: 'dark' });
  }

  // Before minds take over, vessels walk in through the south door.
  walkIn(i) {
    const f = this.world.fighters[i];
    if (this.phase === 'travel') {
      const x = this.choice ? DOOR_X[this.choice.pick] : 0;
      return { aimAt: -Math.PI / 2, mx: (x - f.x) / 200, my: -1 };
    }
    return { aimAt: -Math.PI / 2, mx: 0, my: this.phaseT < 0.7 ? -0.6 : 0 };
  }

  saveVessels() {
    this.world.fighters.forEach((f, k) => { if (!f.mon) this.vesselState[k] = { hp: f.st === 'dead' ? 0 : Math.min(MAX_HP, f.hp), cmd: f.cmd }; });
  }

  roomClear(out) {
    const w = this.world;
    this.experience?.endStretch();
    this.phase = 'clear';
    this.phaseT = 0;
    this.roomsCleared += 1;
    if (doorXp(this.picked) > 1) this.risks += 1;
    w.ring = null;
    w.borderR = 99999;
    w.delveFighting = false;
    w.sweep = true; // hearts fly to the party
    w.bolts.length = 0;
    w.strikes = w.strikes.filter((s) => s.trap);
    w.beams.length = 0;
    w.tells.length = 0;
    w.waves.length = 0;
    const heal = DELVE.clearHeal * (w.delveParty.clearHeal ?? 1) * (w.delveEnemy.clearHeal ?? 1);
    for (const f of w.fighters) if (!f.mon && f.st !== 'dead') f.hp = Math.min(f.maxHp, f.hp + heal);
    const boss = this.isBoss;
    this.xp += boss ? this.rewards.boss + this.rewards.win : this.rewards.room * (this.roomIndex + 1) * doorXp(this.picked);
    out.push({ type: 'clear', index: this.roomIndex, boss, time: Math.round(this.roomTime) });
    if (boss) this.finish(true, out);
  }

  finish(won, out) {
    if (this.result) return;
    this.experience?.endStretch();
    this.saveVessels();
    this.phase = 'end';
    this.result = {
      won, dungeon: this.plan.dungeon, tier: this.tier, bossFight: !!this.pilot, boss: this.plan.boss, rooms: this.roomsCleared, total: this.roomCount,
      reachedBoss: this.isBoss, bossLeft: won || !this.isBoss || !this.boss ? null : Math.max(0, this.boss.hp / this.boss.maxHp), time: Math.round(this.totalTime), fightTime: Math.round(this.fightTime), risks: this.risks, xp: this.xp, stats: this.stats,
    };
    out.push({ type: 'end', ...this.result });
  }

  tally(e) {
    const s = this.stats, n = this.vessels.length;
    switch (e.type) {
      case 'hit':
        if (e.by >= 0 && e.by < n && e.by !== e.to) s[e.by].dealt += e.dmg;
        if (e.to < n) s[e.to].taken += e.dmg;
        break;
      case 'ko':
        if (e.by >= 0 && e.by < n && e.who >= n) s[e.by].kos += 1;
        if (e.who < n) s[e.who].downs += 1;
        else {
          this.world.enemyFallen = true;
          const heal = this.world.delveEnemy.allyDeathHeal;
          if (heal) for (const f of liveMonsters(this.world)) f.hp = Math.min(f.maxHp, f.hp + heal);
        }
        break;
      case 'pickup': if (e.who < n) s[e.who].hearts += 1; break;
    }
  }

  // ---------------------------------------------------------------- network

  layout() {
    const R = this.room;
    return { dungeon: this.D.id, i: this.roomIndex, n: this.roomCount, kind: R.kind, hw: R.hw, hh: R.hh, limit: this.darkAt, boss: R.boss || null, forks: this.forks, door: this.door, picked: this.picked, modifiers: this.modifiers, traps: this.roomTraps, props: R.props.map((p) => ({ ...p })) };
  }

  snapshot(withLayout = false) {
    return {
      ...packDungeonWorld(this.world), ph: this.phase, ri: this.roomIndex, tl: r1(this.timeLeft),
      ...(this.pilot && this.boss && { cd: this.boss.mon.def.attacks.map((a) => r1(Math.max(0, this.boss.mon.cd[a.id] || 0))) }),
      ...(this.choice && { ch: { ...this.choice, left: r1(this.chooseLeft) } }),
      ...(withLayout && { L: this.layout() }),
    };
  }
}

// A strange side can shrink the party: what hits it, and how it is drawn.
export function resize(f, { size = 1 }) {
  if (size === 1) return;
  f.size = size;
  f.r = BODY_R * size;
}

export function packDungeonWorld(w) {
  return {
    k: w.tick, br: r1(w.borderR), wt: r2(w.time),
    f: w.fighters.map((f) => {
      const a = [r1(f.x), r1(f.y), r2(f.aim), r1(f.hp), STATE_CODE_OF(f.st) ?? 0, r2(f.stT), f.atk.i, f.atk.phase, r2(f.atk.t),
        f.cast.phase, r1(f.spirit), f.cmd, r2(Math.max(0, f.flash)), (f.hidden ? 1 : 0) | (f.air ? 2 : 0),
        r1(f.vx + f.kx), r1(f.vy + f.ky), r2(f.rollDir.x), r2(f.rollDir.y), r2(f.moveX), r2(f.moveY), r2(f.cast.t),
        f.mark ? [r1(f.mark.x), r1(f.mark.y)] : 0];
      if (f.mon) {
        const m = f.mon;
        a.push([TYPE_INDEX[m.type], f.maxHp, m.move ? m.move.id : 0, m.mp, r2(m.mt), r2(m.spawnT), m.phase, r2(m.roar), r1(f.z || 0), m.lurking ? 1 : 0, r2(m.hop), m.size || 1, m.asleep > 0 ? 1 : 0]);
      }
      return a;
    }),
    b: w.bolts.map((b) => [b.id, r1(b.x), r1(b.y), r2(b.ang), b.r, b.look]),
    s: w.strikes.map((s) => [s.id, s.shape === 'line' ? 1 : 0, r1(s.x), r1(s.y), s.r || 0, r1(s.x2 || 0), r1(s.y2 || 0), s.w || 0, r2(s.t), r2(s.delay), s.look, s.trap ? 1 : 0]),
    tl2: w.tells.map((t) => [r1(t.x), r1(t.y), r1(t.x2), r1(t.y2), t.w, r2(t.k), t.look]),
    wv: w.waves.map((x) => [x.id, r1(x.x), r1(x.y), r1(x.r), x.width, x.look, r1(x.startR ?? 0), x.maxR]),
    bm: w.beams.map((x) => [x.id, (x.segs || []).map((s) => s.map(r1)), x.width, r2(x.t), r2(x.dur), x.look]),
    z: w.zones.map((x) => [x.id, r1(x.x), r1(x.y), x.r, r2(x.t), x.life, x.look]),
    lb: w.lobs.map((x) => [x.id, r1(x.x0), r1(x.y0), r1(x.x1), r1(x.y1), r2(x.t), r2(x.dur), x.look, Math.round(x.h)]),
    pk: w.pickups.map((p) => [p.id, r1(p.x), r1(p.y)]),
    pb: w.props.filter((p) => p.broken).map((p) => p.id),
    h: w.hazards.map((h) => [r1(h.x), r1(h.y), h.r, r2(h.t), h.delay, h.owner]),
    wl: w.walls.map((x) => [x.id, r1(x.x1), r1(x.y1), r1(x.x2), r1(x.y2), r2(x.t), x.life, x.owner, x.thick, x.len]),
    sh: w.shots.map((x) => [x.id, r1(x.x), r1(x.y), r2(x.ang), x.owner]),
    ar: packArcana(w),
    fs: w.fighters.map(packStatus),
  };
}

// ---------------------------------------------------------------- client view

// Rebuilds a renderable world from a dungeon snapshot. `layout` is the room's
// static plan (sent once per room). Returns a fresh view when the room changes.
export function dungeonView(snap, vessels, layout, view) {
  if (!view || view.roomIndex !== snap.ri) {
    view = {
      roomIndex: snap.ri,
      room: { hw: layout.hw, hh: layout.hh },
      traps: layout.traps.map((t) => ({ ...t })),
      props: layout.props.map((p) => ({ ...p })),
      fighters: [], hazards: [], walls: [], shots: [], arcana: [], bolts: [], strikes: [], tells: [], waves: [], beams: [], zones: [], lobs: [], pickups: [],
      borderR: 99999, time: 0, tick: 0, layout,
    };
  }
  view.tick = snap.k;
  view.time = snap.wt;
  view.phase = snap.ph;
  view.timeLeft = snap.tl;
  view.choice = snap.ch || null;
  view.bossCd = snap.cd || null;
  view.borderR = snap.br;
  snap.f.forEach((a, i) => {
    let f = view.fighters[i];
    const mon = a[22];
    if (!f) {
      if (mon) {
        const type = TYPE_LIST[mon[0]], def = ALL[type];
        f = { side: i, team: 1, name: def.name, look: null, loadout: { weapon: 'sword', spell: 'none', cloak: 'none' }, r: def.r * (mon[11] || 1), mon: { type, def, size: mon[11] || 1, boss: !!def.boss, cd: {} } };
      } else {
        const v = vessels[i];
        f = { side: i, team: 0, name: v.name, look: v.look, loadout: v.loadout, weapon: WEAPONS[v.loadout.weapon], spell: SPELLS[v.loadout.spell], cloak: CLOAKS[v.loadout.cloak] || CLOAKS.none };
      }
      const effects = withDoor(MODIFIERS_BY_ID[layout.modifiers?.party]?.effects || {}, roomRules(layout.door, DUNGEON_BY_ID[layout.dungeon]).party);
      if (!mon) {
        resize(f, effects);
        if (f.weapon) f.weapon = delveWeapon(f.weapon, effects);
        if (f.spell) f.spell = delveSpell(f.spell, effects);
      }
      const maxHp = MAX_HP + (mon ? 0 : effects.bonusHealth ?? 0);
      Object.assign(f, { maxHp, atk: { i: 0, phase: 0, t: 0 }, cast: { phase: 0, t: 0 }, rollDir: { x: 1, y: 0 }, x: a[0], y: a[1], px: a[0], py: a[1] });
      if (!f.weapon) f.weapon = { reach: 50, arc: 2, combo: [{}] };
      view.fighters[i] = f;
    }
    f.px = f.x; f.py = f.y;
    [f.x, f.y, f.aim, f.hp] = a;
    f.st = STATES[a[4]];
    f.stT = a[5];
    f.atk.i = a[6]; f.atk.phase = a[7]; f.atk.t = a[8];
    f.cast.phase = a[9]; f.spirit = a[10]; f.cmd = a[11]; f.flash = a[12];
    f.hidden = !!(a[13] & 1); f.air = !!(a[13] & 2);
    f.vx = a[14]; f.vy = a[15]; f.kx = 0; f.ky = 0;
    f.rollDir.x = a[16]; f.rollDir.y = a[17]; f.moveX = a[18]; f.moveY = a[19]; f.cast.t = a[20];
    f.mark = a[21] ? { x: a[21][0], y: a[21][1] } : null;
    if (mon) {
      const m = f.mon;
      f.maxHp = mon[1];
      m.move = mon[2] ? m.def.attacks.find((x) => x.id === mon[2]) || null : null;
      m.mp = mon[3]; m.mt = mon[4]; m.spawnT = mon[5]; m.phase = mon[6]; m.roar = mon[7]; f.z = mon[8]; m.lurking = !!mon[9]; m.hop = mon[10]; m.asleep = mon[12] || 0;
    }
  });
  view.fighters.length = snap.f.length;
  view.bolts = snap.b.map(([id, x, y, ang, r, look]) => ({ id, x, y, ang, r, look, speed: 300 }));
  view.strikes = snap.s.map(([id, line, x, y, r, x2, y2, w, t, delay, look, trap]) => ({ id, shape: line ? 'line' : 'circle', x, y, r, x2, y2, w, t, delay, look, trap: !!trap }));
  view.tells = snap.tl2.map(([x, y, x2, y2, w, k, look]) => ({ x, y, x2, y2, w, k, look }));
  view.waves = snap.wv.map(([id, x, y, r, width, look, startR, maxR]) => ({ id, x, y, r, width, look, startR, maxR }));
  view.beams = snap.bm.map(([id, segs, width, t, dur, look]) => ({ id, segs, width, t, dur, look }));
  view.zones = snap.z.map(([id, x, y, r, t, life, look]) => ({ id, x, y, r, t, life, look }));
  view.lobs = snap.lb.map(([id, x0, y0, x1, y1, t, dur, look, h]) => ({ id, x0, y0, x1, y1, t, dur, look, h }));
  view.pickups = snap.pk.map(([id, x, y]) => ({ id, x, y }));
  const broken = new Set(snap.pb);
  for (const p of view.props) p.broken = broken.has(p.id);
  view.hazards = snap.h.map(([x, y, r, t, delay, owner]) => ({ type: 'bloom', x, y, r, t, delay, owner }));
  view.walls = snap.wl.map(([id, x1, y1, x2, y2, t, life, owner, thick, len]) => ({ id, x1, y1, x2, y2, t, life, owner, thick, len }));
  view.shots = (snap.sh || []).map(([id, x, y, ang, owner]) => ({ id, x, y, ang, owner }));
  view.arcana = unpackArcana(snap.ar);
  view.fighters.forEach((f, i) => unpackStatus(f, snap.fs?.[i]));
  return view;
}

// ---------------------------------------------------------------- simple card calls

// Auto cards in a dungeon: a quick read of the room rather than imagining the
// future (monsters would need simulating too). Low on health, hang back; a
// crowd nearby, press; otherwise fight as usual.
export function dungeonCardPick(world, side, vessel) {
  const f = world.fighters[side];
  if (!f || f.st === 'dead') return null;
  const cards = (vessel.cards || []).slice(0, MAX_CARDS);
  const find = (...names) => cards.findIndex((c) => names.includes(c.name));
  const live = (world.nearby?.(f.x, f.y, 450) || world.fighters).filter((o) => o.mon && o.st !== 'dead' && !o.hidden);
  const near = live.filter((o) => Math.hypot(o.x - f.x, o.y - f.y) < 220).length;
  const hp = f.hp / f.maxHp;
  let pick = -1;
  if (hp < 0.3 && find('Guard', 'Flee') >= 0) pick = find('Guard', 'Flee');
  else if (live.some((o) => o.mon.boss) && hp > 0.6 && find('Press') >= 0) pick = find('Press');
  else if (near >= 3 && hp > 0.5 && find('Press') >= 0) pick = find('Press');
  else if (hp < 0.5 && find('Cast') >= 0) pick = find('Cast');
  return pick === f.cmd ? null : { card: pick };
}
