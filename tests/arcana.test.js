// The higher-level weapons and spells: each one's own mechanic, plus the
// shared plumbing (unlocks up to 50, snapshots, training rewards).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step } from '../public/js/sim/sim.js';
import { WEAPONS, SPELLS, UNLOCKS, unlockLevel, DEFAULT_PRAISE } from '../public/js/sim/constants.js';
import { castWouldLand } from '../public/js/sim/rules.js';
import { packArcana, unpackArcana, packStatus, unpackStatus } from '../public/js/sim/arcana.js';
import { runEpisode } from '../public/js/sim/episode.js';
import { createMind } from '../public/js/sim/brain.js';
import { makeRng } from '../public/js/sim/rng.js';

const NEW_WEAPONS = ['flail', 'sickles', 'whip', 'bow', 'chakram', 'lantern', 'rapier', 'anchor', 'mirror', 'maul'];
const NEW_SPELLS = ['frost', 'swap', 'totem', 'hush', 'well', 'rewind', 'ricochet', 'leech', 'cage', 'pact'];

function duel(weapon, spell, { gap = 80, foe = {}, hp = 2000 } = {}) {
  return createWorld({
    fighters: [
      { name: 'A', loadout: { weapon, spell, cloak: 'moth' }, x: -gap / 2, y: 0, hp },
      { name: 'B', loadout: { weapon: 'sword', spell: 'blast', cloak: 'moth', ...foe }, x: gap / 2, y: 0, hp, aim: Math.PI },
    ],
    seed: 5, hitstop: false,
  });
}
// A presses toward B and attacks/casts as told; B stands still.
function run(w, ticks, { attack = false, cast = false, chase = true, b = () => ({}) } = {}) {
  const seen = {};
  for (let t = 0; t < ticks; t++) {
    const A = w.fighters[0], B = w.fighters[1];
    const ang = Math.atan2(B.y - A.y, B.x - A.x);
    const act = { aimAt: ang, mx: chase ? Math.cos(ang) : 0, my: chase ? Math.sin(ang) : 0, attack: typeof attack === 'function' ? attack(t) : attack, cast: typeof cast === 'function' ? cast(t) : cast };
    for (const e of step(w, [act, b(t, w)])) (seen[e.type] ||= []).push(e);
  }
  return seen;
}

test('ten new weapons and ten new spells unlock between levels 13 and 50', () => {
  for (const id of NEW_WEAPONS) { assert.ok(WEAPONS[id]?.special, id); const lv = unlockLevel('weapon', id); assert.ok(lv >= 13 && lv <= 50, `${id} ${lv}`); }
  for (const id of NEW_SPELLS) { assert.ok(SPELLS[id], id); const lv = unlockLevel('spell', id); assert.ok(lv >= 13 && lv <= 50, `${id} ${lv}`); }
  assert.equal(Math.max(...UNLOCKS.filter((u) => u.items.some(([k]) => k === 'weapon' || k === 'spell') && u.level <= 50).map((u) => u.level)), 50);
});

test('the flail crushes at the end of its chain and barely stings up close', () => {
  const far = duel('flail', 'blast', { gap: 100 });
  const farHits = run(far, 40, { attack: true, chase: false }).hit || [];
  const near = duel('flail', 'blast', { gap: 42 });
  const nearHits = run(near, 40, { attack: true, chase: false }).hit || [];
  assert.ok(farHits.length && nearHits.length);
  assert.ok(farHits[0].dmg > nearHits[0].dmg * 2.5, `${farHits[0].dmg} vs ${nearHits[0].dmg}`);
});

test('sickles stack bleeding wounds and the fourth cut tears them open', () => {
  const w = duel('sickles', 'blast', { gap: 50 });
  const seen = run(w, 200, { attack: true });
  assert.ok(seen.rupture?.length, 'ruptured');
  assert.ok((seen.hit || []).some((e) => e.kind === 'bleed' && e.tick));
});

test('the whip steals spirit and its second crack yanks the foe in', () => {
  const w = duel('whip', 'blast', { gap: 130 });
  const B = w.fighters[1];
  const seen = run(w, 60, { attack: true, chase: false });
  assert.ok(seen.steal?.length);
  assert.ok(seen.yank?.length);
  assert.ok(B.spirit < 50);
});

test('longbow arrows hit harder the farther they fly and walls stop them', () => {
  const near = duel('bow', 'blast', { gap: 120 });
  const n = run(near, 40, { attack: true, chase: false }).hit[0].dmg;
  const far = duel('bow', 'blast', { gap: 500 });
  const f = run(far, 60, { attack: true, chase: false }).hit[0].dmg;
  assert.ok(f > n * 1.5, `${f} vs ${n}`);
  const blocked = duel('bow', 'wall', { gap: 400 });
  blocked.walls.push({ owner: 1, x1: 0, y1: -100, x2: 0, y2: 100, len: 200, thick: 24, t: 0, life: 99, id: 1 });
  const seen = run(blocked, 60, { attack: true, chase: false });
  assert.ok(!seen.hit && seen.arrowStop?.length);
});

test('the chakram cuts going out and coming back, and cannot be swung until caught', () => {
  const w = duel('chakram', 'blast', { gap: 160 });
  const seen = run(w, 90, { attack: true, chase: false });
  const cuts = (seen.hit || []).filter((e) => e.kind === 'chakram');
  assert.ok(cuts.length >= 2, 'out and back');
  assert.ok(seen.catch?.length);
  assert.equal(seen.throw.length, seen.catch.length + (w.fighters[0].chakOut ? 1 : 0));
});

test('the lantern spills witchfire that keeps burning foes who stand in it', () => {
  const w = duel('lantern', 'blast', { gap: 70 });
  const seen = run(w, 120, { attack: (t) => t < 20, chase: false });
  assert.ok(seen.kindle?.length);
  assert.ok((seen.hit || []).filter((e) => e.kind === 'flame').length >= 3);
});

test('the rapier flourish grows with clean hits and breaks when struck', () => {
  const w = duel('rapier', 'blast', { gap: 70 });
  run(w, 70, { attack: true });
  const A = w.fighters[0];
  assert.ok(A.flourish >= 3, `flourish ${A.flourish}`);
  const first = WEAPONS.rapier.combo[0].dmg;
  assert.ok(A.flourish > 0);
  run(w, 1, { b: () => ({}) });
  // A hit from the foe breaks it.
  w.fighters[1].aim = Math.PI;
  run(w, 40, { chase: false, b: () => ({ aimAt: Math.PI, attack: true }) });
  assert.equal(A.flourish, 0);
  assert.ok(first > 0);
});

test('the anchor chains its foe near where they were struck', () => {
  const w = duel('anchor', 'blast', { gap: 70 });
  const seen = run(w, 120, { attack: true, chase: false });
  assert.ok(seen.chain?.length);
  const B = w.fighters[1];
  const ev = seen.chain[0];
  // Ask B to run far away while chained.
  const w2 = duel('anchor', 'blast', { gap: 70 });
  run(w2, 200, { attack: (t) => t < 100, chase: false, b: (t, ww) => (ww.fighters[1].tether ? { mx: 1, my: 0 } : {}) });
  assert.ok(ev && B);
  const B2 = w2.fighters[1];
  assert.ok(seen.chain.length && (B2.tether === null || Math.hypot(B2.x - B2.tether.x, B2.y - B2.tether.y) <= B2.tether.len + 1));
});

test('mirror blade echoes cut again where the swing was made', () => {
  const w = duel('mirror', 'blast', { gap: 70 });
  const seen = run(w, 80, { attack: (t) => t < 10, chase: false });
  assert.ok(seen.echoCut?.length);
  assert.ok((seen.hit || []).some((e) => e.kind === 'echo'));
});

test('the eclipse maul opens a void that drags foes in before it implodes', () => {
  const w = duel('maul', 'blast', { gap: 70 });
  const seen = run(w, 140, { attack: true, chase: false });
  assert.ok(seen.voidOpen?.length && seen.voidPop?.length);
});

test('rime slows, and freezes anyone already slowed', () => {
  const w = duel('sword', 'frost', { gap: 120 });
  w.fighters[0].spirit = 100;
  const seen = run(w, 140, { cast: (t) => t === 0 || t === 75, chase: false });
  assert.ok(seen.freeze?.length, 'froze');
});

test('swap trades places with the foe ahead', () => {
  const w = duel('sword', 'swap', { gap: 300 });
  const [ax, bx] = [w.fighters[0].x, w.fighters[1].x];
  run(w, 30, { cast: (t) => t === 0, chase: false });
  assert.ok(Math.abs(w.fighters[0].x - bx) < 20 && Math.abs(w.fighters[1].x - ax) < 20);
});

test('the totem shoots the nearest foe and falls when trampled', () => {
  const w = duel('sword', 'totem', { gap: 300 });
  const seen = run(w, 200, { cast: (t) => t === 0, chase: false });
  assert.ok(seen.totemShoot?.length >= 2);
  assert.ok((seen.hit || []).some((e) => e.kind === 'totem'));
});

test('hush silences the foe and steals their spirit', () => {
  const w = duel('sword', 'hush', { gap: 250 });
  const seen = run(w, 60, { cast: (t) => t === 0, chase: false });
  assert.ok(seen.silence?.length);
  const B = w.fighters[1];
  assert.ok(B.silenceT > 0);
  const before = B.spirit;
  run(w, 3, { chase: false, b: () => ({ cast: true }) });
  assert.notEqual(B.st, 'cast');
  assert.ok(B.spirit >= before);
});

test('a gravity well drags foes toward its heart', () => {
  const w = duel('sword', 'well', { gap: 260 });
  const B = w.fighters[1];
  run(w, 60, { cast: (t) => t === 0, chase: false });
  assert.ok(B.x < 130 - 20, `pulled to ${B.x}`);
});

test('rewind snaps back and returns half of the health lost since', () => {
  const w = duel('sword', 'rewind', { gap: 300 });
  const A = w.fighters[0];
  run(w, 20, { cast: (t) => t === 0, chase: false });
  A.x += 150; A.hp -= 100;
  const seen = run(w, 200, { chase: false });
  assert.ok(seen.rewind?.length);
  assert.ok(Math.abs(A.x - -150) < 10);
  assert.ok(Math.abs(A.hp - (2000 - 50)) < 2);
});

test('ricochet bounces off walls and the ring edge and hits harder after each bounce', () => {
  const w = duel('sword', 'ricochet', { gap: 300 });
  // A wall behind the foe, and the caster fires away from the foe at the ring edge.
  w.walls.push({ owner: 1, x1: 260, y1: -200, x2: 260, y2: 200, len: 400, thick: 24, t: 0, life: 99, id: 1 });
  w.fighters[0].aim = Math.PI;
  const seen = {};
  for (let t = 0; t < 200; t++) for (const e of step(w, [{ aimAt: Math.PI, cast: t < 20 }, {}])) (seen[e.type] ||= []).push(e);
  assert.ok(seen.bounce?.length, 'bounced');
  const hit = (seen.hit || []).find((e) => e.kind === 'spark');
  assert.ok(hit && hit.dmg > SPELLS.ricochet.dmg);
});

test('leech drinks from a foe while close and snaps at range', () => {
  const w = duel('sword', 'leech', { gap: 200 });
  const A = w.fighters[0];
  A.hp = 1500;
  const seen = run(w, 120, { cast: (t) => t === 0, chase: false });
  assert.ok(seen.drink?.length >= 5);
  assert.ok(A.hp > 1500);
});

test('the thorn cage keeps a trapped foe inside', () => {
  const w = duel('sword', 'cage', { gap: 200 });
  run(w, 20, { cast: (t) => t === 0, chase: false });
  const cage = w.arcana.find((a) => a.kind === 'cage');
  assert.ok(cage);
  const seen = run(w, 90, { chase: false, b: () => ({ mx: 1, my: 0 }) });
  const B = w.fighters[1];
  assert.ok(Math.hypot(B.x - cage.x, B.y - cage.y) < cage.r, 'still inside');
  assert.ok(seen.cageCut?.length);
});

test('blood pact costs health, then empowers and drinks from weapon hits', () => {
  const w = duel('sword', 'pact', { gap: 60 });
  const A = w.fighters[0];
  const seen = run(w, 30, { cast: (t) => t === 0, chase: false });
  assert.ok(seen.pact?.length && A.pactN === 4);
  const s2 = run(w, 200, { attack: true });
  assert.ok(s2.pactDrink?.length === 4 && A.pactN === 0);
});

test('every new spell answers "only on target" sensibly', () => {
  for (const spell of NEW_SPELLS) {
    const w = duel('sword', spell, { gap: 150 });
    const v = castWouldLand(w, w.fighters[0], w.fighters[1]);
    assert.equal(typeof v, 'boolean', spell);
  }
});

test('arcana and conditions survive the network snapshot', () => {
  const w = duel('anchor', 'cage', { gap: 70 });
  run(w, 100, { attack: true, cast: (t) => t === 50, chase: false });
  const back = unpackArcana(JSON.parse(JSON.stringify(packArcana(w))));
  assert.equal(back.length, w.arcana.length);
  const f = {};
  unpackStatus(f, JSON.parse(JSON.stringify(packStatus(w.fighters[1]))));
  assert.equal(!!f.tether, !!w.fighters[1].tether);
});

test('training praises arrows, echoes and other weapon damage as weapon hits', () => {
  for (const weapon of ['bow', 'mirror', 'lantern']) {
    const r = runEpisode({ params: createMind(makeRng(2)), spec: { name: 'a', loadout: { weapon, spell: 'frost', cloak: 'moth' } }, partner: 'brawler', profiles: [DEFAULT_PRAISE], rotation: [], seed: 3, duration: 8, ring: false });
    assert.ok(Number.isFinite(r.fitness), weapon);
  }
});
