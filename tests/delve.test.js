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
import { DELVE, Dungeon, planRun, dungeonView, MAX_PARTY } from '../public/js/sim/dungeon.js';
import { dropHeart, initDungeonWorld, spawnMonster } from '../public/js/sim/monsters.js';
import { spellCostOf } from '../public/js/sim/cloaks.js';
import { MAX_HP } from '../public/js/sim/constants.js';
import { PARTY_MODIFIERS, ENEMY_MODIFIERS, rollDelveModifiers } from '../public/js/sim/delve-modifiers.js';
import { DELVE_GLYPHS } from '../public/js/render/delve-glyphs.js';
import { DUNGEONS, MONSTERS, BOSSES, MONSTER_IDS, BOSS_IDS, ALL } from '../public/js/sim/bestiary.js';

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
    const roll = rollDelveModifiers(seed, 0);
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
  const boss = rollDelveModifiers(d.seed, d.roomIndex);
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

test('up to six players form a circle and descend together online', async () => {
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
    // Only the leader may begin.
    cs[1].ws.send(JSON.stringify({ t: 'dpStart' }));
    await waitFor(cs[1], (m) => m.t === 'error' && /leader/.test(m.text));
    cs[0].ws.send(JSON.stringify({ t: 'dpStart' }));
    const starts = await Promise.all(cs.slice(0, 6).map((c) => waitFor(c, (m) => m.t === 'dstart')));
    assert.ok(starts.every((s) => s.vessels.length === 6 && s.dungeon === 'frost'));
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
