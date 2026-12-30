// Delve: party dungeons. Plans, monsters, traps, bosses and online parties.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeRng } from '../public/js/sim/rng.js';
import { createMind, encodeParams, decodeParams } from '../public/js/sim/brain.js';
import { applyDamage, createWorld, step } from '../public/js/sim/sim.js';
import { DELVE, delveRewards, runXp, Dungeon, planRun, dungeonView, packDungeonWorld, MAX_PARTY } from '../public/js/sim/dungeon.js';
import { dropHeart, initDungeonWorld, liveMonsters, spawnMonster } from '../public/js/sim/monsters.js';
import { spellCostOf } from '../public/js/sim/cloaks.js';
import { HATS, MAX_HP } from '../public/js/sim/constants.js';
import { DOORS, countVotes, doorXp, nextRoom, openDoor, rollDoors, roomRules, throughDoor } from '../public/js/sim/delve-doors.js';
import { PARTY_MODIFIERS, ENEMY_MODIFIERS, rollDelveModifiers } from '../public/js/sim/delve-modifiers.js';
import { DELVE_GLYPHS } from '../public/js/render/delve-glyphs.js';
import { DUNGEONS, DUNGEON_BY_ID, STRANGE_DUNGEONS, MONSTERS, BOSSES, MONSTER_IDS, BOSS_IDS, ALL } from '../public/js/sim/bestiary.js';
import { beatDungeon, deepestOpen, dungeonBefore, dungeonOpen, earnHat, readDelveProgress } from '../public/js/sim/delve-unlocks.js';
import { dailyDelveFor, delveScore } from '../public/js/sim/today.js';
import { captureBattle, restoreBattle } from '../public/js/sim/battle-checkpoint.js';
import { createDelve } from '../server/delve.js';

const rivals = (() => {
  const root = new URL('../public/rivals/', import.meta.url);
  const idx = JSON.parse(readFileSync(new URL('index.json', root)));
  return idx.map((r) => JSON.parse(readFileSync(new URL(r.file, root)))).map((r) => ({ ...r, params: decodeParams(r.params) }));
})();

test('there are thirty monsters and ten bosses, each drawn from a dungeon', () => {
  assert.equal(MONSTER_IDS.length, 30);
  assert.equal(BOSS_IDS.length, 10);
  for (const D of DUNGEONS) {
    assert.equal(D.enemies.length, 6);
    assert.equal(D.bosses.length, 2);
    for (const id of [...D.enemies, ...D.bosses]) assert.equal(ALL[id].biome, D.id, `${id} lives in ${D.id}`);
  }
  // Monsters are weaker than vessels: less health, and no single hit takes much.
  for (const [id, m] of Object.entries(MONSTERS)) {
    assert.ok(m.hp < 240 / 2, `${id} has less than half a vessel's health`);
    for (const a of m.attacks) assert.ok((a.dmg || 0) <= 16, `${id}.${a.id} hits for at most half a heart and a bit`);
  }
  // Bosses have phases, and each phase names attacks the boss really has.
  for (const [id, b] of Object.entries(BOSSES)) {
    assert.ok(b.phases.length >= 3, `${id} has three phases`);
    for (const ph of b.phases) for (const a of ph.attacks) assert.ok(b.attacks.some((x) => x.id === a), `${id} knows ${a}`);
    assert.ok(b.phases.slice(1).every((ph) => ph.adds?.length), `${id} calls adds when it changes phase`);
  }
});

test('a run has 8 to 10 rooms and then a boss room, with traps and no walls', () => {
  for (let seed = 1; seed < 40; seed++) {
    const plan = planRun(DUNGEONS[seed % 5].id, seed, 3);
    const normal = plan.rooms.filter((r) => r.kind === 'room');
    assert.ok(normal.length >= 8 && normal.length <= 10, `seed ${seed}: ${normal.length} rooms`);
    assert.equal(plan.rooms[plan.rooms.length - 1].kind, 'boss');
    assert.ok(plan.rooms.every((r) => r.limit > 0), 'every room has a timer');
    assert.ok(plan.rooms.slice(1).some((r) => r.traps.length), 'rooms have traps');
    assert.ok(plan.rooms.every((r) => r.props.every((p) => !p.solid)), 'no prop blocks movement');
  }
});

function withModifiers(party, enemy, dungeon = 'grove') {
  for (let seed = 1; seed <= 20_000; seed++) {
    const roll = rollDelveModifiers(seed, 0, { traps: planRun(dungeon, seed, 2).rooms[0].traps.length > 0, allies: true });
    if ((!party || roll.party.id === party) && (!enemy || roll.enemy.id === enemy)) {
      return new Dungeon({ vessels: rivals.slice(0, 2), dungeon, seed });
    }
  }
  assert.fail(`missing roll for ${party} and ${enemy}`);
}

test('Delve rolls fifty distinct illustrated modifiers per side', () => {
  assert.equal(PARTY_MODIFIERS.length, 50);
  assert.equal(ENEMY_MODIFIERS.length, 50);
  const all = [...PARTY_MODIFIERS, ...ENEMY_MODIFIERS];
  assert.equal(new Set(all.map((card) => card.id)).size, 100);
  assert.equal(new Set(Object.values(DELVE_GLYPHS)).size, 100);
  for (const card of all) assert.ok(DELVE_GLYPHS[card.id] && Object.keys(card.effects).length);

  const seen = new Set();
  for (let seed = 1; seed <= 500; seed++) {
    const { party, enemy } = rollDelveModifiers(seed, 0);
    seen.add(party.id);
    seen.add(enemy.id);
  }
  assert.equal(seen.size, 100, 'every card can roll');
});

test('each room reveals its own modifiers before the combat clock and enemies start', () => {
  const d = withModifiers('open-well', 'lights-out');
  const first = d.layout().modifiers;
  assert.equal(d.phase, 'reveal');
  assert.equal(d.dark, false);
  assert.equal(spellCostOf(d.world.fighters[0]).spirit, 0);
  assert.deepEqual(d.snapshot(true).L.modifiers, first);
  for (let t = 0; t < DELVE.reveal * 60 - 1; t++) d.tick([]);
  assert.equal(d.world.tick, 0);
  assert.equal(d.world.fighters.length, d.vessels.length);
  const events = [];
  while (d.phase !== 'fight') d.tick(events);
  assert.equal(d.roomTime, 0);
  assert.ok(d.world.ring);
  assert.ok(events.findIndex((e) => e.type === 'dark') > events.findIndex((e) => e.type === 'begin'));

  d.enterRoom(d.roomCount - 1, []);
  const boss = rollDelveModifiers(d.seed, d.roomIndex, { boss: true, traps: true, allies: true, hurt: false, fallen: false });
  assert.equal(d.phase, 'reveal');
  assert.equal(d.layout().kind, 'boss');
  assert.deepEqual(d.layout().modifiers, { party: boss.party.id, enemy: boss.enemy.id });
  assert.equal(d.world.fighters.length, d.vessels.length);
});

test('combat bonuses apply to room vessels and monsters and can stack across sides', () => {
  const d = withModifiers('iron-oath', 'black-iron');
  const w = d.world;
  const vessel = w.fighters[0];
  const enemy = spawnMonster(w, d.D.enemies[0], 0, 0, 0);
  const hp = enemy.hp;
  applyDamage(w, enemy, vessel, 20, 0, 0, 0, 0, 'blast');
  assert.ok(Math.abs((hp - enemy.hp) - 20 * 1.5 * 0.8) < 0.001);

  const health = withModifiers('second-heart');
  const snap = JSON.parse(JSON.stringify(health.snapshot(true)));
  const view = dungeonView(snap, health.vessels, snap.L, null);
  assert.equal(view.fighters[0].maxHp, MAX_HP + 60);
  assert.equal(view.fighters[0].hp, MAX_HP + 60);
  health.saveVessels();
  assert.equal(health.vesselState[0].hp, MAX_HP);

  assert.equal(withModifiers('borrowed-light', 'lights-out').timeLeft, 30);

  const hearts = withModifiers('heart-bloom', 'withered-hearts');
  dropHeart(hearts.world, 0, 0);
  assert.equal(hearts.world.pickups[0].heal, 30);
});

test('every monster and boss can fight a vessel without errors', () => {
  const mind = createMind(makeRng(3));
  for (const type of [...MONSTER_IDS, ...BOSS_IDS]) {
    const w = createWorld({ fighters: [{ name: 'V', look: null, loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth' }, team: 0, x: 0, y: 160, aim: -1.57 }], seed: 9, hitstop: false });
    w.room = { hw: 500, hh: 340 };
    w.borderR = 99999;
    w.traps = [];
    w.props = [];
    initDungeonWorld(w, { hp: 1, dmg: 1 });
    const m = spawnMonster(w, type, 0, -120, 0.2);
    let attacks = 0;
    for (let t = 0; t < 60 * 20; t++) {
      // The vessel just stands, so every attack has a target.
      step(w, [{}]);
      if (w.events.some((e) => e.type === 'windup')) attacks++;
      if (w.fighters[0].hp <= 0) w.fighters[0].hp = w.fighters[0].maxHp, w.fighters[0].st = 'free';
    }
    const once = ALL[type].attacks.every((a) => a.kind === 'explode');
    assert.ok(attacks >= (once ? 1 : 2), `${type} attacked ${attacks} times`);
    assert.ok(Number.isFinite(m.x) && Number.isFinite(m.y), `${type} stays somewhere real`);
    void mind;
  }
});

test('the same seed replays the same dungeon', () => {
  const vessels = rivals.slice(0, 3);
  const run = () => {
    const d = new Dungeon({ vessels, dungeon: 'crypt', seed: 77 });
    for (let t = 0; t < 60 * 50 && !d.result; t++) d.tick([]);
    return { room: d.roomIndex, hp: d.world.fighters.map((f) => Math.round(f.hp * 10)), stats: JSON.stringify(d.stats) };
  };
  assert.deepEqual(run(), run());
});

test('a party of house rivals clears rooms and the run always ends', () => {
  const d = new Dungeon({ vessels: rivals.slice(0, 4), dungeon: 'grove', seed: 5 });
  let rooms = new Set();
  for (let t = 0; t < 60 * 60 * 15 && !d.result; t++) { d.tick([]); rooms.add(d.roomIndex); }
  assert.ok(d.result, 'the run ends');
  assert.ok(d.result.rooms >= 2, `cleared ${d.result.rooms} rooms`);
  assert.ok(rooms.size >= 3, 'walked through several rooms');
  assert.ok(d.result.xp > 0);
});

test('every room pays more than the last, and a lost run keeps that XP', () => {
  const d = new Dungeon({ vessels: rivals.slice(0, 1), dungeon: 'grove', seed: 5 });
  const { room, boss, win } = d.rewards;
  const paid = [];
  for (let i = 0; i < 3; i++) {
    const before = d.xp;
    d.roomClear([]);
    paid.push(d.xp - before);
    d.enterRoom(i + 1, []);
  }
  assert.deepEqual(paid, [room, room * 2, room * 3]);
  d.finish(false, []);
  assert.equal(d.result.xp, room * 6);
  const nineRooms = room * 45;
  assert.ok(nineRooms > (nineRooms + boss + win) * 0.2, 'the rooms are a real share of a full clear');
});

test('good vessels can beat the first dungeon, alone and as a party', () => {
  for (const [size, runs] of [[1, 10], [3, 6]]) {
    let wins = 0;
    for (let k = 0; k < runs && !wins; k++) {
      const vessels = Array.from({ length: size }, (_, i) => rivals[(k + i) % rivals.length]);
      const d = new Dungeon({ vessels, dungeon: 'grove', seed: 40 + k });
      for (let t = 0; t < 60 * 60 * 20 && !d.result; t++) d.tick([]);
      wins += d.result.won;
    }
    assert.ok(wins, `a party of ${size} never won`);
  }
});

test('the party meets the boss at full health, and a loss says how close it was', () => {
  const d = new Dungeon({ vessels: rivals.slice(0, 2), dungeon: 'grove', seed: 5 });
  d.vesselState = [{ hp: 12 }, { hp: 0 }];
  d.enterRoom(d.roomCount - 1, []);
  assert.ok(d.world.fighters.every((f) => f.hp === f.maxHp));
  while (!d.boss) d.tick([]);
  d.boss.hp = d.boss.maxHp / 4;
  d.finish(false, []);
  assert.equal(d.result.bossLeft, 0.25);
});

test('room cards only come up where they do something', () => {
  const last = { boss: true, traps: false, allies: false, hurt: false, fallen: false };
  const idle = ['soft-tread', 'sleepy-gears', 'traitor-tiles', 'braided-ward', 'warm-welcome', 'rising-bough', 'hearth-song', 'grave-tread', 'restless-gears', 'barbed-floor', 'ashen-hearth'];
  for (let seed = 1; seed <= 500; seed++) {
    const { party, enemy } = rollDelveModifiers(seed, 9, last);
    assert.ok(!idle.includes(party.id) && !idle.includes(enemy.id), `${party.id} and ${enemy.id}`);
    if (['duskmantle', 'patient-flame', 'borrowed-light', 'wide-sanctum'].includes(party.id)) assert.equal(enemy.id, 'lights-out');
  }
});

test('dungeons open one at a time, and older saves keep the one they were playing', () => {
  const delve = readDelveProgress();
  assert.deepEqual(delve, { open: 0, beaten: [] });
  assert.equal(beatDungeon(delve, 'frost'), null, 'a guest win opens nothing');
  assert.deepEqual(delve, { open: 0, beaten: ['frost'] }, 'but it is remembered, so its boss pays in full once');
  assert.equal(beatDungeon(delve, 'grove'), 'crypt');
  assert.equal(beatDungeon(delve, 'grove'), null, 'beating it again opens nothing more');
  assert.ok(dungeonOpen(delve, 'crypt') && !dungeonOpen(delve, 'frost'));
  for (const id of ['crypt', 'frost', 'ember', 'bog']) beatDungeon(delve, id);
  assert.equal(delve.open, 4);
  assert.deepEqual(delve.beaten.toSorted(), DUNGEONS.map((D) => D.id).toSorted());
  assert.deepEqual(readDelveProgress(JSON.parse(JSON.stringify(delve)), 'grove'), { open: 4, beaten: DUNGEONS.map((D) => D.id) });

  assert.equal(deepestOpen(readDelveProgress(undefined, 'ember')).id, 'ember');
  assert.equal(readDelveProgress({ open: 99, beaten: ['nowhere'] }).open, 4);
});

test('every boss has a hat, earned once with the first win over it', () => {
  assert.deepEqual(HATS, ['none', ...BOSS_IDS]);
  const progress = {};
  assert.equal(earnHat(progress, 'bishop'), 'bishop');
  assert.equal(earnHat(progress, 'bishop'), null);
  assert.deepEqual(progress.hats, ['bishop']);
});

test('a boss pays in full once per dungeon, then a quarter, and rooms always pay', () => {
  const { boss, win } = delveRewards('crypt');
  const won = { won: true, dungeon: 'crypt', xp: 1000 + boss + win };
  assert.equal(runXp(won, false), won.xp);
  assert.ok(Math.abs(runXp(won, true) - (1000 + (boss + win) / 4)) <= 1);
  assert.equal(runXp({ won: false, dungeon: 'crypt', xp: 700 }, true), 700);
});

// Clears the room at once and waits for the doors.
function clearToDoors(d) {
  d.roomClear([]);
  while (d.phase === 'clear') d.tick([]);
}

test('each cleared room offers one safer and one riskier door, except on the way to the boss', () => {
  const d = new Dungeon({ vessels: rivals.slice(0, 1), dungeon: 'grove', seed: 5, rooms: 3 });
  const { room } = d.rewards;
  const risky = () => d.choice.doors.findIndex((id) => DOORS[id].risky);
  clearToDoors(d);
  assert.equal(d.phase, 'choose');
  assert.equal(d.choice.doors.filter((id) => DOORS[id].risky).length, 1);
  assert.ok(!d.voteDoor(0, 2) && !d.voteDoor(5, 0), 'only real doors and real players count');
  const view = dungeonView(JSON.parse(JSON.stringify(d.snapshot(true))), d.vessels, d.layout(), null);
  assert.deepEqual(view.choice.doors, d.choice.doors);
  assert.ok(d.voteDoor(0, risky()));
  while (d.roomIndex === 0) d.tick([]);
  const before = d.xp;
  clearToDoors(d);
  assert.equal(d.xp - before, room * 2 * doorXp(d.picked), 'the riskier door pays more');
  // Nobody votes, so the party takes the safer door.
  for (let t = 0; t < DELVE.choose * 60 + 120 && d.roomIndex === 1; t++) d.tick([]);
  assert.equal(d.roomIndex, 2);
  assert.ok(!DOORS[d.picked].risky);
  assert.equal(d.forks, false);
  d.roomClear([]);
  while (d.roomIndex === 2) { d.tick([]); assert.notEqual(d.phase, 'choose'); }
  assert.ok(d.isBoss);
});

test('doors change the room behind them, and a party goes with the most votes', () => {
  const doors = ['savage', 'quiet'];
  assert.equal(countVotes(doors, [0, 0, 1]), 0);
  assert.equal(countVotes(doors, [0, 1, null]), 1, 'a tie is safe');
  assert.equal(countVotes(doors, [null, null]), 1);
  const plan = planRun('grove', 5, 3).rooms[4];
  const size = (room) => room.waves.flat().length;
  assert.ok(size(throughDoor(plan, 'crowded', 5)) > size(plan));
  assert.ok(size(throughDoor(plan, 'quiet', 5)) < size(plan));
  assert.equal(throughDoor(plan, 'savage', 5), plan);
  const seen = new Set();
  for (let seed = 1; seed < 300; seed++) for (const id of rollDoors(seed, 5)) seen.add(id);
  assert.deepEqual([...seen].toSorted(), Object.keys(DOORS).toSorted(), 'every door can come up');
  for (let seed = 1; seed < 300; seed++) {
    for (const id of rollDoors(seed, 1, {})) assert.ok(!DOORS[id].needs, `${id} needs something this room lacks`);
    const run = Array.from({ length: 8 }, (_, k) => rollDoors(seed, k + 1)).flat();
    assert.equal(new Set(run).size, run.length, 'no door comes up twice in a run');
    assert.ok(doorXp(openDoor(seed, 5, 'strange')) <= doorXp('strange'), 'a strange door never pays less than what it hides');
  }

  const d = new Dungeon({ vessels: [...rivals.slice(0, 2), { ...rivals[2], bot: true }], dungeon: 'grove', seed: 5 });
  clearToDoors(d);
  assert.ok(!d.voteDoor(2, 0), 'bots follow along');
  d.voteDoor(0, 0); d.tick([]);
  assert.equal(d.phase, 'choose', 'it waits for the second player');
  d.voteDoor(1, 0); d.tick([]);
  assert.equal(d.phase, 'travel');
  assert.equal(d.choice.pick, 0);
});

// Steps into room `i` of a delve through a door, and on until the fight begins.
function behind(door, { n = 1, i = 4, seed = 5 } = {}) {
  const d = new Dungeon({ vessels: rivals.slice(0, n), dungeon: 'grove', seed });
  d.enterRoom(i, [], door);
  while (d.phase !== 'fight') d.tick([]);
  for (const f of d.world.fighters) if (f.mon) f.mon.spawnT = 0;
  return d;
}

test('every door has words that fit, and a room that can be played and shown', () => {
  const glyphs = new Set();
  for (const [id, D] of Object.entries(DOORS)) {
    assert.ok(D.name.length <= 16 && D.text.length <= 60 && /\.$/.test(D.text), id);
    assert.ok(DELVE_GLYPHS[D.glyph] && !glyphs.has(D.glyph), `${id} has a picture of its own`);
    glyphs.add(D.glyph);
    const d = behind(id, { n: 2 });
    for (let t = 0; t < 300; t++) d.tick([]);
    for (const f of d.world.fighters) assert.ok([f.x, f.y, f.hp].every(Number.isFinite), id);
    const view = dungeonView(JSON.parse(JSON.stringify(d.snapshot(true))), d.vessels, d.layout(), null);
    d.world.fighters.forEach((f, k) => { if (f.mon) assert.ok(Math.abs(view.fighters[k].r - f.r) < 0.01, `${id} shows monsters at their size`); });
    const [saved, again] = [d, restoreBattle('delve', structuredClone(captureBattle(d)))];
    for (let t = 0; t < 120; t++) { saved.tick([]); again.tick([]); }
    assert.deepEqual(again.snapshot(), saved.snapshot(), `${id} survives a reload`);
  }
});

test('some doors change the rules of the room', () => {
  const foes = (d) => liveMonsters(d.world);
  const fell = (d) => { const f = foes(d)[0]; f.hp = 0; f.st = 'dead'; d.monsterFell(f); return f; };

  const hydra = behind('hydra');
  const before = foes(hydra).length;
  const parent = fell(hydra);
  assert.equal(foes(hydra).length, before + 1, 'one falls and two small ones come');
  const child = foes(hydra).at(-1);
  assert.ok(child.r < parent.r && child.maxHp < parent.maxHp);
  child.hp = 0; child.st = 'dead'; hydra.monsterFell(child);
  assert.equal(foes(hydra).length, before, 'small ones stay down');

  const bombs = behind('bombs');
  fell(bombs);
  assert.ok(bombs.world.strikes.some((s) => s.team === -1 && s.look === 'fire'));

  const nap = behind('nap');
  assert.ok(foes(nap).every((f) => f.mon.asleep > 0));

  const chapel = behind('chapel', { n: 3 });
  for (let t = 0; t < 1200 && !chapel.result && chapel.phase === 'fight'; t++) { const out = []; chapel.tick(out); assert.ok(!out.some((e) => e.type === 'cast' && e.who < 3)); }

  const champion = behind('champion');
  assert.equal(champion.room.waves.flat().length, 1);

  const guest = behind('guest');
  assert.ok(foes(guest)[0].mon.boss && foes(guest)[0].mon.type !== guest.plan.boss, 'the other boss drops in');
  guest.finish(false, []);
  assert.equal(guest.result.reachedBoss, false);
  assert.equal(guest.result.bossLeft, null, 'and does not count as the boss');
});

test('beating a dungeon opens its strange side, but a guest win does not', () => {
  const delve = readDelveProgress();
  assert.equal(dungeonBefore('strange-grove').id, 'grove');
  assert.ok(!dungeonOpen(delve, 'strange-grove'));
  beatDungeon(delve, 'crypt');
  assert.ok(!dungeonOpen(delve, 'strange-crypt'), 'a guest win opens nothing');
  beatDungeon(delve, 'grove');
  assert.ok(dungeonOpen(delve, 'strange-grove') && !dungeonOpen(delve, 'strange-crypt'));
  assert.equal(beatDungeon(delve, 'strange-grove'), null);
  assert.equal(delve.open, 1, 'a strange win opens no dungeon');
  assert.deepEqual(readDelveProgress(JSON.parse(JSON.stringify(delve))).beaten, ['grove', 'crypt', 'strange-grove'], 'and it is saved');
  for (const id of ['crypt', 'frost', 'ember', 'bog']) beatDungeon(delve, id);
  assert.ok(STRANGE_DUNGEONS.every((D) => dungeonOpen(delve, D.id)));
});

test('a strange side bends every room of the run, the boss room too', () => {
  const enter = (id, room, n = 2) => {
    const d = new Dungeon({ vessels: rivals.slice(0, n), dungeon: `strange-${id}`, seed: 5 });
    d.enterRoom(room < 0 ? d.roomCount - 1 : room, []);
    while (d.phase !== 'fight') d.tick([]);
    d.tick([]);
    return d;
  };
  const monsters = (d) => d.world.fighters.filter((f) => f.mon), party = (d) => d.world.fighters.filter((f) => !f.mon);
  const count = (id) => planRun(id, 5, 2).rooms.slice(0, -1).map((r) => r.waves.flat().length);

  const twice = count('strange-grove'), usual = planRun('grove', 5, 2).rooms.map((r) => r.waves.flat().length);
  assert.ok(twice.every((n, i) => n >= usual[i] * 1.5), 'far more monsters in every room');
  for (const room of [0, 4, -1]) {
    assert.ok(party(enter('grove', room)).every((f) => f.r === 12 && f.size === 0.6), 'a tiny party');
    assert.ok(party(enter('crypt', room)).every((f) => f.silenceT > 0), 'no spells');
    assert.ok(monsters(enter('frost', room)).every((f) => f.mon.size === (f.mon.boss ? DELVE.giantBoss : 1.6)), 'giants');
    const stars = enter('ember', room);
    for (let t = 0; t < 30 && !stars.world.strikes.some((s) => s.look === 'star'); t++) stars.tick([]);
    assert.ok(stars.world.strikes.some((s) => s.look === 'star'), 'falling stars');
    const glass = enter('bog', room).world;
    assert.equal(glass.delveEnemy.damage >= 2 && glass.delveParty.damage >= 2, true, 'everyone hits harder');
  }
  assert.ok(planRun('strange-bog', 5, 2).rooms.slice(0, -1).flatMap((r) => r.waves.flat()).every((m) => MONSTERS[m].biome !== 'bog'), 'strangers');
  // The door adds to it.
  const rules = roomRules('stubborn', DUNGEON_BY_ID['strange-frost']);
  assert.equal(rules.hp, DUNGEON_BY_ID['strange-frost'].twist.hp * DOORS.stubborn.hp);
});

test('every strange side has words, doors that fit it, and survives the network and a reload', () => {
  for (const D of STRANGE_DUNGEONS) {
    const usual = DUNGEON_BY_ID[D.of];
    assert.ok(delveRewards(D.id).win > delveRewards(usual.id).win);
    assert.ok(DELVE_GLYPHS[D.glyph] && D.rules.length === 2 && D.rules.every(([name, text]) => name && /\.$/.test(text)), D.id);
    assert.ok(D.skip.every((id) => DOORS[id]), D.id);
    for (let seed = 0; seed < 40; seed++) for (let room = 1; room < 9; room++) {
      const next = nextRoom(planRun(D.id, seed, 1).rooms[Math.min(room, 7)], true, D.skip);
      const doors = rollDoors(seed, room, next);
      assert.ok(doors.every((id) => DOORS[id] && !D.skip.includes(openDoor(seed, room, id, next))), D.id);
      assert.equal(doors.filter((id) => DOORS[id].risky).length, 1);
    }
    const d = new Dungeon({ vessels: rivals.slice(0, 2), dungeon: D.id, seed: 8 });
    for (let t = 0; t < 700; t++) d.tick([]);
    const view = dungeonView(JSON.parse(JSON.stringify(d.snapshot(true))), d.vessels, d.layout(), null);
    d.world.fighters.forEach((f, k) => assert.ok(Math.abs((view.fighters[k].r || 20) - (f.r || 20)) < 0.01, `${D.id} shows everyone at their size`));
    const again = restoreBattle('delve', structuredClone(captureBattle(d)));
    for (let t = 0; t < 120; t++) { d.tick([]); again.tick([]); }
    assert.deepEqual(again.snapshot(), d.snapshot(), D.id);
  }
});

test('a snapshot rebuilds the room for a client', () => {
  const d = new Dungeon({ vessels: rivals.slice(0, 2), dungeon: 'ember', seed: 3 });
  for (let t = 0; t < 60 * 6; t++) d.tick([]);
  const snap = JSON.parse(JSON.stringify(d.snapshot(true)));
  const view = dungeonView(snap, rivals.slice(0, 2), snap.L, null);
  assert.equal(view.fighters.length, d.world.fighters.length);
  assert.ok(view.fighters.some((f) => f.mon), 'monsters arrive in the view');
  assert.equal(view.room.hw, d.room.hw);
  assert.equal(view.traps.length, d.room.traps.length);
});

test('selected enemy orbs burst at full travel distance, with ordinary pops on early exits', () => {
  for (const [type, moveId, bounds, expected] of [
    ['gloommoth', 'spores', 1200, 'boltRangePop'],
    ['wrackwisp', 'saltlight', 1200, 'boltRangePop'],
    ['gloommoth', 'spores', 300, 'boltPop'],
    ['acolyte', 'mote', 1200, 'boltPop'],
  ]) {
    const w = createWorld({ fighters: [] });
    w.room = { hw: bounds, hh: bounds };
    initDungeonWorld(w);
    const move = ALL[type].attacks.find((a) => a.id === moveId);
    const enemy = spawnMonster(w, type, 0, 0, 0, { move, mt: move.windup, data: {} });
    enemy.aim = 0;
    step(w, []);
    const center = w.bolts.find((b) => b.ang === 0);
    assert.ok(center, `${type} fires an orb`);
    const maxX = center.x + center.speed * (center.life - center.t);
    const pops = [];
    for (let i = 0; i < 240 && w.bolts.length; i++) {
      w.events.length = 0;
      w.ext.update(w);
      pops.push(...w.events);
    }
    assert.equal(w.bolts.length, 0);
    assert.equal(pops.length, move.count);
    assert.ok(pops.every((p) => p.type === expected));
    if (expected === 'boltRangePop') assert.ok(Math.abs(pops.find((p) => p.y === 0).x - maxX) < 1e-8);
  }
});

test('expanding enemy waves carry their starting and ending radii in client snapshots', () => {
  const w = createWorld({ fighters: [] });
  initDungeonWorld(w);
  const move = ALL.priest.attacks[0];
  spawnMonster(w, 'priest', 0, 0, 0, { move, mt: move.windup, data: {} });
  step(w, []);
  const snap = JSON.parse(JSON.stringify(packDungeonWorld(w)));
  const view = dungeonView(snap, [], { traps: [], props: [] });
  const [wave] = view.waves;
  assert.equal(wave.startR, 9);
  assert.equal(wave.maxR, move.maxR);
  assert.ok(wave.r > wave.startR);
});

test('an invite circle waits until all six players are ready', async () => {
  const port = 5300 + Math.floor(Math.random() * 400);
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/server.js', import.meta.url))], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SKIRRY_DATA: mkdtempSync(join(tmpdir(), 'skirry-')), SKIRRY_BOT_AFTER: '600' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => {
      server.stdout.on('data', (d) => { if (String(d).includes('running')) resolve(); });
      setTimeout(() => reject(new Error('server did not start')), 5000);
    });
    const client = (name) => new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const seen = [];
      ws.onmessage = (e) => seen.push(JSON.parse(e.data));
      ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', vessel: { name, look: {}, loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth' }, cards: [], params: encodeParams(createMind(makeRng(name.length))), rounds: 5 } })); resolve({ ws, seen }); };
      ws.onerror = reject;
    });
    const waitFor = (c, test) => new Promise((resolve, reject) => {
      const iv = setInterval(() => { const m = c.seen.find(test); if (m) { clearInterval(iv); resolve(m); } }, 20);
      setTimeout(() => { clearInterval(iv); reject(new Error('timed out')); }, 6000);
    });
    const names = ['Ash', 'Briar', 'Cinder', 'Dusk', 'Ember', 'Fen', 'Gloam'];
    const cs = await Promise.all(names.map(client));
    // An old client still asking for house rivals gets none: only players delve.
    cs[0].ws.send(JSON.stringify({ t: 'dpCreate', dungeon: 'frost', rivals: 5 }));
    const p = await waitFor(cs[0], (m) => m.t === 'dparty' && m.code);
    assert.equal(p.bots, undefined);
    assert.equal(p.members.length, 1);
    for (const c of cs.slice(1)) c.ws.send(JSON.stringify({ t: 'dpJoin', code: p.code }));
    // The seventh is turned away: a circle has six points.
    await waitFor(cs[6], (m) => m.t === 'error' && /six/.test(m.text));
    const full = await waitFor(cs[0], (m) => m.t === 'dparty' && m.members?.length === MAX_PARTY);
    assert.equal(full.dungeon, 'frost');
    const vote = (c, ready, revision = full.revision) => c.ws.send(JSON.stringify({ t: 'dpReady', ready, revision }));
    const count = (m) => m.t === 'dparty' ? m.members.filter((v) => v.ready).length : -1;
    vote(cs[1], true);
    await waitFor(cs[0], (m) => count(m) === 1 && m.members.some((v) => v.name === 'Briar' && v.ready));
    const before = cs[0].seen.length;
    vote(cs[1], false);
    await waitFor(cs[0], (m) => cs[0].seen.indexOf(m) >= before && count(m) === 0);
    for (const c of [cs[0], ...cs.slice(2, 6)]) vote(c, true);
    await waitFor(cs[0], (m) => count(m) === 5);
    assert.ok(cs.every((c) => !c.seen.some((m) => m.t === 'dstart')));

    cs[0].ws.send(JSON.stringify({ t: 'dpSet', dungeon: 'ember' }));
    const changed = await waitFor(cs[0], (m) => count(m) === 0 && m.dungeon === 'ember');
    vote(cs[1], true); // A ready press from the old dungeon cannot carry over.
    for (const c of [cs[0], ...cs.slice(2, 6)]) vote(c, true, changed.revision);
    await waitFor(cs[0], (m) => m.dungeon === 'ember' && count(m) === 5);
    assert.ok(cs.every((c) => !c.seen.some((m) => m.t === 'dstart')));

    vote(cs[1], true, changed.revision);
    const starts = await Promise.all(cs.slice(0, 6).map((c) => waitFor(c, (m) => m.t === 'dstart')));
    assert.ok(starts.every((s) => s.vessels.length === 6 && s.dungeon === 'ember'));
    assert.ok(starts.every((s) => s.vessels.every((v) => !v.bot)), 'no house rival takes a seat');
    assert.deepEqual(starts.map((s) => s.side).sort(), [0, 1, 2, 3, 4, 5]);
    assert.ok(starts[0].snap.L.traps, 'the first snapshot carries the room plan');
    assert.ok(starts.every((s) => s.snap.ph === 'reveal'));
    const modifiers = starts[0].snap.L.modifiers;
    assert.ok(PARTY_MODIFIERS.some((card) => card.id === modifiers.party));
    assert.ok(ENEMY_MODIFIERS.some((card) => card.id === modifiers.enemy));
    for (const s of starts) assert.deepEqual(s.snap.L.modifiers, modifiers);
    await waitFor(cs[3], (m) => m.t === 'dsnap' && m.s.f.length > 6);
    cs[2].ws.send(JSON.stringify({ t: 'dcmd', card: -1 }));
    for (const c of cs) c.ws.close();
  } finally {
    server.kill();
  }
});

function matchmaking(t) {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  t.mock.timers.enable({ apis: ['setInterval'] });
  const delve = createDelve({ send: (c, m) => c.messages.push(m), cleanVessel: (v) => v, makeCode: () => 'ABCD' });
  const player = (name, id = name) => ({
    ws: { open: true, send() {} }, profile: { id }, vessel: { ...rivals[0], name, study: null }, messages: [],
  });
  return {
    player, delve,
    search: (c, dungeon, bots = 0) => delve.onMessage(c, { t: 'dqJoin', dungeon, bots: rivals.slice(0, bots) }),
    cancel: (c) => delve.onMessage(c, { t: 'dqCancel' }),
    disconnect: (c) => { c.ws.open = false; delve.onClose(c); },
    at: (ms) => { now = ms; t.mock.timers.tick(17); },
  };
}

test('a player can be the boss of an invite circle', (t) => {
  const { player, at, delve } = matchmaking(t);
  const [ash, briar] = ['Ash', 'Briar'].map((name) => player(name));
  delve.onMessage(ash, { t: 'dpCreate', dungeon: 'grove' });
  const last = (c, type) => c.messages.findLast((m) => m.t === type);
  const { code } = last(ash, 'dparty');
  delve.onMessage(ash, { t: 'dpBoss', boss: 'sporemother' });
  assert.equal(last(ash, 'dparty').members[0].boss, undefined, 'the boss needs someone to fight');
  delve.onMessage(briar, { t: 'dpJoin', code });
  delve.onMessage(briar, { t: 'dpBots', bots: [rivals[1]] });
  delve.onMessage(briar, { t: 'dpBoss', boss: 'bishop' });
  assert.ok(last(ash, 'dparty').members.every((m) => !m.boss), 'only a boss of this dungeon');
  delve.onMessage(briar, { t: 'dpBoss', boss: 'bramblehorn' });
  delve.onMessage(ash, { t: 'dpBoss', boss: 'sporemother' });
  const { members, revision } = last(ash, 'dparty');
  assert.deepEqual(members.map((m) => m.boss), [undefined, 'bramblehorn'], 'one boss, who brings no bots');
  for (const c of [ash, briar]) delve.onMessage(c, { t: 'dpReady', ready: true, revision });
  const start = last(ash, 'dstart'), boss = last(briar, 'dstart');
  assert.equal(start.vessels.length, 1);
  assert.equal(start.snap.L.kind, 'boss');
  assert.equal(start.snap.L.boss, 'bramblehorn');
  assert.ok(boss.asBoss && boss.side === -1 && !start.asBoss);
  at(20);
  delve.onClose(briar);
  assert.equal(last(ash, 'dparty').members.length, 1);
});

test('a boss goes where its player says, waits for its cooldowns, and fights alone when left', () => {
  const d = new Dungeon({ vessels: rivals.slice(0, 2), dungeon: 'grove', seed: 5, rooms: 0, boss: 'sporemother', pilot: true });
  assert.equal(d.roomCount, 1);
  const go = (seconds, input, seen = []) => {
    for (let t = 0; t < seconds * 60 && !d.result; t++) { if (input) d.steerBoss(input); const out = []; d.tick(out); seen.push(...out); }
    return seen.filter((e) => e.type === 'windup' && e.boss).map((e) => e.id);
  };
  while (d.phase !== 'fight') d.tick([]);
  for (const f of d.world.fighters) f.hp = f.maxHp = 1e6;
  const x = d.boss.x;
  assert.deepEqual(go(3, { mx: 1, my: 0, target: 1 }), [], 'it only walks');
  assert.ok(d.boss.x > x + 60);
  assert.equal(d.boss.mon.target, 1);
  assert.deepEqual(go(3, { mx: 0, my: 0, target: 0, attack: 'drizzle' }), ['drizzle'], 'once, until the cooldown ends');
  assert.deepEqual(go(1, { mx: 0, my: 0, attack: 'whorl' }), [], 'not an attack of this phase');
  d.steerBoss({ mx: 'x', my: NaN, target: 99, attack: {} });
  d.steerBoss({ mx: Infinity, my: 1e308, target: -1 });
  assert.ok(Number.isFinite(d.pilot.mx) && Number.isFinite(d.pilot.my));
  assert.ok(go(15, null).length >= 2, 'left alone, it fights by itself');
  assert.ok(Array.isArray(d.snapshot().cd));
  d.finish(false, []);
  assert.ok(d.result.bossFight);
  assert.equal(runXp(d.result, false, true), DELVE.bossFightWin);
  assert.equal(runXp(d.result, false), DELVE.bossFightLose);
});

test('the daily delve is the same for everyone, as hard as the Ossuary, and scores riskier rooms double', () => {
  const day = dailyDelveFor('2027-01-03');
  assert.deepEqual(day, dailyDelveFor('2027-01-03'));
  assert.notEqual(day.seed, dailyDelveFor('2027-01-04').seed);
  assert.equal(new Set([3, 4, 5, 6, 7].map((n) => dailyDelveFor(`2027-01-0${n}`).dungeon)).size, 5);
  const D = DUNGEONS.find((x) => x.id !== 'crypt');
  const d = new Dungeon({ vessels: rivals.slice(0, 1), dungeon: D.id, seed: 9, tier: day.tier });
  assert.deepEqual(d.rewards, delveRewards('crypt'));
  assert.deepEqual(d.scale, new Dungeon({ vessels: rivals.slice(0, 1), dungeon: 'crypt', seed: 9 }).scale);
  assert.equal(delveScore({ won: false, rooms: 4, risks: 1, reachedBoss: false }), 500);
  assert.equal(delveScore({ won: false, rooms: 8, risks: 0, reachedBoss: true, bossLeft: 0.25 }), 1550);
  assert.equal(delveScore({ won: true, rooms: 9, risks: 8, reachedBoss: true, fightTime: 200 }), 1600 + 2000 + 400);
});

test('Online Delve matches the same dungeon, waits ten seconds and preserves bot picks that fit', (t) => {
  const { player, search, at } = matchmaking(t);
  const [ash, briar, cinder, dusk, fen] = ['Ash', 'Briar', 'Cinder', 'Dusk', 'Fen'].map((name) => player(name));
  search(ash, 'grove', 3); // The third bot is ignored.
  assert.equal(ash.messages.at(-1).members.length, 3);
  at(8000);
  search(briar, 'frost');
  assert.equal(ash.messages.at(-1).phase, 'searching');
  at(25_000);
  search(cinder, 'grove');
  assert.equal(ash.messages.at(-1).remainingMs, 10_000);
  at(32_000);
  search(dusk, 'grove', 1);
  assert.equal(ash.messages.at(-1).remainingMs, 3000);
  search(fen, 'grove');
  assert.equal(fen.messages.at(-1).phase, 'searching');
  at(34_999);
  assert.ok([ash, briar, cinder, dusk, fen].every((c) => c.messages.every((m) => m.t !== 'dstart')));
  at(35_000);
  const starts = [ash, cinder, dusk].map((c) => c.messages.find((m) => m.t === 'dstart'));
  assert.ok(starts.every((m) => m?.dungeon === 'grove' && m.vessels.length === MAX_PARTY));
  assert.equal(starts[0].vessels.filter((v) => v.bot).length, 3);
  assert.ok(starts.every((m) => m.activity === starts[0].activity));
  at(67_999);
  assert.equal(briar.messages.at(-1).phase, 'searching');
  at(68_000);
  assert.deepEqual(briar.messages.at(-1), { t: 'dqSolo', dungeon: 'frost' });
  assert.equal(fen.messages.at(-1).phase, 'searching');
  at(92_000);
  assert.deepEqual(fen.messages.at(-1), { t: 'dqSolo', dungeon: 'grove' });
});

test('Online Delve abandons cancelled or disconnected searches and keeps the original solo deadline', (t) => {
  const { player, search, cancel, disconnect, at } = matchmaking(t);
  const ash = player('Ash');
  const otherTab = player('Other Ash', 'Ash');
  const briar = player('Briar');
  search(ash, 'grove');
  search(otherTab, 'grove');
  assert.equal(otherTab.messages.at(-1).phase, 'searching');
  cancel(otherTab);
  assert.equal(otherTab.messages.at(-1).phase, 'idle');
  at(55_000);
  search(briar, 'grove');
  assert.equal(ash.messages.at(-1).phase, 'matched');
  at(58_000);
  disconnect(briar);
  assert.equal(ash.messages.at(-1).remainingMs, 2000);
  at(59_999);
  assert.equal(ash.messages.at(-1).phase, 'searching');
  at(60_000);
  assert.deepEqual(ash.messages.at(-1), { t: 'dqSolo', dungeon: 'grove' });
  at(70_000);
  assert.ok([otherTab, briar].every((c) => c.messages.every((m) => m.t !== 'dqSolo' && m.t !== 'dstart')));
});
