// The deep kit (levels 51 to 90), the level cap, shaped arenas with traps,
// team bouts in training, harder and richer delves, and the swing slowdown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step } from '../public/js/sim/sim.js';
import {
  WEAPONS, SPELLS, CLOAKS, UNLOCKS, EDGE_R, MAX_LEVEL, RESET_LEVEL, unlockLevel, levelFor, levelXp, cappedXp,
} from '../public/js/sim/constants.js';
import { fieldFor, shapeNorm, trapPhase, FIELDS } from '../public/js/sim/field.js';
import { runEpisode, makeBout } from '../public/js/sim/episode.js';
import { partyScale, delveRewards, Dungeon } from '../public/js/sim/dungeon.js';
import { DUNGEONS } from '../public/js/sim/bestiary.js';
import { Match } from '../public/js/sim/match.js';
import { createMind } from '../public/js/sim/brain.js';
import { makeRng } from '../public/js/sim/rng.js';

const DEEP_WEAPONS = ['cleaver', 'harpoon', 'censer', 'sling', 'gong', 'stormlance', 'fangs', 'crescent', 'coffin', 'kusari'];
const DEEP_SPELLS = ['blink', 'meteor', 'link', 'ward', 'gale'];
const DEEP_CLOAKS = ['mirror', 'hourglass', 'wisp', 'plague', 'glass', 'phoenix', 'vampire', 'wolf', 'shell', 'dice',
  'storm', 'ghost', 'echo', 'lodestone', 'hoarfrost', 'banner', 'oak', 'candle', 'martyr', 'void'];

function world(fighters, extra = {}) {
  return createWorld({
    fighters: fighters.map((f, i) => ({ name: `F${i}`, hp: 2000, aim: f.x > 0 ? Math.PI : 0, ...f, loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth', ...f.loadout } })),
    seed: 9, hitstop: false, ...extra,
  });
}
// Fighter 0 chases fighter 1 and attacks/casts; everyone else stands still.
function run(w, ticks, { attack = false, cast = false, chase = true, target = 1 } = {}) {
  const seen = {};
  for (let t = 0; t < ticks; t++) {
    const A = w.fighters[0], B = w.fighters[target];
    const ang = Math.atan2(B.y - A.y, B.x - A.x);
    const acts = w.fighters.map(() => ({}));
    acts[0] = { aimAt: ang, mx: chase ? Math.cos(ang) : 0, my: chase ? Math.sin(ang) : 0, attack, cast };
    for (const e of step(w, acts)) (seen[e.type] ||= []).push(e);
  }
  return seen;
}

test('ten deep weapons, five deep spells and twenty deep cloaks unlock between levels 51 and 90', () => {
  for (const id of DEEP_WEAPONS) { assert.ok(WEAPONS[id]?.special, id); const lv = unlockLevel('weapon', id); assert.ok(lv >= 51 && lv <= 90, `${id} ${lv}`); }
  for (const id of DEEP_SPELLS) { assert.ok(SPELLS[id], id); const lv = unlockLevel('spell', id); assert.ok(lv >= 51 && lv <= 90, `${id} ${lv}`); }
  for (const id of DEEP_CLOAKS) { assert.ok(CLOAKS[id]?.fx, id); const lv = unlockLevel('cloak', id); assert.ok(lv >= 51 && lv <= 90, `${id} ${lv}`); }
  assert.equal(new Set(DEEP_CLOAKS.map((id) => CLOAKS[id].fx)).size, 20, 'every cloak has its own effect');
  assert.equal(Math.max(...UNLOCKS.filter((u) => u.items.some(([k, v]) => DEEP_WEAPONS.includes(v) || DEEP_SPELLS.includes(v) || DEEP_CLOAKS.includes(v))).map((u) => u.level)), 90);
});

test('twenty-three abyss weapons, nineteen spells and twenty cloaks unlock between levels 92 and 199', () => {
  const abyss = UNLOCKS.filter((u) => u.level > 90).flatMap((u) => u.items);
  for (const [kind, n] of [['weapon', 23], ['spell', 19], ['cloak', 20]]) assert.equal(abyss.filter(([k]) => k === kind).length, n, kind);
  assert.equal(Math.max(...UNLOCKS.map((u) => u.level)), MAX_LEVEL);
  assert.equal(new Set(abyss.map(([k, v]) => k + v)).size, 62);
  for (const [k, v] of abyss) {
    const def = { weapon: WEAPONS, spell: SPELLS, cloak: CLOAKS }[k][v];
    assert.ok(def?.name && def.blurb, v);
  }
});

test('XP stops at level 199 and old level 200 saves are reset to level 115', () => {
  assert.equal(MAX_LEVEL, 199);
  assert.equal(RESET_LEVEL, 115);
  assert.equal(cappedXp(levelXp(75) + 100), levelXp(75) + 100);
  for (const id of ['fangs', 'crescent', 'coffin', 'kusari']) {
    const level = unlockLevel('weapon', id);
    assert.equal(levelFor(cappedXp(levelXp(level))), level, `${id} can be unlocked`);
  }
  assert.equal(levelFor(levelXp(200)), MAX_LEVEL);
  assert.equal(levelFor(Infinity), MAX_LEVEL);
  assert.equal(cappedXp(levelXp(200) - 1), levelXp(MAX_LEVEL));
  for (const xp of [levelXp(200), levelXp(201), String(levelXp(200)), Infinity]) {
    assert.equal(cappedXp(xp), levelXp(RESET_LEVEL));
  }
  assert.equal(unlockLevel('spell', 'tempest'), MAX_LEVEL);
});

test('mend heals far more and heals allies close by', () => {
  const w = world([
    { x: 0, y: 0, loadout: { spell: 'mend' }, team: 0 },
    { x: 400, y: 0, team: 1 },
    { x: 60, y: 40, team: 0 },
    { x: -500, y: 0, team: 0 },
  ]);
  for (const f of w.fighters) f.hp = 100;
  const seen = run(w, 80, { cast: true, chase: false });
  assert.ok(w.fighters[0].hp >= 100 + SPELLS.mend.heal - 1, `self ${w.fighters[0].hp}`);
  assert.ok(w.fighters[2].hp >= 100 + SPELLS.mend.allyHeal - 1, 'the ally beside it is mended');
  assert.equal(w.fighters[3].hp, 100, 'an ally far away is not');
  assert.equal(w.fighters[1].hp, 100, 'foes are never mended');
  assert.ok(seen.mend.some((e) => e.ally));
});

test('swinging slows the walk a little more than before, and a moment after', () => {
  const free = world([{ x: -200, y: 0 }, { x: 200, y: 0 }]);
  run(free, 30, { attack: false });
  const swing = world([{ x: -200, y: 0 }, { x: 200, y: 0 }]);
  run(swing, 30, { attack: true });
  assert.ok(Math.hypot(swing.fighters[0].vx, swing.fighters[0].vy) < Math.hypot(free.fighters[0].vx, free.fighters[0].vy) * WEAPONS.sword.slowDuring + 1);
});

test('the cleaver bites every foe in its arc and hits harder for each extra one', () => {
  const w = world([{ x: 0, y: 0, loadout: { weapon: 'cleaver' } }, { x: 60, y: -22, team: 1 }, { x: 60, y: 22, team: 1 }]);
  const seen = run(w, 40, { attack: true, chase: false });
  const hits = (seen.hit || []).filter((e) => e.by === 0 && e.kind === 'melee');
  assert.ok(new Set(hits.map((e) => e.to)).size === 2, 'both foes cut by one swing');
  assert.ok(hits[0].dmg > WEAPONS.cleaver.combo[0].dmg * 1.2, `${hits[0].dmg}`);
  assert.ok(seen.cleave?.length);
});

test('the harpoon hooks a foe, then the next throw reels them in', () => {
  const w = world([{ x: -150, y: 0, loadout: { weapon: 'harpoon' } }, { x: 150, y: 0 }]);
  const seen = run(w, 150, { attack: true, chase: false });
  assert.ok(seen.reel?.length, 'reeled in');
  assert.ok(Math.hypot(w.fighters[1].x - w.fighters[0].x, w.fighters[1].y - w.fighters[0].y) < 200);
});

test('the gong throws foes into pillars hard enough to crash', () => {
  const w = world([{ x: -100, y: 0, loadout: { weapon: 'gong' } }, { x: -20, y: 0 }], { arena: 'grove' });
  w.pillars = [{ x: 70, y: 0, r: 30 }];
  const seen = run(w, 120, { attack: true });
  assert.ok(seen.crash?.length, 'crashed into the pillar');
});

test('every deep weapon and spell does its thing without breaking the fight', () => {
  for (const weapon of DEEP_WEAPONS) {
    const w = world([{ x: -70, y: 0, loadout: { weapon } }, { x: 70, y: 0 }]);
    const seen = run(w, 200, { attack: true });
    assert.ok((seen.hit || []).some((e) => e.by === 0), `${weapon} hits`);
  }
  const SIGN = { blink: 'imageBurst', meteor: 'meteorLand', link: 'link', ward: 'wardRise', gale: 'gale' };
  for (const spell of DEEP_SPELLS) {
    const w = world([{ x: -150, y: 0, loadout: { spell } }, { x: 150, y: 0 }]);
    w.fighters[0].spirit = 100;
    const seen = run(w, 140, { cast: true, chase: false });
    assert.ok(seen[SIGN[spell]]?.length, `${spell} fires`);
  }
});

test('deep cloaks bend the rules: mirror reflects, phoenix rises, vampire drinks, void pays in health', () => {
  const m = world([{ x: -40, y: 0 }, { x: 40, y: 0, loadout: { cloak: 'mirror' } }]);
  const ms = run(m, 40, { attack: true });
  assert.ok(ms.mirror?.length && m.fighters[0].hp < 2000, 'the blow went back');

  const p = world([{ x: -40, y: 0 }, { x: 40, y: 0, loadout: { cloak: 'phoenix' }, hp: 5 }]);
  const ps = run(p, 60, { attack: true });
  assert.ok(ps.rebirth?.length && p.fighters[1].st !== 'dead', 'rose once');

  const v = world([{ x: -40, y: 0, loadout: { cloak: 'vampire' } }, { x: 40, y: 0 }]);
  v.fighters[0].hp = 1000;
  run(v, 60, { attack: true });
  assert.ok(v.fighters[0].hp > 1000, 'drank');

  const d = world([{ x: -150, y: 0, loadout: { cloak: 'void' } }, { x: 150, y: 0 }]);
  d.fighters[0].spirit = 0;
  const ds = run(d, 40, { cast: true, chase: false });
  assert.ok(ds.cast?.length && d.fighters[0].hp < 2000, 'cast with no spirit, paid in health');

  for (const cloak of DEEP_CLOAKS) {
    const w = world([{ x: -60, y: 0, loadout: { cloak } }, { x: 60, y: 0, loadout: { cloak } }], { arena: 'ember' });
    run(w, 300, { attack: true, cast: true });
    for (const f of w.fighters) assert.ok(Number.isFinite(f.hp) && Number.isFinite(f.x), cloak);
  }
});

test('each arena has its own outline, pillars and traps, and nobody leaves it', () => {
  const shapes = new Set();
  for (const id of Object.keys(FIELDS)) {
    const f = fieldFor(id);
    shapes.add(JSON.stringify(f.shape));
    assert.ok(f.pillars.length && f.traps.length, id);
    // A vessel shoved hard at the edge stays inside the shape.
    const w = world([{ x: 0, y: 0 }, { x: 300, y: 300 }], { arena: id });
    for (let a = 0; a < 8; a++) {
      const v = w.fighters[0];
      v.kx = Math.cos(a) * 4000; v.ky = Math.sin(a) * 4000;
      for (let t = 0; t < 60; t++) step(w, [{}, {}]);
      assert.ok(shapeNorm(w.shape, v.x, v.y) <= EDGE_R + 1, `${id} ${a}`);
      for (const p of w.pillars) assert.ok(Math.hypot(v.x - p.x, v.y - p.y) >= p.r + 19, 'not inside a pillar');
    }
  }
  assert.equal(shapes.size, 5, 'five different outlines');
});

test('arena traps warn in red before they fire, and the warning is sensed', () => {
  const w = world([{ x: 0, y: -330 }, { x: 300, y: 300 }], { arena: 'crypt' });
  const tr = w.fieldTraps.find((t) => t.type === 'spikes' && t.y < 0);
  let warned = false, hit = false;
  for (let t = 0; t < 60 * 5; t++) {
    const ev = step(w, [{}, {}]);
    if (trapPhase(tr, w.time).warn && w.dangers.some((d) => Math.hypot(d.x - tr.x, d.y - tr.y) < 1)) warned = true;
    if (ev.some((e) => e.type === 'hit' && e.to === 0 && e.kind === 'spikes')) { hit = true; break; }
  }
  assert.ok(warned && hit);
});

test('queued fights take place in a shaped arena', () => {
  const params = createMind(makeRng(4));
  const m = new Match({ vessels: [{ name: 'A', loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth' }, params }, { name: 'B', loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth' }, params }], seed: 3, arena: 'frost' });
  assert.equal(m.world.arena, 'frost');
  assert.ok(m.world.shape && m.world.pillars.length);
});

test('training can be fought three, four or five a side', () => {
  const params = createMind(makeRng(3));
  for (const team of [3, 4, 5]) {
    const { world: w, partners } = makeBout({ spec: { name: 'A', loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth' } }, partner: 'brawler', params, ring: null, arena: 'bog', team }, makeRng(team));
    assert.equal(w.fighters.length, team * 2);
    assert.equal(w.fighters.filter((f) => f.team === 0).length, team);
    assert.equal(partners.filter(Boolean).length, team * 2 - 1);
    const r = runEpisode({ params, spec: { name: 'A', loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth' } }, partner: 'brawler', profiles: [{}], seed: team, duration: 8, ring: true, arena: 'bog', team });
    assert.ok(Number.isFinite(r.fitness) && r.stats.ticks > 0);
  }
});

test('each deeper dungeon is harder and pays more, up to five times', () => {
  const ids = DUNGEONS.map((d) => d.id);
  const mul = ids.map((id) => delveRewards(id).mul);
  assert.deepEqual(mul, [...mul].sort((a, b) => a - b));
  assert.equal(mul[0], 1);
  assert.equal(mul[mul.length - 1], 5);
  // Health, damage and numbers multiply together, so each step is a small one.
  const threat = DUNGEONS.map((d) => { const s = partyScale(3, d.hard); return s.hp * s.dmg * s.count * s.pace; });
  for (let i = 1; i < threat.length; i++) assert.ok(threat[i] > threat[i - 1] * 1.05 && threat[i] < threat[i - 1] * 1.4, `${ids[i]} is one step harder than ${ids[i - 1]}`);
  const last = new Dungeon({ vessels: [{ name: 'A', look: null, loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth' }, params: createMind(makeRng(2)) }], dungeon: ids[4], seed: 2 });
  assert.equal(last.rewards.win, delveRewards(ids[0]).win * 5);
  assert.equal(last.rewards.room, delveRewards(ids[0]).room * 5);
  assert.ok(last.scale.dmg > partyScale(1, DUNGEONS[0].hard).dmg);
});

test('every abyss weapon hurts, every abyss spell casts and every abyss cloak fights without breaking', () => {
  const abyss = UNLOCKS.filter((u) => u.level > 90).flatMap((u) => u.items);
  for (const [k, id] of abyss) {
    const loadout = { weapon: 'sword', spell: 'blast', cloak: 'moth', [k]: id };
    const far = k === 'weapon' && WEAPONS[id].ranged;
    const w = world([{ x: far ? -120 : -60, y: 0, loadout }, { x: far ? 120 : 60, y: 0, loadout }]);
    const seen = run(w, 600, { attack: k !== 'spell', cast: k === 'spell', chase: !far });
    for (const f of w.fighters) assert.ok(Number.isFinite(f.hp) && Number.isFinite(f.x), `${id} keeps numbers finite`);
    if (k === 'weapon') assert.ok(w.fighters[1].hp < 2000, `${id} hurts`);
    if (k === 'spell') assert.ok(seen.cast?.length, `${id} casts`);
  }
});
